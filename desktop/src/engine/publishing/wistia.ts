import { type Day, outputs, preset } from '../../editor/day.js'
import type { Series } from '../config.js'
import {
  type Job,
  outputIndex,
  type Plan,
  SimulatedAuthError,
  type SimulationConnector,
} from './types.js'
import { checkAspect } from './video.js'

// Deliberately invalid as a Wistia project ID, even when a series has real IDs configured.
const project = 'sim-wistia-folder'
export function wistiaPlan(series: Series, day: Day, file: Plan['file'], sample = false): Plan {
  if (!series.destinations.wistia.enabled) throw Error('Wistia is disabled for this series.')
  const copy = outputs(day, preset(series))[outputIndex.wistia]
  if (!copy || copy.missing.length) throw Error(`Missing ${copy?.missing.join(', ')}`)
  checkAspect(series, file)
  if (!Number.isFinite(file.seconds) || file.seconds <= 0 || file.size <= 0)
    throw Error('Check the video duration and size.')
  return {
    destination: 'wistia',
    date: day.date,
    title: copy.heading,
    sample,
    file,
    schedule: `${day.date} · ${copy.body}`,
    request: {
      method: 'POST',
      path: 'https://upload.wistia.com/',
      headers: { 'Content-Type': 'multipart/form-data' },
      body: { name: copy.heading, project_id: project, file: file.name },
    },
  }
}

function advance(job: Job) {
  if (job.phase === 'Start') {
    // After acceptance a manual retry only repeats the status check.
    if (job.media) {
      job.phase = 'Processing'
      return
    }
    job.offset = 0
    job.phase = 'Uploading'
    job.log.push('POST multipart upload started')
    return
  }
  if (job.phase === 'Uploading') {
    const { size } = job.file
    if (job.attempts === 1 && job.offset >= size / 3) {
      if (job.scenario === 'expired')
        throw new SimulatedAuthError(
          'Practice login expired. Reconnect the practice channel, then retry.',
        )
      if (job.scenario === 'interrupted' && !job.retries) {
        job.retries++
        job.offset = 0
        job.phase = 'Start'
        job.log.push('Interrupted before acceptance · restarting from byte 0')
        return
      }
    }
    job.offset = Math.min(size, job.offset + Math.ceil(size / 8))
    if (job.offset === size) {
      const { name, project_id } = job.request.body
      if (typeof name !== 'string' || typeof project_id !== 'string')
        throw Error('Invalid simulated upload.')
      job.media = { name, project_id, hashed_id: `sim-wistia-${job.id}` }
      job.phase = 'Encoding queued'
      job.log.push(`Upload accepted · ${job.media.hashed_id} · queued`)
    }
    return
  }
  const media = job.media
  if (!media) throw Error('Missing simulated Wistia receipt.')
  const poll = `GET /v2/medias/${media.hashed_id}.json`
  if (job.phase === 'Encoding queued') {
    job.phase = 'Processing'
    job.log.push(`${poll} · processing`)
    return
  }
  if (job.phase !== 'Processing') throw Error('Invalid simulation checkpoint.')
  if (job.scenario === 'unavailable' && job.attempts === 1) {
    if (job.retries >= 3)
      throw Error('Wistia did not confirm the upload (practice outage). Retry to check again.')
    job.log.push(`${poll} · 503 · retry ${++job.retries} of 3`)
    return
  }
  if (media.name !== job.title || media.project_id !== project)
    throw Error('The practice upload’s name or folder did not match. Check the Wistia video name.')
  job.result = media.hashed_id
  job.log.push(`${poll} · ready · name and folder verified`)
  job.phase = 'Processed'
  job.state = 'processed'
}
export const wistia: SimulationConnector = { destination: 'wistia', advance }
