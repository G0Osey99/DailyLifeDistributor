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
  scenariosFor,
} from './types.js'
import { prepareFile, samplePlan } from './video.js'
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
        const date = samplePlan(series, db.clock(), youtubePlan).date
        if (need && !upstream(cmd.destination, date, true))
          throw Error(`Run a ${need.label} sample first. This sample uses its result.`)
        const slot = (slotFor as Partial<Record<Destination, 'photo' | 'thumbnail'>>)[
          cmd.destination
        ]
        queue.enqueue(
          [samplePlan(series, db.clock(), builders[cmd.destination], slot, !!need)],
          cmd.scenario,
        )
        break
      }
      case 'enqueue': {
        const days = loadDays(db, series.id)
        const plans: Plan[] = []
        const slot = (slotFor as Partial<Record<Destination, 'photo' | 'thumbnail'>>)[
          cmd.destination
        ]
        for (const date of [...cmd.dates].sort()) {
          const day = days[date]
          if (!day) throw Error(`${date} has no saved entry.`)
          try {
            plans.push(
              await prepareFile(
                db,
                series,
                day,
                builders[cmd.destination],
                slot,
                upstream(cmd.destination, date, false),
              ),
            )
          } catch (e) {
            throw Error(`${date} · ${e instanceof Error ? e.message : 'Invalid file'}`)
          }
        }
        const current = loadDays(db, series.id)
        for (const plan of plans) {
          const before = days[plan.date],
            after = current[plan.date]
          if (
            !before ||
            !after ||
            after[plan.file.slot ?? 'video']?.offline ||
            outputs(before, preset(series))[outputIndex[cmd.destination]]?.signature !==
              outputs(after, preset(series))[outputIndex[cmd.destination]]?.signature
          )
            throw Error('An entry changed during review. Check it and try again.')
        }
        queue.enqueue(plans, cmd.scenario)
        break
      }
      default:
        queue.control(cmd.id, cmd.type)
    }
    return queue.board()
  }
  return { queue, command }
}
