import { outputs, preset } from '../../editor/day.js'
import { loadDays, resolveFile } from '../../editor/store.js'
import type { Series } from '../config.js'
import type { Db } from '../db/index.js'
import { SimulationQueue } from './queue.js'
import { rockDaily, rockDailyPlan, rockEmail, rockEmailPlan } from './rock.js'
import {
  type Command,
  commandSchema,
  type Destination,
  dependencies,
  outputIndex,
  type Plan,
  type ShipResult,
  scenariosFor,
} from './types.js'
import { prepareFile, sampleDate, samplePlan } from './video.js'
import { vista, vistaPlan } from './vista.js'
import { wistia, wistiaPlan } from './wistia.js'
import { youtube, youtubePlan } from './youtube.js'

const builders = {
  youtube: youtubePlan,
  wistia: wistiaPlan,
  vista: vistaPlan,
  'rock-daily': rockDailyPlan,
  'rock-email': rockEmailPlan,
}
const slotFor = { 'rock-daily': 'photo', 'rock-email': 'thumbnail' } as const

export function publishing(db: Db, series: Series) {
  const queue = new SimulationQueue(
    db,
    series.id,
    [youtube, wistia, vista, rockDaily, rockEmail],
    (job) => {
      // Until the transfer finishes, the local file must still match what was reviewed.
      if (!job.sample && job.offset < job.file.size)
        resolveFile(db, job.file.id, job.file.slot ?? 'video')
    },
  )
  /** A same-date upstream run that has not been cancelled. */
  function upstream(destination: Destination, date: string, sample: boolean) {
    const need = dependencies[destination]
    const source = need && queue.latest(need.on, date, sample)
    return !!source && source.state !== 'cancelled'
  }
  const slot = (destination: Destination) =>
    (slotFor as Partial<Record<Destination, 'photo' | 'thumbnail'>>)[destination]
  /** Builds checked plans; throws if the entry changed while files were being checked. */
  async function plans(destination: Destination, dates: string[]) {
    const days = loadDays(db, series.id)
    const built: Plan[] = []
    for (const date of [...dates].sort()) {
      const day = days[date]
      if (!day) throw Error(`${date} has no saved entry.`)
      try {
        built.push(
          await prepareFile(
            db,
            series,
            day,
            builders[destination],
            slot(destination),
            upstream(destination, date, false),
          ),
        )
      } catch (e) {
        throw Error(`${date} · ${e instanceof Error ? e.message : 'Invalid file'}`)
      }
    }
    const current = loadDays(db, series.id)
    for (const plan of built) {
      const before = days[plan.date],
        after = current[plan.date]
      if (
        !before ||
        !after ||
        after[plan.file.slot ?? 'video']?.offline ||
        outputs(before, preset(series))[outputIndex[destination]]?.signature !==
          outputs(after, preset(series))[outputIndex[destination]]?.signature
      )
        throw Error('An entry changed during review. Check it and try again.')
    }
    return built
  }
  /**
   * Ships one date everywhere, upstream destinations first so Rock can wait on them. Work that
   * is queued, running or done is found, not repeated; a failed run is retried; anything not
   * ready is skipped with its reason. Running it again never posts twice.
   */
  async function ship(date: string): Promise<ShipResult[]> {
    const order: Destination[] = ['youtube', 'wistia', 'vista', 'rock-daily', 'rock-email']
    const results: ShipResult[] = []
    for (const destination of order) {
      const skip = (reason: string) => results.push({ destination, origin: 'skipped', reason })
      if (!series.destinations[destination].enabled) {
        skip('Turned off for this series.')
        continue
      }
      if (!queue.connected(destination)) {
        skip('Connect the practice channel first.')
        continue
      }
      const last = queue.latest(destination, date, false)
      if (last && last.state !== 'cancelled' && last.state !== 'failed') {
        results.push({ destination, origin: 'found' })
        continue
      }
      if (last?.state === 'failed') {
        queue.control(last.id, 'retry')
        results.push({ destination, origin: 'retried', reason: last.message })
        continue
      }
      try {
        queue.enqueue(await plans(destination, [date]), 'normal')
        results.push({ destination, origin: 'created' })
      } catch (e) {
        skip((e instanceof Error ? e.message : 'Not ready.').replace(`${date} · `, ''))
      }
    }
    return results
  }
  async function command(raw: unknown) {
    const cmd: Command = commandSchema.parse(raw)
    if ('scenario' in cmd && !scenariosFor(cmd.destination).includes(cmd.scenario))
      throw Error('That practice problem does not apply to this destination.')
    switch (cmd.type) {
      case 'connection':
        queue.connect(cmd.destination, cmd.enabled)
        break
      case 'sample': {
        const need = dependencies[cmd.destination]
        const date = sampleDate(series, db.clock())
        if (need && !upstream(cmd.destination, date, true))
          throw Error(`Run a ${need.label} sample first. This sample uses its result.`)
        queue.enqueue(
          [
            samplePlan(
              series,
              db.clock(),
              builders[cmd.destination],
              slot(cmd.destination),
              !!need,
            ),
          ],
          cmd.scenario,
        )
        break
      }
      case 'enqueue':
        queue.enqueue(await plans(cmd.destination, cmd.dates), cmd.scenario)
        break
      case 'ship': {
        // Ship first, so the board returned includes the runs it just queued or retried.
        const results = await ship(cmd.date)
        return { ...queue.board(), shipped: { date: cmd.date, results } }
      }
      default:
        queue.control(cmd.id, cmd.type)
    }
    return queue.board()
  }
  return { queue, command }
}
