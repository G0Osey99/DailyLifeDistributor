import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, expect, it, vi } from 'vitest'
import example from '../examples/daily-life.series.json' with { type: 'json' }
import { blank, type Day, outputs, preset } from '../src/editor/day.js'
import { attach, loadDays, saveDay } from '../src/editor/store.js'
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
function start(path: string, s = series) {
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
  saveSeries(db, s)
  return { db, ...publishing(db, s), close }
}
function day(dir: string, db: ReturnType<typeof open>, patch: Partial<Day> = {}) {
  const video = join(dir, 'clip.mp4'),
    img = join(dir, 'photo.jpg')
  writeFileSync(video, 'synthetic video')
  writeFileSync(img, png(1600, 900))
  const entry: Day = {
    ...blank(date, preset(series)),
    title: 'A quieter morning',
    approved: { title: 'A quieter morning', at: '2027-01-05T07:00:00Z', source: 'typed' },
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
/** Just the PNG header: enough for the image check to read its size. */
function png(width: number, height: number) {
  const b = Buffer.alloc(33)
  b.writeUInt32BE(0x89504e47, 0)
  b.writeUInt32BE(0x0d0a1a0a, 4)
  b.writeUInt32BE(13, 8)
  b.write('IHDR', 12, 'ascii')
  b.writeUInt32BE(width, 16)
  b.writeUInt32BE(height, 20)
  return b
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
    expect(r.result).not.toBe('')
    expect(r.seconds).toBeGreaterThan(0)
    expect(r.attempts).toBe(1)
    expect(r.retries).toBe(0)
  }
  // Result is what each destination made; the email links the Short it waited for.
  expect(by['rock-email']?.result).toMatch(/^sim-rock-email-/)
  expect(by['rock-daily']?.result).toMatch(/^sim-rock-parent-/)
  expect(queue.board().jobs.find((j) => j.destination === 'rock-email')?.link).toBe(
    `https://www.youtube.com/watch?v=${by.youtube?.result}`,
  )
  expect(by['rock-email']?.waits).toEqual([`YouTube · ${by.youtube?.result}`])
  expect(by['rock-daily']?.waits).toEqual([`Wistia · ${by.wistia?.result}`, 'Rock sync · 2 checks'])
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

// Audit pass: the ways a rerun could post twice, post stale content or wait without saying why.
function edit(db: ReturnType<typeof open>, patch: Partial<Day>) {
  const current = loadDays(db, series.id)[date]
  if (!current) throw Error('no day')
  saveDay(db, series.id, { ...current, ...patch })
}
function until(queue: ReturnType<typeof publishing>['queue'], done: () => boolean) {
  for (let i = 0; i < 200 && !done(); i++) queue.tick()
}
const jobOf = (board: Board, d: string) => real(board).find((j) => j.destination === d)

it('refuses to cancel a run that already reached its destination, so a rerun never reposts', async () => {
  const dir = folder()
  const { db, queue, command } = start(':memory:')
  for (const d of destinations) queue.connect(d, true)
  day(dir, db)
  await command({ type: 'ship', date })
  finish(queue)
  for (const d of destinations) {
    const job = jobOf(queue.board(), d)
    await expect(command({ type: 'cancel', id: job?.id })).rejects.toThrow(/already reached/)
  }
  const again = await command({ type: 'ship', date })
  expect(origins(again)).toEqual(destinations.map((d) => [d, 'found']))
  expect(real(again)).toHaveLength(5)
})

it('replaces a failed run when the entry changed, and never retries the stale plan', async () => {
  const dir = folder()
  const { db, queue, command } = start(':memory:')
  queue.connect('youtube', true)
  day(dir, db)
  await command({ type: 'enqueue', destination: 'youtube', dates: [date], scenario: 'unavailable' })
  until(queue, () => jobOf(queue.board(), 'youtube')?.state === 'failed')
  const old = jobOf(queue.board(), 'youtube')
  expect(old?.state).toBe('failed')
  edit(db, {
    title: 'A louder morning',
    approved: { title: 'A louder morning', at: '2027-01-05T08:00:00Z', source: 'typed' },
  })
  await expect(command({ type: 'retry', id: old?.id })).rejects.toThrow(/entry changed/)
  const shipped = await command({ type: 'ship', date })
  expect(shipped.shipped?.results[0]).toEqual({
    destination: 'youtube',
    origin: 'created',
    reason: 'Replaced the failed run: the entry changed.',
  })
  finish(queue)
  const runs = real(queue.board()).filter((j) => j.destination === 'youtube')
  expect(runs.map((j) => [j.title.startsWith('A louder'), j.state])).toEqual([
    [true, 'scheduled'],
    [false, 'cancelled'],
  ])
})

it('keeps a partly posted Vista run when the entry changed, rather than posting mixed text', async () => {
  const dir = folder()
  const { db, queue, command } = start(':memory:')
  queue.connect('vista', true)
  day(dir, db)
  await command({ type: 'enqueue', destination: 'vista', dates: [date], scenario: 'profile' })
  finish(queue)
  const failed = jobOf(queue.board(), 'vista')
  expect(failed?.profiles?.map((p) => p.state)).toEqual(['scheduled', 'failed'])
  edit(db, { caption: 'A different caption' })
  await expect(command({ type: 'cancel', id: failed?.id })).rejects.toThrow(/reached Vista Social/)
  await expect(command({ type: 'retry', id: failed?.id })).rejects.toThrow(/Change it back/)
  const shipped = await command({ type: 'ship', date })
  expect(shipped.shipped?.results.find((r) => r.destination === 'vista')).toMatchObject({
    origin: 'skipped',
    reason: expect.stringMatching(/reached Vista Social/),
  })
  expect(real(queue.board())).toHaveLength(1)
})

it('skips what staff already published and a title nobody approved', async () => {
  const dir = folder()
  const { db, queue, command } = start(':memory:')
  for (const d of destinations) queue.connect(d, true)
  day(dir, db, { approved: undefined })
  const current = loadDays(db, series.id)[date] as Day
  const vista = outputs(current, preset(series))[3]
  edit(db, { completed: { [vista?.name ?? '']: vista?.signature ?? '' } })
  const shipped = await command({ type: 'ship', date })
  expect(shipped.shipped?.results.filter((r) => r.origin === 'skipped')).toEqual([
    { destination: 'youtube', origin: 'skipped', reason: 'Approve the title in Planner first.' },
    { destination: 'vista', origin: 'skipped', reason: 'Published by staff.' },
    {
      destination: 'rock-email',
      origin: 'skipped',
      reason: 'Missing YouTube link. Add it in Planner, or run this date’s YouTube first.',
    },
  ])
})

it('says when the upstream run failed, and stops waiting at the series cap', async () => {
  const dir = folder()
  const capped = { ...series, waits: { ...series.waits, 'youtube.url': { pollS: 1, capS: 30 } } }
  const { db, queue, command } = start(':memory:', capped)
  for (const d of ['youtube', 'rock-email'] as const) queue.connect(d, true)
  day(dir, db)
  await command({ type: 'enqueue', destination: 'youtube', dates: [date], scenario: 'unavailable' })
  await command({ type: 'enqueue', destination: 'rock-email', dates: [date], scenario: 'normal' })
  until(queue, () => jobOf(queue.board(), 'youtube')?.state === 'failed')
  queue.tick()
  expect(jobOf(queue.board(), 'rock-email')?.phase).toBe(
    'Waiting for YouTube · its run failed, retry it',
  )
  // The app's ticker keeps checking; each clock read here moves a second.
  until(queue, () => jobOf(queue.board(), 'rock-email')?.state === 'failed')
  expect(jobOf(queue.board(), 'rock-email')).toMatchObject({
    state: 'failed',
    message: expect.stringMatching(/^Waited 1 min for YouTube/),
  })
  // A retry waits afresh instead of failing at once on the old timer.
  const email = jobOf(queue.board(), 'rock-email')
  await command({ type: 'retry', id: email?.id })
  queue.tick()
  expect(jobOf(queue.board(), 'rock-email')).toMatchObject({
    state: 'queued',
    phase: 'Waiting for YouTube · its run failed, retry it',
  })
})

it('counts automatic retries, checks images and typed names, and ships once when asked twice', async () => {
  const dir = folder()
  const { db, queue, command } = start(':memory:')
  for (const d of destinations) queue.connect(d, true)
  day(dir, db, { wistia: 'app 270107' })
  const bad = join(dir, 'broken.jpg')
  writeFileSync(bad, 'not really a photo')
  edit(db, { thumbnail: attach(db, bad, 'thumbnail') })
  const [a, b] = await Promise.all([
    command({ type: 'ship', date }),
    command({ type: 'ship', date }),
  ])
  expect(a.shipped?.results.find((r) => r.destination === 'rock-daily')?.reason).toMatch(
    /isn’t this date’s Wistia video. Expected “app 270106”/,
  )
  expect(a.shipped?.results.find((r) => r.destination === 'rock-email')?.reason).toMatch(
    /Cannot read the image/,
  )
  expect(b.shipped?.results.filter((r) => r.origin !== 'skipped').map((r) => r.origin)).toEqual([
    'found',
    'found',
    'found',
  ])
  expect(real(queue.board())).toHaveLength(3)
  queue.control(jobOf(queue.board(), 'youtube')?.id ?? '', 'cancel')
  await command({ type: 'enqueue', destination: 'youtube', dates: [date], scenario: 'interrupted' })
  finish(queue)
  const row = summary(queue.board().jobs, date).find((r) => r.destination === 'youtube')
  expect(row).toMatchObject({ state: 'scheduled', retries: 1 })
})

it('reports a Vista post whose reported time does not match the request', async () => {
  const dir = folder()
  const { db, queue, command } = start(':memory:')
  queue.connect('vista', true)
  day(dir, db)
  await command({ type: 'ship', date })
  until(queue, () => jobOf(queue.board(), 'vista')?.phase === 'Verifying')
  const job = jobOf(queue.board(), 'vista')
  const profiles = job?.profiles?.map((p, i) => (i ? { ...p, at: '2027-01-07T12:00:00Z' } : p))
  const row = db.one<{ checkpoint: string }>(
    'SELECT checkpoint FROM simulation_jobs WHERE id=?',
    job?.id ?? '',
  )
  db.run(
    'UPDATE simulation_jobs SET checkpoint=? WHERE id=?',
    JSON.stringify({ ...JSON.parse(row?.checkpoint ?? '{}'), profiles }),
    job?.id ?? '',
  )
  finish(queue)
  expect(jobOf(queue.board(), 'vista')).toMatchObject({
    state: 'failed',
    message: 'The practice post did not match the requested profiles or time.',
  })
})

it('rejects a series that lists a Vista network twice', () => {
  const twice = structuredClone(example) as typeof example
  twice.destinations.vista.profiles.push({ network: 'facebook' } as never)
  expect(() => parseSeries(twice)).toThrow(/list each network once/)
})
