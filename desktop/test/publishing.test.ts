import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, expect, it, vi } from 'vitest'
import example from '../examples/daily-life.series.json' with { type: 'json' }
import { blank, preset } from '../src/editor/day.js'
import { parseSeries } from '../src/engine/config.js'
import { open, saveSeries, setSetting } from '../src/engine/db/index.js'
import type { SimulationQueue } from '../src/engine/publishing/queue.js'
import { publishing } from '../src/engine/publishing/service.js'
import { samplePlan } from '../src/engine/publishing/video.js'
import { wistiaPlan } from '../src/engine/publishing/wistia.js'
import {
  acknowledged,
  nextRange,
  publishInstant,
  youtubePlan,
} from '../src/engine/publishing/youtube.js'

const series = parseSeries(example)
const now = new Date('2027-01-05T07:55:00Z')
const plan = samplePlan(series, now, youtubePlan)
const clean: Array<() => void> = []
afterEach(() => {
  vi.restoreAllMocks()
  for (const fn of clean.splice(0)) fn()
})
function fixture(path = ':memory:') {
  const db = open(path, { migrate: true, clock: () => now })
  clean.push(() => db.close())
  saveSeries(db, series)
  const { command, queue } = publishing(db, series)
  queue.connect('youtube', true)
  return { db, queue, command }
}
function finish(queue: SimulationQueue) {
  for (let i = 0; i < 100; i++) if (!queue.tick()) return
  throw Error('Queue did not settle')
}
function first(queue: SimulationQueue) {
  const job = queue.board().jobs[0]
  if (!job) throw Error('Expected a job')
  return job
}
it('does not accept live modes, credentials or arbitrary destinations', async () => {
  const { command, queue } = fixture()
  for (const extra of [{ mode: 'live' }, { token: 'no' }, { destination: 'other' }]) {
    await expect(command({ type: 'sample', scenario: 'normal', ...extra })).rejects.toThrow()
  }
  expect(queue.board().jobs).toHaveLength(0)
})
it('simulates a private upload, verifies the receipt and never invokes fetch', async () => {
  const fetch = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('external call'))
  const { queue, command, db } = fixture()
  await command({ type: 'sample', scenario: 'normal' })
  finish(queue)
  const job = first(queue)
  expect(job.state).toBe('scheduled')
  expect(job.request.body).toMatchObject({
    status: {
      privacyStatus: 'private',
      publishAt: '2027-01-06T19:00:00Z',
      selfDeclaredMadeForKids: false,
    },
    snippet: {
      title: plan.title,
      description: expect.stringContaining('#Shorts'),
      tags: ['reflection', 'daily practice'],
    },
  })
  expect(job.offset).toBe(job.file.size)
  expect(job.result).toMatch(/^sim-yt-/)
  expect(queue.board().connections.youtube?.used).toBe(1)
  expect(db.all('SELECT * FROM quota')).toEqual([])
  expect(db.all('SELECT * FROM tasks')).toEqual([])
  expect(fetch).not.toHaveBeenCalled()
})
it('resumes the same simulated upload after a crash and a dropped response', () => {
  const dir = mkdtempSync(join(tmpdir(), 'airfold-'))
  const path = join(dir, 'test.db')
  const { queue, db } = fixture(path)
  queue.enqueue([plan], 'interrupted')
  for (let i = 0; i < 5; i++) queue.tick()
  const saved = first(queue)
  expect(saved.offset).toBeGreaterThan(0)
  db.close()
  clean.pop()
  clean.push(() => rmSync(dir, { recursive: true, force: true }))
  const restarted = fixture(path).queue
  finish(restarted)
  const complete = first(restarted)
  expect(complete).toMatchObject({
    state: 'scheduled',
    id: saved.id,
    attempts: 1,
    retries: 1,
    session: saved.session,
  })
  expect(complete.log.join(' ')).toContain('308 · resume')
  expect(restarted.board().connections.youtube?.used).toBe(1)
})
it('pauses on expired authentication and requires reconnect before retry', async () => {
  const { queue, command } = fixture()
  await command({ type: 'sample', scenario: 'expired' })
  finish(queue)
  const failed = first(queue)
  expect(failed.state).toBe('failed')
  expect(queue.board().connections.youtube?.connected).toBe(false)
  await expect(command({ type: 'retry', id: failed.id })).rejects.toThrow(/Reconnect/)
  await command({ type: 'connection', enabled: true })
  await command({ type: 'retry', id: failed.id })
  finish(queue)
  expect(first(queue)).toMatchObject({ state: 'scheduled', attempts: 2, session: failed.session })
})
it('bounds automatic retries and permits recovery after a simulated outage', () => {
  const { queue } = fixture()
  queue.enqueue([plan], 'unavailable')
  finish(queue)
  expect(first(queue)).toMatchObject({ state: 'failed', retries: 3 })
  queue.control(first(queue).id, 'retry')
  finish(queue)
  expect(first(queue).state).toBe('scheduled')
  expect(queue.board().connections.youtube?.used).toBe(1)
})
it('rejects duplicate batches atomically, limits concurrency, and permits explicit replacement', () => {
  const { queue } = fixture()
  const dates = [4, 5, 6].map((n) => ({ ...plan, date: `2027-01-0${n}`, sample: false }))
  // Synthetic plans reuse the sample media, so test concurrency with a queue that has no disk dependency.
  const samples = dates.map((d) => ({ ...d, sample: true }))
  expect(() => queue.enqueue([...samples, ...samples], 'normal')).toThrow(/already/)
  expect(queue.board().jobs).toHaveLength(0)
  queue.enqueue(samples, 'normal')
  queue.tick()
  expect(queue.board().jobs.filter((j) => j.state === 'running')).toHaveLength(2)
  const id = first(queue).id
  queue.control(id, 'cancel')
  finish(queue)
  expect(first(queue).state).toBe('cancelled')
  const actual = dates[0]
  if (!actual) throw Error()
  queue.enqueue([actual], 'normal')
  expect(() => queue.enqueue([actual], 'normal')).toThrow(/already/)
  queue.control(first(queue).id, 'cancel')
  queue.enqueue([actual], 'normal')
  expect(first(queue).state).toBe('queued')
})
it('respects the simulated daily cap on Pacific time', () => {
  const { db, queue } = fixture()
  setSetting(db, 'simulation.youtube.inserts.2027-01-04', 100)
  queue.enqueue([plan], 'normal')
  finish(queue)
  expect(first(queue).message).toContain('America/Los_Angeles')
})
it('uses timestamp offsets for local schedules and rejects both DST edge cases', () => {
  const zone = 'America/New_York'
  expect(publishInstant('2027-07-02', '14:00', zone)).toBe('2027-07-02T18:00:00Z')
  expect(() => publishInstant('2027-03-14', '02:30', zone)).toThrow(/daylight/)
  expect(() => publishInstant('2027-11-07', '01:30', zone)).toThrow(/daylight/)
})
it('checks the series aspect, duration, title, description and tags', () => {
  const day = {
    ...blank(plan.date, preset(series)),
    title: 'Episode',
    description: 'Short',
    video: { ...plan.file, offline: false },
  }
  expect(() => youtubePlan(series, day, { ...plan.file, width: 1920 })).toThrow(/vertical/)
  expect(() => youtubePlan(series, day, { ...plan.file, seconds: 181 })).toThrow(/duration/)
  expect(() => youtubePlan(series, { ...day, title: 'a'.repeat(101) }, plan.file)).toThrow(/100/)
  expect(() => youtubePlan(series, { ...day, description: 'a'.repeat(5000) }, plan.file)).toThrow(
    /5,000/,
  )
  expect(() => youtubePlan(series, { ...day, tags: 'a'.repeat(501) }, plan.file)).toThrow(/500/)
})
it('aligns non-final chunks to 256 KiB and advances after the last acknowledged byte', () => {
  const size = 6000001
  expect((nextRange(0, size).end + 1) % (256 * 1024)).toBe(0)
  expect(nextRange(6000000, size).header).toBe('bytes 6000000-6000000/6000001')
  expect(acknowledged('bytes=0-1023')).toBe(1024)
  expect(acknowledged(undefined)).toBe(0)
})

const folderSample = { type: 'sample', destination: 'wistia', scenario: 'normal' }
it('keeps folder uploads offline, unscheduled and outside the Shorts budget', async () => {
  const fetch = vi.spyOn(globalThis, 'fetch').mockRejectedValue(Error('external call'))
  const { queue, command } = fixture()
  await expect(command(folderSample)).rejects.toThrow(/Connect/)
  await command({ type: 'connection', destination: 'wistia', enabled: true })
  await command(folderSample)
  await expect(command(folderSample)).rejects.toThrow(/already/)
  finish(queue)
  const done = first(queue)
  expect(done).toMatchObject({
    state: 'processed',
    title: 'app 270106',
    schedule: '2027-01-06 · Daily Life App',
    request: { body: { file: 'sample.mp4', name: 'app 270106', project_id: 'sim-wistia-folder' } },
  })
  expect(done.result).toMatch(/^sim-wistia-/)
  expect(done.publishAt).toBeUndefined()
  expect(done.log.join(' ')).toMatch(/queued.*processing.*ready/)
  expect(queue.board().connections.youtube?.used).toBe(0)
  await command({ ...folderSample, scenario: 'interrupted' })
  finish(queue)
  expect(first(queue).log.join(' ')).toContain('restarting from byte 0')
  expect(first(queue).state).toBe('processed')
  expect(fetch).not.toHaveBeenCalled()
})
it('retries polling an accepted Wistia item without a duplicate upload', async () => {
  const { queue, command, db } = fixture()
  queue.connect('wistia', true)
  await command({ ...folderSample, scenario: 'unavailable' })
  finish(queue)
  const failed = first(queue)
  expect(failed).toMatchObject({ state: 'failed', retries: 3 })
  const resumed = publishing(db, series).queue
  resumed.control(failed.id, 'retry')
  finish(resumed)
  const done = first(resumed)
  expect(done.state).toBe('processed')
  expect(done.result).toBe(failed.media?.hashed_id)
  expect(done.log.filter((line) => line.startsWith('POST'))).toHaveLength(1)
})
it('isolates Wistia authentication failures from concurrent YouTube work', async () => {
  const { queue, command } = fixture()
  queue.connect('wistia', true)
  await command({ ...folderSample, scenario: 'expired' })
  queue.enqueue([plan], 'normal')
  finish(queue)
  expect(queue.connected('wistia')).toBe(false)
  expect(queue.connected('youtube')).toBe(true)
  const [yt, wi] = queue.board().jobs
  expect(yt?.state).toBe('scheduled')
  expect(wi?.state).toBe('failed')
  queue.connect('wistia', true)
  queue.control(wi?.id ?? '', 'retry')
  finish(queue)
  expect(queue.board().jobs[1]?.state).toBe('processed')
})
it('uses the planner name template without requiring a Shorts title, time or short duration', () => {
  const custom = structuredClone(series)
  custom.destinations.wistia.mediaName = 'Message YYMMDD'
  custom.destinations.wistia.projectId = 'realproject'
  const day = blank('2027-02-04', preset(custom))
  const file = { ...plan.file, seconds: 600 }
  expect(() => wistiaPlan(custom, day, file)).toThrow(/Vertical video/)
  day.video = { ...file, offline: false }
  const item = wistiaPlan(custom, day, file)
  expect(item.title).toBe('Message 270204')
  expect(JSON.stringify(item)).not.toContain('realproject')
  expect(() => wistiaPlan(custom, day, { ...file, width: 1920 })).toThrow(/vertical/)
})
