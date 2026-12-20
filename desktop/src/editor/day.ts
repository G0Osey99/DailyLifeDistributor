import { z } from 'zod'
import type { Series } from '../engine/config.js'
import { type TemplateSets, texts } from '../engine/templates.js'

export const platforms = [
  'YouTube Shorts',
  'Spotify',
  'Wistia',
  'Vista Social',
  'Daily Experience',
  'Email & SMS',
] as const
export const slots = ['video', 'thumbnail', 'photo'] as const
export type Slot = (typeof slots)[number]
export const assetSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  size: z.number(),
  offline: z.boolean(),
})
export type Asset = z.infer<typeof assetSchema>
const field = z.string().default('')
export const daySchema = z.object({
  date: z.iso.date(),
  title: field,
  description: field,
  tags: field,
  caption: field,
  prayer: field,
  passage: field,
  scripture: field,
  credit: field,
  transcript: field,
  suggestions: z.array(z.string()).default([]),
  // D6: an explicit approval of the exact title, with when and where it came from.
  approved: z.object({ title: z.string(), at: z.iso.datetime(), source: z.string() }).optional(),
  emailFooter: field,
  footerOff: z.boolean().default(false),
  youtube: field,
  wistia: field,
  video: assetSchema.optional(),
  photo: assetSchema.optional(),
  thumbnail: assetSchema.optional(),
  times: z.partialRecord(z.enum(platforms), z.iso.time({ precision: -1 })).default({}),
  completed: z.partialRecord(z.enum(platforms), z.string()).default({}),
  exported: z.partialRecord(z.enum(platforms), z.string()).default({}),
})
export type Day = z.infer<typeof daySchema>
export type Preset = ReturnType<typeof preset>
export function preset(s: Series) {
  const times: Day['times'] = {}
  for (const [key, p] of [
    ['youtube', 0],
    ['spotify', 1],
    ['vista', 3],
  ] as const) {
    const time = s.times[key]
    if (time && time !== 'TODO') times[platforms[p]] = time
  }
  return {
    series: s.name,
    times,
    zone: s.timezone,
    mediaName: s.destinations.wistia.mediaName,
    folder: s.destinations.wistia.projectName,
    templates: s.templates as TemplateSets,
    email: s.templates['rock-email']?.footer ?? "Here is today's Daily Life:",
  }
}
export function blank(date: string, settings: Preset) {
  return daySchema.parse({ date, times: settings.times })
}
export function dateLabel(
  date: string,
  options: Intl.DateTimeFormatOptions = { month: 'long', day: 'numeric', year: 'numeric' },
) {
  return new Date(`${date}T12:00Z`).toLocaleDateString('en-US', { ...options, timeZone: 'UTC' })
}
export function shift(date: string, days: number) {
  const d = new Date(`${date}T12:00Z`)
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}
export function week(date: string) {
  const offset = (new Date(`${date}T12:00Z`).getUTCDay() + 6) % 7
  return Array.from({ length: 7 }, (_, i) => shift(date, i - offset))
}
// YouTube video ids are 11 characters; anything else is a typo or a placeholder.
const videoId = /^[\w-]{11}$/
export function youtubeLink(url: string) {
  try {
    const u = new URL(url)
    return (
      u.protocol === 'https:' &&
      ((['youtube.com', 'www.youtube.com', 'm.youtube.com'].includes(u.hostname) &&
        ((u.pathname === '/watch' && videoId.test(u.searchParams.get('v') ?? '')) ||
          videoId.test(u.pathname.match(/^\/shorts\/([^/]+)\/?$/)?.[1] ?? ''))) ||
        (u.hostname === 'youtu.be' && videoId.test(u.pathname.slice(1))))
    )
  } catch {
    return false
  }
}
export const titleLimit = 100
export const smsLimit = 160
export function limits(d: Day, p: Preset) {
  const list = outputs(d, p)
  const link = d.youtube.trim()
  return [
    { label: 'YouTube title', used: d.title.trim().length, max: titleLimit },
    { label: 'Instagram caption', used: list[3]?.body.length ?? 0, max: 2200 },
    {
      label: 'SMS',
      used: (list[5]?.sms.length ?? 0) + (link ? link.length + 2 : 0),
      max: smsLimit,
    },
  ]
}
/** Drops an approval once the title no longer matches it (D6). */
export function settle(d: Day): Day {
  if (!d.approved || d.approved.title === d.title.trim()) return d
  const { approved: _, ...rest } = d
  return rest
}
export function approve(d: Day, at = new Date().toISOString()): Day {
  const title = d.title.trim()
  if (!title) throw Error('Write or pick a title first.')
  const n = d.suggestions.indexOf(title)
  return { ...d, approved: { title, at, source: n >= 0 ? `suggestion ${n + 1}` : 'edited' } }
}
export function outputs(d: Day, p: Preset) {
  const title = d.title.trim(),
    desc = d.description.trim(),
    caption = d.caption.trim() || desc
  const join = (...parts: string[]) => parts.filter(Boolean).join('\n\n')
  // A broken series template shows up as a missing item on its own destination only.
  const problems = new Map<string, string>()
  const text = (destination: string, footer?: string): Record<string, string> => {
    try {
      return texts(p.templates, destination, d, footer)
    } catch (e) {
      problems.set(destination, e instanceof Error ? e.message : 'Template error')
      return {}
    }
  }
  const yt = text('youtube'),
    pod = text('spotify'),
    social = text('vista'),
    rock = text('rock-daily'),
    mail = text('rock-email', d.footerOff ? '' : d.emailFooter.trim() || p.email)
  const make = (
    i: number,
    heading: string,
    body: string,
    files: Slot[],
    required: Record<string, unknown>,
    action: string,
    template?: string,
    sms = '',
  ) => {
    const name = platforms[i] as (typeof platforms)[number]
    const time = d.times[name]
    const broken = template && problems.get(template)
    const missing = [
      ...(broken ? [broken] : []),
      ...Object.entries(required)
        .filter(([, v]) => !v)
        .map(([k]) => k),
    ]
    for (const slot of files) {
      if (!d[slot] || d[slot].offline)
        missing.push(
          { video: 'Vertical video', thumbnail: 'Email thumbnail', photo: 'Verse photo' }[slot],
        )
    }
    if ([0, 1, 3].includes(i) && !time) missing.push('Publish time')
    const schedule = [d.date, time, p.zone].filter(Boolean).join(' · ')
    const signature = JSON.stringify([
      heading,
      body,
      action,
      schedule,
      ...files.map((k) => d[k]?.id),
      // Only an SMS that differs from the body, so existing signatures stay valid.
      ...(sms && sms !== body ? [sms] : []),
    ])
    return {
      name,
      heading,
      body,
      sms,
      files,
      missing,
      schedule,
      action,
      signature,
      done: d.completed[name] === signature,
      exported: d.exported[name] === signature,
    }
  }
  return [
    make(
      0,
      yt.title ?? title,
      yt.description ?? '',
      ['video'],
      {
        Title: title,
        Description: desc,
        [`Title under ${titleLimit} characters`]: title.length <= titleLimit,
      },
      `Schedule a Short${d.tags.trim() ? ` · Tags: ${d.tags.trim()}` : ''}`,
      'youtube',
    ),
    make(
      1,
      pod.title ?? title,
      pod.description ?? '',
      ['video'],
      { Title: title, Description: desc },
      'Schedule a video episode',
      'spotify',
    ),
    make(
      2,
      p.mediaName.replaceAll('YYMMDD', d.date.slice(2).replaceAll('-', '')),
      p.folder,
      ['video'],
      {},
      'Upload to the folder and confirm Rock sync',
    ),
    make(
      3,
      'Instagram & Facebook',
      social.caption ?? '',
      ['video'],
      { Caption: caption },
      'Schedule one post for both profiles',
      'vista',
    ),
    make(
      4,
      rock.parentTitle ?? '',
      join(
        `Reflection · ${rock.reflectionTitle}\n${rock.reflectionContent}`,
        `Vista · ${rock.vistaTitle}\n${rock.vistaContent}\nPhoto: ${d.credit.trim()}`,
        `Spotlight · ${rock.spotlightTitle}\n${d.wistia.trim() || 'Waiting on the Wistia video name'}`,
      ),
      ['photo'],
      {
        Title: title,
        Prayer: d.prayer.trim(),
        Passage: d.passage.trim(),
        Scripture: d.scripture.trim(),
        'Photo credit': d.credit.trim(),
        'Wistia video name': d.wistia.trim(),
      },
      'In Rock, add the Daily Experience with its Reflection, Vista and Spotlight sections',
      'rock-daily',
    ),
    make(
      5,
      mail.title ?? '',
      mail.message ?? '',
      ['thumbnail'],
      { Description: desc, 'YouTube link': youtubeLink(d.youtube.trim()) },
      `Save as a Rock draft · ${mail.sms === mail.message ? 'SMS mirrors the email' : 'SMS has its own text'} · YouTube: ${d.youtube || 'waiting on the Short'}`,
      'rock-email',
      mail.sms ?? '',
    ),
  ]
}
export type Output = ReturnType<typeof outputs>[number]
