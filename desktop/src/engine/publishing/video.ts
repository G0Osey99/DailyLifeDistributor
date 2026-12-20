import { statSync } from 'node:fs'
import { Temporal } from '@js-temporal/polyfill'
import { FilePathSource, Input, MP4, QTFF, WEBM } from 'mediabunny'
import { blank, type Day, preset } from '../../editor/day.js'
import { resolveFile } from '../../editor/store.js'
import type { Series } from '../config.js'
import type { Db } from '../db/index.js'
import type { Plan } from './types.js'

type Builder = (series: Series, day: Day, file: Plan['file'], sample?: boolean) => Plan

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

export async function prepareVideo(db: Db, series: Series, day: Day, build: Builder) {
  const asset = day.video
  if (!asset) throw Error('Attach a vertical video first.')
  const path = resolveFile(db, asset.id, 'video')
  const metadata = await inspectVideo(path)
  resolveFile(db, asset.id, 'video')
  return build(series, day, {
    ...metadata,
    id: asset.id,
    name: asset.name,
    size: statSync(path).size,
  })
}
export function samplePlan(series: Series, now: Date, build: Builder) {
  const date = Temporal.Instant.fromEpochMilliseconds(now.getTime())
    .toZonedDateTimeISO(series.timezone)
    .add({ days: 1 })
    .toPlainDate()
    .toString()
  const day = blank(date, preset(series))
  day.title = 'A moment to pause'
  day.description = 'Take a quiet minute before you start the day.'
  day.tags = 'reflection, daily practice'
  day.times['YouTube Shorts'] = '14:00'
  day.times['Vista Social'] ??= '07:00'
  day.video = { id: 'sample', size: 24 * 1024 ** 2, name: 'sample.mp4', offline: false }
  return build(series, day, { ...day.video, width: 1080, height: 1920, seconds: 42 }, true)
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
