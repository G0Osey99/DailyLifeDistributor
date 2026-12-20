import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, expect, it } from 'vitest'
import example from '../examples/daily-life.series.json' with { type: 'json' }
import { blank, type Day, daySchema, outputs, preset, week } from '../src/editor/day.js'
import { attach, loadDays, packet, saveDay } from '../src/editor/store.js'
import { parseSeries } from '../src/engine/config.js'
import { getDay, open, saveSeries, upsertDay } from '../src/engine/db/index.js'

const series = parseSeries({ ...example, sheet: undefined })
const settings = preset(series)
const date = '2026-12-31'
const cleanup: Array<() => void> = []
afterEach(() => {
  for (const fn of cleanup.splice(0)) fn()
})
function fixture() {
  const dir = mkdtempSync(join(tmpdir(), 'editor-'))
  const db = open(':memory:', { migrate: true })
  cleanup.push(() => {
    db.close()
    rmSync(dir, { recursive: true, force: true })
  })
  saveSeries(db, series)
  const video = join(dir, 'video.mp4'),
    img = join(dir, 'image.jpg')
  writeFileSync(video, 'synthetic video')
  writeFileSync(img, 'synthetic photo')
  const day: Day = {
    ...blank(date, settings),
    title: 'Breathe',
    description: 'Take a moment',
    prayer: 'Give us rest',
    passage: 'Psalm 46:10',
    scripture: 'Be still',
    credit: 'Studio',
    youtube: 'https://youtu.be/example1234',
    wistia: 'app 261231',
    video: attach(db, video, 'video'),
    thumbnail: attach(db, img, 'thumbnail'),
    photo: attach(db, img, 'photo'),
  }
  day.times.Spotify = '07:00'
  return { dir, db, day, video }
}
it('handles a New Year week and rejects impossible calendar dates', () => {
  expect(week(date)).toEqual([
    '2026-12-28',
    '2026-12-29',
    '2026-12-30',
    '2026-12-31',
    '2027-01-01',
    '2027-01-02',
    '2027-01-03',
  ])
  expect(daySchema.safeParse({ date: '2026-02-29' }).success).toBe(false)
})
it('persists manual data without changing an existing sheet row or files', () => {
  const { day, db } = fixture()
  upsertDay(db, series.id, date, { row: { keep: true }, files: { old: 1 } })
  saveDay(db, series.id, day)
  expect(getDay(db, series.id, date)).toMatchObject({ row: '{"keep":true}', files: '{"old":1}' })
  expect(loadDays(db, series.id)[date]).toEqual(day)
})
it('blocks only affected destinations and requires real link inputs', () => {
  const { day } = fixture()
  const blocked = (patch: Partial<Day>) =>
    outputs({ ...day, ...patch }, settings)
      .filter((o) => o.missing.length)
      .map((o) => o.name)
  expect(blocked({})).toEqual([])
  expect(blocked({ thumbnail: undefined })).toEqual(['Email & SMS'])
  expect(blocked({ youtube: 'https://youtube.com.example.org/watch?v=12' })).toEqual([
    'Email & SMS',
  ])
  expect(blocked({ prayer: ' ' })).toEqual(['Daily Experience'])
  expect(blocked({ wistia: '' })).toEqual(['Daily Experience'])
  expect(blocked({ video: undefined })).toEqual([
    'YouTube Shorts',
    'Spotify',
    'Wistia',
    'Vista Social',
  ])
  expect(blocked({ times: { ...day.times, Spotify: undefined } })).toEqual(['Spotify'])
})
it('invalidates only confirmations whose handoff content changes', () => {
  const { day } = fixture()
  for (const output of outputs(day, settings)) day.completed[output.name] = output.signature
  day.caption = 'New caption'
  expect(
    outputs(day, settings)
      .filter((o) => !o.done)
      .map((o) => o.name),
  ).toEqual(['Vista Social'])
})
it('rejects changed media and removes the partial export', async () => {
  const { day, db, dir, video } = fixture()
  saveDay(db, series.id, day)
  const before = readdirSync(dir)
  writeFileSync(video, 'changed')
  expect(loadDays(db, series.id)[date]?.video?.offline).toBe(true)
  await expect(packet(db, dir, [{ day, selected: outputs(day, settings) }])).rejects.toThrow(
    /changed/,
  )
  expect(readdirSync(dir)).toEqual(before)
})
it('exports only selected files and rendered text, without local paths', async () => {
  const { day, db, dir } = fixture()
  const selection = outputs(day, settings).slice(0, 3)
  const target = await packet(db, dir, [{ day, selected: selection }])
  expect(readdirSync(target).sort()).toEqual([
    'Checklist.txt',
    'Spotify.txt',
    'Wistia.txt',
    'YouTube Shorts.txt',
    'video.mp4',
  ])
  for (const o of selection) {
    const text = readFileSync(join(target, `${o.name}.txt`), 'utf8')
    expect(text).toContain(o.body)
    expect(text).toContain(o.heading)
    expect(text).not.toContain(dir)
  }
  expect(selection[2]?.heading).toBe('app 261231')
  await expect(
    packet(db, dir, [{ day, selected: outputs(blank(date, settings), settings) }]),
  ).rejects.toThrow(/ready/)
})

it('orders a complete week across a year boundary and includes every destination once per day', async () => {
  const { db, dir, day } = fixture()
  const dates = week(day.date)
  const deliveries = dates.map((date) => {
    const entry = { ...day, date, title: `Entry ${date}` }
    return { day: entry, selected: outputs(entry, settings) }
  })
  const folder = await packet(db, dir, deliveries.reverse())
  const overview = readFileSync(join(folder, 'Checklist.txt'), 'utf8')
  expect(overview.match(/\[ \]/g)).toHaveLength(42)
  expect(overview.indexOf('2026-12-31')).toBeLessThan(overview.indexOf('2027-01-01'))
  for (const date of dates) {
    expect(readdirSync(join(folder, date))).toHaveLength(10)
    expect(readFileSync(join(folder, date, 'Spotify.txt'), 'utf8')).toContain(`Entry ${date}`)
  }
})
it('removes the whole handoff if a later date loses its source file', async () => {
  const { db, dir, day } = fixture()
  const later = { ...day, date: '2027-01-05' }
  const path = join(dir, 'second.mp4')
  writeFileSync(path, 'temporary')
  later.video = attach(db, path, 'video')
  rmSync(path)
  const before = readdirSync(dir)
  await expect(
    packet(
      db,
      dir,
      [day, later].map((day) => ({ day, selected: outputs(day, settings) })),
    ),
  ).rejects.toThrow(/unavailable/)
  expect(readdirSync(dir)).toEqual(before)
})
