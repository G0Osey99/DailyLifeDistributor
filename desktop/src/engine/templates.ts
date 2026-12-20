// §S9: per-destination text from series templates. Pure, so the editor can render previews.
// Every default below reproduces the legacy app's text (guide Part 5 §A3, §A5-§A7).

export type TemplateSets = Partial<Record<string, Record<string, string>>>

const months = (style: 'short' | 'long', date: string) =>
  new Date(`${date}T12:00Z`).toLocaleDateString('en-US', { month: style, timeZone: 'UTC' })
const dayOf = (date: string) => Number(date.slice(8, 10))
/** "Dec 25" (legacy reflection_title). */
export const monthDayShort = (date: string) => `${months('short', date)} ${dayOf(date)}`
/** "December 25" (legacy parent_title without "Daily Life"). */
export const monthDayLong = (date: string) => `${months('long', date)} ${dayOf(date)}`
/** "December 25, 2026" (legacy email_title without "Daily Life"). */
export const longDate = (date: string) => `${monthDayLong(date)}, ${date.slice(0, 4)}`

/** Legacy normalize_vista_content: collapse whitespace, append " – passage" unless it ends the verse. */
export function normalizeVerse(scripture: string, passage: string) {
  if (!scripture) return scripture
  const text = scripture.replace(/\s+/g, ' ').trim()
  if (!passage) return text
  const norm = (s: string) => s.replace(/[–—]/g, '-').toLowerCase().trim()
  const tail = Math.max(passage.length + 5, 30)
  if (norm(text.slice(-tail)).endsWith(norm(passage))) return text
  return `${text} – ${passage}`
}
/** Legacy compose_email_message and the Vista and podcast captions: text, blank line, footer. */
export function withFooter(text: string, footer: string) {
  const body = text.trim()
  const end = footer.trim()
  if (!body) return end
  if (!end) return body
  return `${body}\n\n${end}`
}
/** Legacy YouTube Shorts description (youtube_uploader.py L527-545), exactly. */
export function shortsDescription(description: string, footer: string) {
  let text = description
  if (!text.includes('#Shorts')) text = `${text}\n#Shorts`.trim()
  if (footer.trim()) text = `${text}\n\n${footer.trim()}`
  return text
}

/** Defaults per destination and template name; a series template of the same name wins. */
export const defaultTemplates: Record<string, Record<string, string>> = {
  youtube: { title: '{{title}}', description: '{{shortsDescription}}', footer: '' },
  spotify: { title: '{{title}}', description: '{{descriptionWithFooter}}', footer: '' },
  vista: { caption: '{{captionWithFooter}}', footer: '' },
  'rock-daily': {
    parentTitle: 'Daily Life {{monthDayLong}}',
    reflectionTitle: '{{monthDayShort}}',
    reflectionContent: '{{prayer}}',
    reflectionPublicTitle: 'Pause & Pray',
    reflectionPromptTitle: 'Personal Reflection',
    reflectionPrompt: 'What is your takeaway for today?',
    vistaTitle: '{{passage}}',
    vistaContent: '{{verse}}',
    vistaTagline: 'Verse',
    spotlightTitle: '{{title}}',
    spotlightTagline: 'Watch',
  },
  'rock-email': {
    title: 'Daily Life {{longDate}}',
    message: '{{descriptionWithFooter}}',
    sms: '{{descriptionWithFooter}}',
    footer: "Here is today's Daily Life:",
  },
}

export type TextDay = {
  date: string
  title: string
  description: string
  caption: string
  tags: string
  prayer: string
  passage: string
  scripture: string
  credit: string
}
/** The fields a template can name. The footer is the destination's own. */
export function fields(day: TextDay, footer: string): Record<string, string> {
  const t = (s: string) => s.trim()
  const description = t(day.description)
  const caption = t(day.caption) || description
  return {
    date: day.date,
    title: t(day.title),
    description,
    caption,
    tags: t(day.tags),
    prayer: t(day.prayer),
    passage: t(day.passage),
    scripture: t(day.scripture),
    credit: t(day.credit),
    footer: t(footer),
    monthDayShort: monthDayShort(day.date),
    monthDayLong: monthDayLong(day.date),
    longDate: longDate(day.date),
    yymmdd: day.date.slice(2).replaceAll('-', ''),
    verse: normalizeVerse(t(day.scripture), t(day.passage)),
    shortsDescription: shortsDescription(description, footer),
    descriptionWithFooter: withFooter(description, footer),
    captionWithFooter: withFooter(caption, footer),
  }
}
/** Replaces {{field}}; a field that doesn't exist is an error naming the template and field. */
export function render(template: string, values: Record<string, string>, name: string) {
  return template.replace(/\{\{\s*([A-Za-z]\w*)\s*\}\}/g, (_, key: string) => {
    // Own fields only, so {{toString}} or {{constructor}} can't reach Object.prototype.
    const value = Object.hasOwn(values, key) ? values[key] : undefined
    if (typeof value !== 'string')
      throw Error(`Template ${name} uses {{${key}}}, which doesn't exist.`)
    return value
  })
}
/** One destination's templates, the series' over the defaults. */
export function templateSet(sets: TemplateSets, destination: string) {
  return { ...defaultTemplates[destination], ...sets[destination] }
}
/** Renders every template of a destination for a day. */
export function texts(sets: TemplateSets, destination: string, day: TextDay, footer?: string) {
  const set = templateSet(sets, destination)
  const values = fields(day, footer ?? set.footer ?? '')
  const out: Record<string, string> = {}
  for (const [key, template] of Object.entries(set)) {
    if (key !== 'footer') out[key] = render(template, values, `${destination}.${key}`)
  }
  return out
}
