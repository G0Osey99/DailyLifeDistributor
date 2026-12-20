// Display formatting shared by the editor views. Stored values stay ISO; only labels change here.
import { dateLabel } from './day.js'

function zonePart(zone: string, style: 'shortGeneric' | 'longGeneric') {
  try {
    return (
      new Intl.DateTimeFormat('en-US', { timeZone: zone, timeZoneName: style })
        .formatToParts(new Date())
        .find((part) => part.type === 'timeZoneName')?.value ?? zone
    )
  } catch {
    return zone
  }
}
/** "Eastern Time" for America/New_York. */
export const zoneName = (zone: string) => zonePart(zone, 'longGeneric')
/** "ET" for America/New_York. */
export const zoneShort = (zone: string) => zonePart(zone, 'shortGeneric')
/** "14:00" → "2:00 PM". */
export function clock(time: string) {
  const [h = 0, m = 0] = time.split(':').map(Number)
  return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`
}
/** "2:00 PM ET", or a fallback when no time is set. */
export const when = (time: string | undefined, zone: string, fallback = 'Any time that day') =>
  time ? `${clock(time)} ${zoneShort(zone)}` : fallback
export function bytes(size: number) {
  if (size >= 1024 ** 3) return `${(size / 1024 ** 3).toFixed(1)} GB`
  if (size >= 1024 ** 2) return `${Math.round(size / 1024 ** 2)} MB`
  return `${Math.max(1, Math.round(size / 1024))} KB`
}
/** An ISO instant shown in the series time zone: "Sun, Dec 20, 2:00 PM EST". */
export const instant = (iso: string, zone: string) =>
  new Date(iso).toLocaleString('en-US', {
    timeZone: zone,
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    timeZoneName: 'short',
  })
/** "2026-12-20 · 14:00 · America/New_York" → "Sun, Dec 20 · 2:00 PM ET". */
export function schedule(text: string) {
  const parts = text.split(' · ')
  const zone = parts.find((part) => part.includes('/'))
  return parts
    .filter((part) => part !== zone)
    .map((part) =>
      /^\d{4}-\d\d-\d\d$/.test(part)
        ? dateLabel(part, { weekday: 'short', month: 'short', day: 'numeric' })
        : /^\d\d:\d\d$/.test(part)
          ? `${clock(part)}${zone ? ` ${zoneShort(zone)}` : ''}`
          : part,
    )
    .join(' · ')
}
/** Turns IPC and validation errors into a sentence a person can act on. */
export function friendly(error: unknown) {
  const text = String(error instanceof Error ? error.message : error)
    .replace(/^(?:\w*Error: |Error invoking remote method '[^']+': )+/, '')
    .trim()
  if (!text) return 'Something went wrong. Try again.'
  if (/^[[{]/.test(text) || /invalid_|Invalid input|ZodError/.test(text))
    return 'That value isn’t valid. Check it and try again.'
  return text
}
