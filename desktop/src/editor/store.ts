import { randomUUID } from 'node:crypto'
import { statSync } from 'node:fs'
import { copyFile, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { basename, extname, join } from 'node:path'
import { type Db, getSetting, setSetting, upsertDay } from '../engine/db/index.js'
import { type Asset, type Day, daySchema, type Output, type Slot, settle, slots } from './day.js'

type Grant = { path: string; slot: Slot; size: number; mtime: number }
export const extensions = {
  video: ['mp4', 'mov', 'webm', 'm4v'],
  photo: ['jpg', 'jpeg', 'webp', 'png'],
  thumbnail: ['jpg', 'jpeg', 'webp', 'png'],
}
export function attach(db: Db, path: string, slot: Slot): Asset {
  const stat = statSync(path)
  if (
    !stat.isFile() ||
    !stat.size ||
    !extensions[slot].includes(extname(path).slice(1).toLowerCase())
  )
    throw Error(`Choose a nonempty ${extensions[slot].join(', ')} file.`)
  const id = randomUUID()
  setSetting(db, `attachment.${id}`, { path, slot, size: stat.size, mtime: stat.mtimeMs })
  return { id, name: basename(path), size: stat.size, offline: false }
}
export function resolveFile(db: Db, id: string, slot?: Slot) {
  const grant = getSetting<Grant>(db, `attachment.${id}`)
  if (!grant || (slot && grant.slot !== slot)) throw Error('Unknown attachment')
  const stat = statSync(grant.path, { throwIfNoEntry: false })
  if (!stat?.isFile() || stat.size !== grant.size || stat.mtimeMs !== grant.mtime)
    throw Error('File changed or unavailable. Attach it again.')
  return grant.path
}
export function loadDays(db: Db, series: string) {
  const days: Record<string, Day> = {}
  for (const row of db.all<{ manual: string }>(
    'SELECT manual FROM days WHERE series_id=? AND manual IS NOT NULL',
    series,
  )) {
    const day = daySchema.parse(JSON.parse(row.manual))
    for (const slot of slots) {
      const asset = day[slot]
      if (!asset) continue
      try {
        resolveFile(db, asset.id, slot)
        asset.offline = false
      } catch {
        asset.offline = true
      }
    }
    days[day.date] = day
  }
  return days
}
export function saveDay(db: Db, series: string, day: Day) {
  const data = settle(daySchema.parse(day))
  const row = upsertDay(db, series, data.date)
  db.run(
    'UPDATE days SET manual=?, updated_at=? WHERE id=?',
    JSON.stringify(data),
    db.now(),
    row.id,
  )
}
export type Delivery = { day: Day; selected: Output[] }

async function writeDay(db: Db, folder: string, { day, selected }: Delivery) {
  const names = new Map<Slot, string>()
  for (const slot of new Set(selected.flatMap((o) => o.files))) {
    const file = day[slot]
    if (!file) throw Error(`Missing ${slot}`)
    const path = resolveFile(db, file.id, slot)
    const name = slot + extname(path)
    await copyFile(path, join(folder, name))
    resolveFile(db, file.id, slot)
    names.set(slot, name)
  }
  const checklist = [
    `Daily Life · ${day.date}`,
    'Confirm the destination account and schedule before posting.',
    '',
  ]
  for (const o of selected) {
    checklist.push(`[ ] ${o.name} — ${o.action}`)
    await writeFile(
      join(folder, `${o.name}.txt`),
      [
        o.name,
        o.schedule,
        o.action,
        o.files.map((f) => names.get(f)).join(', '),
        '',
        o.heading,
        '',
        o.body,
        ...(o.sms && o.sms !== o.body ? ['', 'SMS', o.sms] : []),
      ].join('\n'),
    )
  }
  await writeFile(join(folder, 'Checklist.txt'), checklist.join('\n'))
}

export async function packet(db: Db, parent: string, deliveries: Delivery[]) {
  const sorted = [...deliveries].sort((a, b) => a.day.date.localeCompare(b.day.date))
  const first = sorted[0]?.day.date
  const last = sorted.at(-1)?.day.date
  if (!first || new Set(sorted.map((d) => d.day.date)).size !== sorted.length)
    throw Error('Choose distinct dates.')
  for (const { day, selected } of sorted) {
    if (!selected.length) throw Error('Choose ready destinations only.')
    const blocked = selected.find((o) => o.missing.length)
    if (blocked)
      throw Error(
        `Choose ready destinations only. ${day.date} · ${blocked.name} needs ${blocked.missing.join(', ')}`,
      )
  }
  const label = sorted.length === 1 ? first : `${first} to ${last}`
  const folder = await mkdtemp(join(parent, `Daily Life ${label} - `))
  try {
    const checklist = [
      'Daily Life · Staff handoff',
      'Confirm each destination account and schedule before posting.',
    ]
    for (const delivery of sorted) {
      const { day, selected } = delivery
      const target = sorted.length === 1 ? folder : join(folder, day.date)
      if (target !== folder) await mkdir(target)
      await writeDay(db, target, delivery)
      checklist.push('', day.date, ...selected.map((o) => `[ ] ${o.name} — ${o.schedule}`))
    }
    if (sorted.length > 1) await writeFile(join(folder, 'Checklist.txt'), checklist.join('\n'))
    return folder
  } catch (error) {
    await rm(folder, { recursive: true, force: true })
    throw error
  }
}
