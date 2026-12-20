import { type Day, outputs, preset, youtubeLink } from '../../editor/day.js'
import type { Series } from '../config.js'
import { type TemplateSets, texts } from '../templates.js'
import {
  type Destination,
  dependencies,
  type Job,
  outputIndex,
  type Plan,
  SimulatedAuthError,
  type SimulationConnector,
  span,
} from './types.js'

// Local practice only. Rock's REST paths, attribute keys and channel ids below are placeholders
// until M1 and M2 confirm them; the channel ids are deliberately invalid, even when the series
// has real ones. Nothing here can send an email or SMS.
const later = {
  'rock-email': '(this date’s YouTube Short)',
  'rock-daily': '(this date’s Wistia video)',
}

function copyFor(
  series: Series,
  day: Day,
  destination: 'rock-email' | 'rock-daily',
  upstream: boolean,
) {
  if (!series.destinations[destination].enabled)
    throw Error(
      `${destination === 'rock-email' ? 'Rock Email' : 'Daily Experience'} is disabled for this series.`,
    )
  const copy = outputs(day, preset(series))[outputIndex[destination]]
  if (!copy) throw Error('Missing output.')
  const need = dependencies[destination]
  const missing = copy.missing.filter((m) => !(upstream && m === need?.field))
  if (missing.includes(need?.field ?? ''))
    throw Error(
      `Missing ${need?.field}. Add it in Planner, or run this date’s ${need?.label} first.`,
    )
  if (missing.length) throw Error(`Missing ${missing.join(', ')}`)
  return copy
}
function checkFile(file: Plan['file']) {
  if (!(file.size > 0 && file.width > 0 && file.height > 0)) throw Error('Check the image file.')
}
/** Rock gets the plain watch link, whichever form was typed (no /shorts/, youtu.be or tracking). */
function watchUrl(link: string) {
  const u = new URL(link)
  const id =
    u.hostname === 'youtu.be'
      ? u.pathname.slice(1)
      : (u.searchParams.get('v') ?? u.pathname.match(/^\/shorts\/([^/]+)/)?.[1])
  return `https://www.youtube.com/watch?v=${id}`
}

export function rockEmailPlan(
  series: Series,
  day: Day,
  file: Plan['file'],
  sample = false,
  upstream = false,
): Plan {
  const copy = copyFor(series, day, 'rock-email', upstream)
  checkFile(file)
  const typed = day.youtube.trim()
  const link = youtubeLink(typed) ? watchUrl(typed) : typed
  const mail = texts(
    series.templates as TemplateSets,
    'rock-email',
    day,
    day.footerOff ? '' : day.emailFooter.trim() || undefined,
  )
  const needs: Destination | undefined = youtubeLink(typed) ? undefined : 'youtube'
  const wait = series.waits['youtube.url']
  return {
    destination: 'rock-email',
    date: day.date,
    sample,
    file: { ...file, slot: 'thumbnail' },
    title: copy.heading,
    schedule: copy.schedule,
    ...(needs ? { needs } : {}),
    ...(wait ? { wait } : {}),
    request: {
      method: 'POST',
      path: '/api/ContentChannelItems',
      headers: { 'Content-Type': 'application/json' },
      body: {
        ContentChannelId: 'sim-rock-email-channel',
        Title: copy.heading,
        StartDateTime: `${day.date}T00:00:00`,
        AttributeValues: {
          EmailMessage: mail.message,
          SMSMessage: mail.sms,
          YouTubeLink: needs ? later['rock-email'] : link,
          Thumbnail: file.name,
          Sent: 'No',
        },
      },
    },
  }
}

export function rockDailyPlan(
  series: Series,
  day: Day,
  file: Plan['file'],
  sample = false,
  upstream = false,
): Plan {
  const copy = copyFor(series, day, 'rock-daily', upstream)
  checkFile(file)
  const media = day.wistia.trim()
  // A typed name must be this date's video; another date's result is never substituted.
  const stamp = day.date.slice(2).replaceAll('-', '')
  if (media && !media.includes(stamp))
    throw Error(
      `“${media}” isn’t this date’s Wistia video. Expected “${series.destinations.wistia.mediaName.replaceAll('YYMMDD', stamp)}”.`,
    )
  const needs: Destination | undefined = media ? undefined : 'wistia'
  const wait = series.waits['rock.mediaSynced']
  const text = texts(series.templates as TemplateSets, 'rock-daily', day)
  const { settings } = series.destinations['rock-daily']
  return {
    destination: 'rock-daily',
    date: day.date,
    sample,
    file: { ...file, slot: 'photo' },
    title: copy.heading,
    schedule: copy.schedule,
    ...(needs ? { needs } : {}),
    ...(wait ? { wait } : {}),
    request: {
      method: 'POST',
      path: '/api/ContentChannelItems',
      headers: { 'Content-Type': 'application/json' },
      body: {
        children: [
          {
            name: 'Reflection',
            ContentChannelId: 'sim-rock-reflection',
            Title: text.reflectionTitle,
            Content: text.reflectionContent,
            AttributeValues: {
              PublicTitle: text.reflectionPublicTitle ?? '',
              PromptTitle: text.reflectionPromptTitle ?? '',
              Prompt: text.reflectionPrompt ?? '',
            },
          },
          {
            name: 'Vista',
            ContentChannelId: 'sim-rock-vista',
            Title: text.vistaTitle,
            Content: text.vistaContent,
            AttributeValues: {
              Tagline: text.vistaTagline ?? '',
              BackgroundImage: file.name,
              PhotoCredit: day.credit.trim(),
              HasLikesEnabled: settings.vistaHasLikes,
            },
          },
          {
            name: 'Spotlight',
            ContentChannelId: 'sim-rock-spotlight',
            Title: text.spotlightTitle,
            AttributeValues: {
              Tagline: text.spotlightTagline ?? '',
              VideoOrientation: settings.spotlightOrientation,
              MediaElement: needs ? later['rock-daily'] : media,
            },
          },
        ],
        parent: {
          name: 'Parent',
          ContentChannelId: 'sim-rock-parent',
          Title: copy.heading,
          StartDateTime: `${day.date}T00:00:00`,
          AttributeValues: {
            EnablePrayer: settings.enablePrayer,
            PrayerCount: settings.prayerCount,
          },
        },
      },
    },
  }
}

const expired = () =>
  new SimulatedAuthError('Practice Rock login expired. Reconnect the practice channel, then retry.')
/** Upload the image once; returns true when Rock holds the binary file. */
function upload(job: Job) {
  if (job.phase !== 'Uploading') {
    job.offset = 0
    job.phase = 'Uploading'
    job.log.push(`POST /api/BinaryFiles/Upload · ${job.file.name} started`)
    return false
  }
  if (job.attempts === 1 && job.scenario === 'expired' && job.offset >= job.file.size / 3)
    throw expired()
  job.offset = Math.min(job.file.size, job.offset + Math.ceil(job.file.size / 4))
  if (job.offset < job.file.size) return false
  job.session = `sim-rock-file-${job.id}`
  job.log.push(`Image stored · ${job.session}`)
  return true
}
function outage(job: Job, request: string) {
  if (job.scenario !== 'unavailable' || job.attempts !== 1) return false
  if (job.retries >= 3)
    throw Error('Rock did not respond after three tries (practice outage). Retry to continue.')
  job.log.push(`${request} · 503 · retry ${++job.retries} of 3`)
  return true
}
const itemId = (job: Job, name: string) => `sim-rock-${name.toLowerCase()}-${job.id}`
/** A dropped response after Rock accepted a create; the next step must look before creating. */
function dropped(job: Job, name: string) {
  if (job.scenario !== 'interrupted' || job.attempts !== 1 || job.retries) return false
  job.retries++
  job.log.push(`POST /api/ContentChannelItems · ${name} · connection dropped before the reply`)
  job.phase = 'Reconciling'
  return true
}
function reconcile(job: Job, names: string[]) {
  job.items ??= []
  for (const name of names) {
    if (job.items.some((i) => i.name === name)) continue
    // The practice server kept what it accepted before the drop: exactly one item per name.
    const accepted = job.log.some((l) => l.includes(` · ${name} · connection dropped`))
    job.log.push(
      accepted
        ? `GET ${name} by title and date · 1 match from this run · reusing ${itemId(job, name)}`
        : `GET ${name} by title and date · no match`,
    )
    if (accepted) job.items.push({ name, id: itemId(job, name) })
  }
}

function advanceEmail(job: Job) {
  const body = job.request.body as { AttributeValues: Record<string, unknown> }
  if (job.phase === 'Start' || job.phase === 'Recovering') {
    job.phase = job.items?.length ? 'Saving fields' : job.session ? 'Creating item' : 'Start'
    if (job.phase !== 'Start') return
  }
  if (job.phase === 'Start' || job.phase === 'Uploading') {
    if (upload(job)) job.phase = 'Creating item'
    return
  }
  if (job.phase === 'Reconciling') {
    reconcile(job, ['Email'])
    job.phase = job.items?.length ? 'Saving fields' : 'Creating item'
    return
  }
  if (job.phase === 'Creating item') {
    if (outage(job, 'POST /api/ContentChannelItems · Email')) return
    if (dropped(job, 'Email')) return
    job.items = [{ name: 'Email', id: itemId(job, 'Email') }]
    job.log.push(`POST /api/ContentChannelItems · Email · ${itemId(job, 'Email')} · Sent = No`)
    job.phase = 'Saving fields'
    return
  }
  if (job.phase === 'Saving fields') {
    job.link = job.upstream
      ? `https://www.youtube.com/watch?v=${job.upstream.id}`
      : String(body.AttributeValues.YouTubeLink)
    job.log.push(
      `POST /api/AttributeValues · Email, SMS, YouTube Link, Thumbnail · Sent = No · link ${job.link}`,
    )
    job.phase = 'Verifying'
    return
  }
  if (job.phase !== 'Verifying') throw Error('Invalid simulation checkpoint.')
  const item = job.items?.[0]
  if (!item || !job.link || body.AttributeValues.Sent !== 'No')
    throw Error('The practice email item did not match. Check it in Rock before retrying.')
  job.result = item.id
  job.log.push(`GET ${item.id} · title, link and Sent = No confirmed · practice items never send`)
  job.state = 'processed'
  job.phase = 'Draft saved'
}

const children = ['Reflection', 'Vista', 'Spotlight']
/** The Wistia media Spotlight uses: the synced upstream video, or the name typed in Planner. */
function spotlightMedia(job: Job) {
  if (job.upstream) return job.link ?? ''
  const body = job.request.body as { children: { AttributeValues: { MediaElement?: unknown } }[] }
  return String(body.children[2]?.AttributeValues.MediaElement ?? '')
}
function advanceDaily(job: Job) {
  const folder = 'Rock media'
  if (job.phase === 'Start' || job.phase === 'Recovering') {
    if (!job.session) job.phase = 'Start'
    else if (job.upstream && !job.link) job.phase = 'Waiting for Rock sync'
    else job.phase = 'Creating items'
    if (job.phase !== 'Start') return
  }
  if (job.phase === 'Start' || job.phase === 'Uploading') {
    if (upload(job))
      job.phase = job.upstream && !job.link ? 'Waiting for Rock sync' : 'Creating items'
    return
  }
  if (job.phase === 'Waiting for Rock sync') {
    const name = job.upstream?.title ?? ''
    job.polls = (job.polls ?? 0) + 1
    // Rock picks up Wistia media on its own schedule; an upload receipt alone proves nothing.
    const needed = job.scenario === 'delayed' && job.attempts === 1 ? 6 : 2
    const poll = job.wait?.pollS ?? 300
    if (job.polls < needed) {
      if (job.wait && job.polls * poll > job.wait.capS)
        throw Error(
          `Rock hadn’t picked up ${name} after ${span(job.wait.capS)}. Check the video in Wistia and Rock, then retry.`,
        )
      job.log.push(`GET ${folder} · ${name} not synced yet · next check in ${span(poll)}`)
      return 'waiting'
    }
    job.link = name
    job.log.push(`GET ${folder} · ${name} synced · Spotlight can use it`)
    job.phase = 'Creating items'
    return
  }
  if (job.phase === 'Reconciling') {
    reconcile(job, [...children, 'Parent'])
    job.phase = 'Creating items'
    return
  }
  if (job.phase === 'Creating items') {
    job.items ??= []
    const next = [...children, 'Parent'].find((n) => !job.items?.some((i) => i.name === n))
    if (!next) {
      job.log.push(
        'POST /api/ContentChannelItemAssociations · Parent → Reflection, Vista, Spotlight',
      )
      job.phase = 'Verifying'
      return
    }
    if (outage(job, `POST /api/ContentChannelItems · ${next}`)) return
    if (next === 'Spotlight' && dropped(job, next)) return
    job.items.push({ name: next, id: itemId(job, next) })
    job.log.push(
      `POST /api/ContentChannelItems · ${next} · ${itemId(job, next)}${next === 'Spotlight' ? ` · media ${spotlightMedia(job)}` : ''}`,
    )
    return
  }
  if (job.phase !== 'Verifying') throw Error('Invalid simulation checkpoint.')
  const names = job.items?.map((i) => i.name) ?? []
  const media = spotlightMedia(job)
  if (names.length !== 4 || new Set(names).size !== 4 || !media || media === later['rock-daily'])
    throw Error('The practice Daily Experience did not match. Check it in Rock before retrying.')
  job.result = job.items?.find((i) => i.name === 'Parent')?.id
  job.log.push('GET Parent and 3 children · titles, links and Spotlight media confirmed')
  job.state = 'scheduled'
  job.phase = 'Scheduled'
}

export const rockEmail: SimulationConnector = { destination: 'rock-email', advance: advanceEmail }
export const rockDaily: SimulationConnector = {
  destination: 'rock-daily',
  advance: advanceDaily,
  polling: (job) => job.phase === 'Waiting for Rock sync',
}
