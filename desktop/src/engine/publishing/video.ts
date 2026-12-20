import { statSync } from 'node:fs'
import { Temporal } from '@js-temporal/polyfill'
import { FilePathSource, Input, MP4, QTFF, WEBM } from 'mediabunny'
import { blank, type Day, preset, type Slot } from '../../editor/day.js'
import { resolveFile } from '../../editor/store.js'
import type { Series } from '../config.js'
import type { Db } from '../db/index.js'
import type { Plan } from './types.js'

export type Builder = (
  series: Series,
  day: Day,
  file: Plan['file'],
  sample?: boolean,
  upstream?: boolean,
) => Plan

export async function inspectVideo(path: string) {
  const input = new Input({ source: new FilePathSource(path), formats: [MP4, QTFF, WEBM] })
  try {
    const track = await input.getPrimaryVideoTrack()
    if (!track) throw Error('Missing video track')
    return {
      width: await track.getDisplayWidth(),
      height: await track.getDisplayHeight(),
      seconds: await input.computeDuration(),
    }
  } catch {
    throw Error('Cannot read the video. Use a valid MP4, MOV, M4V or WebM file.')
  } finally {
    input.dispose()
  }
}

const attachName = {
  video: 'a vertical video',
  thumbnail: 'the email thumbnail',
  photo: 'the verse photo',
}
export async function prepareFile(
  db: Db,
  series: Series,
  day: Day,
  build: Builder,
  slot: Slot = 'video',
  upstream = false,
) {
  const asset = day[slot]
  if (!asset) throw Error(`Attach ${attachName[slot]} first.`)
  const path = resolveFile(db, asset.id, slot)
  const metadata = slot === 'video' ? await inspectVideo(path) : { width: 0, height: 0, seconds: 0 }
  resolveFile(db, asset.id, slot)
  return build(
    series,
    day,
    { ...metadata, id: asset.id, name: asset.name, size: statSync(path).size },
    false,
    upstream,
  )
}
export function sampleDate(series: Series, now: Date) {
  return Temporal.Instant.fromEpochMilliseconds(now.getTime())
    .toZonedDateTimeISO(series.timezone)
    .add({ days: 1 })
    .toPlainDate()
    .toString()
}
export function samplePlan(
  series: Series,
  now: Date,
  build: Builder,
  slot: Slot = 'video',
  upstream = false,
) {
  const date = sampleDate(series, now)
  const day = blank(date, preset(series))
  day.title = 'A moment to pause'
  day.description = 'Take a quiet minute before you start the day.'
  day.tags = 'reflection, daily practice'
  day.times['YouTube Shorts'] = '14:00'
  day.times['Vista Social'] ??= '07:00'
  day.prayer = 'Lord, help me notice you in the ordinary moments today.'
  day.passage = 'Psalm 46:10'
  day.scripture = 'Be still, and know that I am God.'
  day.credit = 'Practice photo'
  day.video = { id: 'sample', size: 24 * 1024 ** 2, name: 'sample.mp4', offline: false }
  day.thumbnail = { id: 'sample', size: 380 * 1024, name: 'sample-thumbnail.jpg', offline: false }
  day.photo = { id: 'sample', size: 2 * 1024 ** 2, name: 'sample-photo.jpg', offline: false }
  const file =
    slot === 'video'
      ? { ...day.video, width: 1080, height: 1920, seconds: 42 }
      : { ...day[slot], id: 'sample', width: 0, height: 0, seconds: 0 }
  return build(series, day, file as Plan['file'], true, upstream)
}

export function checkAspect(series: Series, file: Plan['file']) {
  const { aspect } = series.limits
  if (
    !file.width ||
    !file.height ||
    Math.abs(file.width / file.height - aspect.width / aspect.height) > aspect.tolerance
  )
    throw Error(`Use a ${aspect.width}:${aspect.height} vertical video for this series.`)
}
