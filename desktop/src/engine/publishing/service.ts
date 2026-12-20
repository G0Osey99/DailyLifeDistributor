import { outputs, preset } from '../../editor/day.js'
import { loadDays, resolveFile } from '../../editor/store.js'
import type { Series } from '../config.js'
import type { Db } from '../db/index.js'
import { SimulationQueue } from './queue.js'
import { commandSchema, outputIndex, type Plan, scenariosFor } from './types.js'
import { prepareVideo, samplePlan } from './video.js'
import { vista, vistaPlan } from './vista.js'
import { wistia, wistiaPlan } from './wistia.js'
import { youtube, youtubePlan } from './youtube.js'

const builders = { youtube: youtubePlan, wistia: wistiaPlan, vista: vistaPlan }

export function publishing(db: Db, series: Series) {
  const queue = new SimulationQueue(db, series.id, [youtube, wistia, vista], (job) => {
    if (!job.sample && !job.media) resolveFile(db, job.file.id, 'video')
  })
  async function command(raw: unknown) {
    const cmd = commandSchema.parse(raw)
    if ('scenario' in cmd && !scenariosFor(cmd.destination).includes(cmd.scenario))
      throw Error('That practice problem does not apply to this destination.')
    switch (cmd.type) {
      case 'connection':
        queue.connect(cmd.destination, cmd.enabled)
        break
      case 'sample':
        queue.enqueue([samplePlan(series, db.clock(), builders[cmd.destination])], cmd.scenario)
        break
      case 'enqueue': {
        const days = loadDays(db, series.id)
        const plans: Plan[] = []
        for (const date of [...cmd.dates].sort()) {
          const day = days[date]
          if (!day) throw Error(`${date} has no saved entry.`)
          try {
            plans.push(await prepareVideo(db, series, day, builders[cmd.destination]))
          } catch (e) {
            throw Error(`${date} · ${e instanceof Error ? e.message : 'Invalid video'}`)
          }
        }
        const current = loadDays(db, series.id)
        for (const plan of plans) {
          const before = days[plan.date],
            after = current[plan.date]
          if (
            !before ||
            !after ||
            after.video?.offline ||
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
