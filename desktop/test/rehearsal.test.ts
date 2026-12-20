import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, expect, it, vi } from 'vitest'
import example from '../examples/daily-life.series.json' with { type: 'json' }
import { blank, type Day, preset } from '../src/editor/day.js'
import { attach, saveDay } from '../src/editor/store.js'
import { parseSeries } from '../src/engine/config.js'
import { open, saveSeries } from '../src/engine/db/index.js'
import { publishing } from '../src/engine/publishing/service.js'
import { summary } from '../src/engine/publishing/summary.js'
import { type Board, destinations } from '../src/engine/publishing/types.js'

// Gate 1 rehearsal (build guide step 1.10) against the practice connections: one day shipped to
// every destination, shipped again, interrupted and resumed. Nothing may post twice.

vi.mock('mediabunny', () => ({
  FilePathSource: class {},
  MP4: {},
  QTFF: {},
  WEBM: {},
  Input: class {
    getPrimaryVideoTrack = async () => ({
      getDisplayWidth: async () => 1080,
      getDisplayHeight: async () => 1920,
    })
    computeDuration = async () => 42
    dispose() {}
  },
}))

const series = parseSeries(example)
const date = '2027-01-06'
const clean: Array<() => void> = []
afterEach(() => {
  vi.restoreAllMocks()
  for (const fn of clean.splice(0).reverse()) fn()
})
function folder() {
  const dir = mkdtempSync(join(tmpdir(), 'rehearsal-'))
  clean.push(() => rmSync(dir, { recursive: true, force: true }))
  return dir
}
function start(path: string) {
  // Each clock read moves a second, so time taken is measurable.
  let t = Date.parse('2027-01-05T07:55:00Z')
  const db = open(path, {
    migrate: true,
    clock: () => {
      t += 1000
      return new Date(t)
    },
  })
  const close = () => db.close()
  clean.push(close)
  saveSeries(db, series)
  return { db, ...publishing(db, series), close }
}
function day(dir: string, db: ReturnType<typeof open>, patch: Partial<Day> = {}) {
  const video = join(dir, 'clip.mp4'),
    img = join(dir, 'photo.jpg')
  writeFileSync(video, 'synthetic video')
  writeFileSync(img, 'synthetic photo')
  const entry: Day = {
    ...blank(date, preset(series)),
    title: 'A quieter morning',
    description: 'Where do you find stillness?',
    prayer: 'Help us to listen.',
    passage: 'Psalm 46:10',
    scripture: 'Be still, and know that I am God.',
    credit: 'Studio',
    video: attach(db, video, 'video'),
    thumbnail: attach(db, img, 'thumbnail'),
    photo: attach(db, img, 'photo'),
    ...patch,
  }
  saveDay(db, series.id, entry)
}
function finish(queue: ReturnType<typeof publishing>['queue']) {
  for (let i = 0; i < 200; i++) if (!queue.tick()) return
  throw Error('Queue did not settle')
}
const origins = (board: Board) => board.shipped?.results.map((r) => [r.destination, r.origin])
const real = (board: Board) => board.jobs.filter((j) => !j.sample)

it('ships a day everywhere, waits where it must, and finds everything when shipped again', async () => {
  const fetch = vi.spyOn(globalThis, 'fetch').mockRejectedValue(Error('external call'))
  const dir = folder()
  const { db, queue, command } = start(':memory:')
  for (const d of destinations) queue.connect(d, true)
  day(dir, db)
  const shipped = await command({ type: 'ship', date })
  expect(origins(shipped)).toEqual(destinations.map((d) => [d, 'created']))
  // The reply's board already holds the runs it queued.
  expect(
    real(shipped)
      .map((j) => j.destination)
      .toSorted(),
  ).toEqual([...destinations].toSorted())
  // Regression: while two uploads hold both slots, the Rock runs already show what they wait for.
  queue.tick()
  const early = queue.board().jobs
  expect(early.filter((j) => j.state === 'running')).toHaveLength(2)
  expect(early.find((j) => j.destination === 'rock-email')?.phase).toBe('Waiting for YouTube')
  expect(early.find((j) => j.destination === 'rock-daily')?.phase).toBe('Waiting for Wistia')
  finish(queue)

  const rows = summary(queue.board().jobs, date, shipped.shipped?.results)
  const by = Object.fromEntries(rows.map((r) => [r.destination, r]))
  expect(rows.map((r) => [r.destination, r.state])).toEqual([
    ['youtube', 'scheduled'],
    ['wistia', 'processed'],
    ['vista', 'scheduled'],
    ['rock-daily', 'scheduled'],
    ['rock-email', 'processed'],
  ])
  for (const r of rows) {
    expect(r.origin).toBe('created')
    expect(r.link).not.toBe('')
    expect(r.seconds).toBeGreaterThan(0)
    expect(r.attempts).toBe(1)
    expect(r.retries).toBe(0)
  }
  expect(by['rock-email']?.link).toBe(`https://www.youtube.com/watch?v=${by.youtube?.link}`)
  expect(by['rock-email']?.waits).toEqual([`YouTube · ${by.youtube?.link}`])
  expect(by['rock-daily']?.waits).toEqual([`Wistia · ${by.wistia?.link}`, 'Rock sync · 2 checks'])
  expect(by.vista?.waits).toEqual([])

  const again = await command({ type: 'ship', date })
  expect(origins(again)).toEqual(destinations.map((d) => [d, 'found']))
  finish(queue)
  expect(real(queue.board())).toHaveLength(5)
  expect(queue.board().connections.youtube?.used).toBe(1)
  expect(fetch).not.toHaveBeenCalled()
})

it('resumes after the app quits mid-upload without posting anything twice', async () => {
  const dir = folder()
  const path = join(dir, 'state.db')
  const first = start(path)
  for (const d of destinations) first.queue.connect(d, true)
  day(dir, first.db)
  await first.command({ type: 'ship', date })
  for (let i = 0; i < 4; i++) first.queue.tick()
  const before = real(first.queue.board())
  const video = before.find((j) => j.destination === 'youtube')
  expect(video?.state).toBe('running')
  expect(video?.offset).toBeGreaterThan(0)
  first.close()
  clean.splice(clean.indexOf(first.close), 1)

  const second = start(path)
  const resumed = await second.command({ type: 'ship', date })
  expect(origins(resumed)).toEqual(destinations.map((d) => [d, 'found']))
  finish(second.queue)
  const after = real(second.queue.board())
  expect(after).toHaveLength(5)
  expect(after.map((j) => j.id).toSorted()).toEqual(before.map((j) => j.id).toSorted())
  const youtube = after.find((j) => j.destination === 'youtube')
  expect(youtube).toMatchObject({ state: 'scheduled', attempts: 1, session: video?.session })
  expect(second.queue.board().connections.youtube?.used).toBe(1)
  const daily = after.find((j) => j.destination === 'rock-daily')
  expect(daily?.items?.map((i) => i.name)).toEqual(['Reflection', 'Vista', 'Spotlight', 'Parent'])
})

it('ships again after a cancelled upstream run and retries what failed', async () => {
  const dir = folder()
  const { db, queue, command } = start(':memory:')
  for (const d of destinations) queue.connect(d, true)
  day(dir, db)
  await command({ type: 'ship', date })
  const youtube = real(queue.board()).find((j) => j.destination === 'youtube')
  queue.control(youtube?.id ?? '', 'cancel')
  finish(queue)
  const failed = real(queue.board()).find((j) => j.destination === 'rock-email')
  expect(failed?.state).toBe('failed')
  expect(failed?.message).toMatch(/YouTube run for 2027-01-06 was cancelled/)

  const again = await command({ type: 'ship', date })
  expect(origins(again)).toEqual([
    ['youtube', 'created'],
    ['wistia', 'found'],
    ['vista', 'found'],
    ['rock-daily', 'found'],
    ['rock-email', 'retried'],
  ])
  expect(real(again).find((j) => j.destination === 'rock-email')?.state).toBe('queued')
  finish(queue)
  const jobs = real(queue.board())
  const fresh = jobs.find((j) => j.destination === 'youtube' && j.state === 'scheduled')
  const email = jobs.find((j) => j.destination === 'rock-email')
  expect(jobs.filter((j) => j.destination === 'rock-email')).toHaveLength(1)
  // It failed while waiting, before its first attempt, so the retry is attempt 1.
  expect(email).toMatchObject({ state: 'processed', upstream: { id: fresh?.result }, attempts: 1 })
})

it('skips what is not ready and ships the rest', async () => {
  const dir = folder()
  const { db, queue, command } = start(':memory:')
  for (const d of destinations) queue.connect(d, d !== 'vista')
  day(dir, db, { photo: undefined })
  const shipped = await command({ type: 'ship', date })
  expect(shipped.shipped?.results).toEqual([
    { destination: 'youtube', origin: 'created' },
    { destination: 'wistia', origin: 'created' },
    { destination: 'vista', origin: 'skipped', reason: 'Connect the practice channel first.' },
    { destination: 'rock-daily', origin: 'skipped', reason: 'Attach the verse photo first.' },
    { destination: 'rock-email', origin: 'created' },
  ])
  finish(queue)
  const rows = summary(queue.board().jobs, date, shipped.shipped?.results)
  expect(rows.find((r) => r.destination === 'vista')).toMatchObject({
    state: 'not run',
    reason: 'Connect the practice channel first.',
  })
  expect(real(queue.board())).toHaveLength(3)
})
