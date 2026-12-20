import { extname } from 'node:path'
import { Temporal } from '@js-temporal/polyfill'
import { type Day, outputs, preset } from '../../editor/day.js'
import type { Series } from '../config.js'
import type { Job, Plan, SimulationConnector } from './types.js'
import { SimulatedAuthError } from './types.js'
import { checkAspect } from './video.js'

export function publishInstant(date: string, time: string, zone: string) {
  try {
    return Temporal.PlainDateTime.from(`${date}T${time}`)
      .toZonedDateTime(zone, { disambiguation: 'reject' })
      .toInstant()
      .toString()
  } catch {
    throw Error('Choose an unambiguous time outside the daylight saving change.')
  }
}

export function youtubePlan(series: Series, day: Day, file: Plan['file'], sample = false): Plan {
  const config = series.destinations.youtube
  const [copy] = outputs(day, preset(series))
  if (!config.enabled) throw Error('YouTube is disabled for this series.')
  if (!copy || copy.missing.length) throw Error(`Missing ${copy?.missing.join(', ')}`)
  if ([...copy.heading].length > 100 || /[<>]/.test(copy.heading))
    throw Error('Use a title of up to 100 characters without angle brackets.')
  if (Buffer.byteLength(copy.body) > 5000 || /[<>]/.test(copy.body))
    throw Error('Description including footer must fit 5,000 bytes and contain no angle brackets.')
  const tags = day.tags
    .split(',')
    .map((tag) => tag.trim())
    .filter(Boolean)
  if (tags.map((tag) => (tag.includes(' ') ? `"${tag}"` : tag)).join(',').length > 500)
    throw Error('Shorten tags to 500 characters.')
  checkAspect(series, file)
  const { shortsMaxS } = series.limits
  if (!(file.seconds > 0 && file.seconds <= Math.min(180, shortsMaxS)))
    throw Error('Video exceeds the Shorts duration limit.')
  const publishAt = publishInstant(day.date, day.times['YouTube Shorts'] ?? '', series.timezone)
  const mime =
    ({ '.webm': 'video/webm', '.mov': 'video/quicktime' } as Record<string, string>)[
      extname(file.name).toLowerCase()
    ] ?? 'video/mp4'
  return {
    date: day.date,
    sample,
    file,
    destination: 'youtube',
    title: copy.heading,
    schedule: copy.schedule,
    publishAt,
    request: {
      method: 'POST',
      path: '/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status&notifySubscribers=false',
      headers: {
        'Content-Type': 'application/json; charset=UTF-8',
        'X-Upload-Content-Length': String(file.size),
        'X-Upload-Content-Type': mime,
      },
      body: {
        snippet: {
          title: copy.heading,
          description: copy.body,
          categoryId: config.categoryId,
          ...(tags.length ? { tags } : {}),
        },
        status: {
          privacyStatus: 'private',
          selfDeclaredMadeForKids: config.madeForKids,
          publishAt,
        },
      },
    },
  }
}
const unit = 256 * 1024
export function nextRange(offset: number, size: number) {
  const chunk = Math.ceil(size / (12 * unit)) * unit
  const end = Math.min(offset + chunk, size) - 1
  return { end, header: `bytes ${offset}-${end}/${size}` }
}
export function acknowledged(range: string | undefined) {
  if (!range) return 0
  const match = /^bytes=0-(\d+)$/.exec(range)
  if (!match?.[1]) throw Error('Invalid simulated acknowledgement')
  return Number(match[1]) + 1
}

// Only a local protocol simulator. No network transport or OAuth token is present.
function advance(job: Job) {
  const size = job.file.size
  if (job.phase === 'Start') {
    const { snippet, status } = job.request.body as {
      snippet: { title: string }
      status: { privacyStatus: string; publishAt: string }
    }
    job.receipt = {
      title: snippet.title,
      privacyStatus: status.privacyStatus,
      publishAt: status.publishAt,
    }
    job.session = `sim-session-${job.id}`
    job.log.push('POST videos.insert · 200 · private resumable session')
    job.phase = 'Uploading'
    return
  }
  if (job.phase === 'Recovering') {
    if (job.offset === size) {
      job.phase = 'Processing'
      return
    }
    const response = job.offset ? `bytes=0-${job.offset - 1}` : undefined
    job.offset = acknowledged(response)
    job.log.push(`PUT bytes */${size} · 308 · resume at byte ${job.offset}`)
    job.phase = 'Uploading'
    return
  }
  if (job.phase === 'Uploading') {
    const { header, end } = nextRange(job.offset, size)
    if (job.attempts === 1 && (job.offset >= size / 3 || end + 1 === size)) {
      if (job.scenario === 'expired')
        throw new SimulatedAuthError(
          'Practice login expired. Reconnect the practice channel, then retry.',
        )
      if (job.scenario === 'unavailable') {
        if (job.retries >= 3)
          throw Error(
            'YouTube did not respond after three tries (practice outage). Retry to continue.',
          )
        job.retries++
        job.log.push(`PUT ${header} · 503 · retry ${job.retries} of 3`)
        job.phase = 'Recovering'
        return
      }
      if (job.scenario === 'interrupted' && !job.retries) {
        job.retries++
        job.log.push(`PUT ${header} · connection interrupted`)
        job.phase = 'Recovering'
        return
      }
    }
    job.offset = end + 1 === size ? size : acknowledged(`bytes=0-${end}`)
    job.log.push(`PUT ${header} · ${job.offset === size ? '201 Created' : '308 Resume Incomplete'}`)
    if (job.offset === size) job.phase = 'Processing'
    return
  }
  if (job.phase === 'Processing') {
    job.result = `sim-yt-${job.id}`
    job.phase = 'Verifying'
    return
  }
  if (job.phase !== 'Verifying' || !job.result) throw Error('Invalid simulation checkpoint.')
  if (
    job.receipt?.title !== job.title ||
    job.receipt.privacyStatus !== 'private' ||
    job.receipt.publishAt !== job.publishAt
  )
    throw Error('The practice schedule did not match the requested time.')
  job.log.push('GET videos.list · 200 · simulated schedule confirmed')
  job.state = 'scheduled'
  job.phase = 'Scheduled'
}
export const youtube: SimulationConnector = {
  destination: 'youtube',
  dailyStarts: { zone: 'America/Los_Angeles', limit: 100 },
  advance,
}
