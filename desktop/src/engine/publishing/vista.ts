import { type Day, outputs, preset } from '../../editor/day.js'
import type { Series } from '../config.js'
import {
  type Job,
  outputIndex,
  type Plan,
  type Profile,
  SimulatedAuthError,
  type SimulationConnector,
} from './types.js'
import { checkAspect } from './video.js'
import { publishInstant } from './youtube.js'

// Only POST /v2/posts/save with an x-api-key is confirmed (guide Part 5 §B). The media
// step, field names and per-profile receipt below are placeholders until M3 confirms the
// API reference. Profile ids are synthetic even when a series has real ones configured.
export const captionLimit = 2200
export function vistaPlan(series: Series, day: Day, file: Plan['file'], sample = false): Plan {
  const config = series.destinations.vista
  if (!config.enabled) throw Error('Vista Social is disabled for this series.')
  const copy = outputs(day, preset(series))[outputIndex.vista]
  if (!copy || copy.missing.length) throw Error(`Missing ${copy?.missing.join(', ')}`)
  if ([...copy.body].length > captionLimit)
    throw Error(
      `Shorten the caption and footer to ${captionLimit.toLocaleString('en-US')} characters for Instagram.`,
    )
  checkAspect(series, file)
  if (!Number.isFinite(file.seconds) || file.seconds <= 0 || file.size <= 0)
    throw Error('Check the video duration and size.')
  const networks = [...new Set(config.profiles.map((p) => p.network))]
  const publishAt = publishInstant(day.date, day.times['Vista Social'] ?? '', series.timezone)
  return {
    destination: 'vista',
    date: day.date,
    sample,
    file,
    title: copy.heading,
    schedule: copy.schedule,
    publishAt,
    request: {
      method: 'POST',
      path: '/v2/posts/save',
      headers: { 'Content-Type': 'application/json' },
      body: {
        profiles: networks.map((network) => ({ network, id: `sim-vista-${network}` })),
        message: copy.body,
        media: [{ type: 'video', file: file.name }],
        publish_at: publishAt,
        timezone: series.timezone,
      },
    },
  }
}

type Body = { profiles: Profile[]; message: string; publish_at: string }
function advance(job: Job) {
  const body = job.request.body as Body
  // The queue resumes a job with an accepted upload at Recovering.
  if (job.phase === 'Start' || job.phase === 'Recovering') {
    job.profiles ??= body.profiles.map((p) => ({ ...p, state: 'pending' }))
    // A retry after the video was accepted only repeats the post for missing profiles.
    if (job.session) {
      job.phase = 'Posting'
      return
    }
    job.offset = 0
    job.phase = 'Uploading'
    job.log.push('POST media upload started')
    return
  }
  if (job.phase === 'Uploading') {
    const { size } = job.file
    if (job.attempts === 1 && job.offset >= size / 3) {
      if (job.scenario === 'expired')
        throw new SimulatedAuthError(
          'Practice login expired. Reconnect the practice account, then retry.',
        )
      if (job.scenario === 'interrupted' && !job.retries) {
        job.retries++
        job.offset = 0
        job.phase = 'Start'
        job.log.push('Interrupted before the video was accepted · restarting from byte 0')
        return
      }
    }
    job.offset = Math.min(size, job.offset + Math.ceil(size / 8))
    if (job.offset === size) {
      job.session = `sim-vista-media-${job.id}`
      job.phase = 'Posting'
      job.log.push(`Video accepted · ${job.session}`)
    }
    return
  }
  const profiles = job.profiles
  if (!profiles) throw Error('Missing simulated profiles.')
  if (job.phase === 'Posting') {
    const pending = profiles.filter((p) => p.state !== 'scheduled')
    const names = pending.map((p) => p.network).join(' + ')
    if (job.scenario === 'unavailable' && job.attempts === 1) {
      if (job.retries >= 3)
        throw Error(
          'Vista Social did not respond after three tries (practice outage). Retry to continue.',
        )
      job.log.push(`POST /v2/posts/save · ${names} · 503 · retry ${++job.retries} of 3`)
      return
    }
    for (const p of pending) {
      if (job.scenario === 'profile' && job.attempts === 1 && p.network === 'instagram') {
        p.state = 'failed'
        p.error = 'Instagram did not accept the Reel (practice rejection).'
        continue
      }
      p.state = 'scheduled'
      p.error = undefined
      p.post = `sim-vista-${p.network}-${job.id}`
    }
    job.log.push(
      `POST /v2/posts/save · ${names} · ${pending.map((p) => `${p.network} ${p.state}`).join(', ')}`,
    )
    const failed = profiles.filter((p) => p.state === 'failed')
    if (failed.length)
      throw Error(
        `${failed.map((p) => p.error).join(' ')} The other profile is scheduled. Retry posts only the missing one.`,
      )
    job.phase = 'Verifying'
    return
  }
  if (job.phase !== 'Verifying') throw Error('Invalid simulation checkpoint.')
  if (
    body.message.length === 0 ||
    body.publish_at !== job.publishAt ||
    profiles.some((p) => p.state !== 'scheduled' || !p.post)
  )
    throw Error('The practice post did not match the requested profiles or time.')
  job.result = profiles.map((p) => p.post).join(', ')
  job.log.push(
    `GET posts · ${profiles.map((p) => p.network).join(' + ')} · time and status confirmed`,
  )
  job.state = 'scheduled'
  job.phase = 'Scheduled'
}
export const vista: SimulationConnector = { destination: 'vista', advance }
