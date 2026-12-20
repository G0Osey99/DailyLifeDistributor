import { closeSync, openSync, readSync, statSync } from 'node:fs'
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

/** Width and height from a JPEG, PNG or WebP header; anything else isn't a usable image. */
export function inspectImage(path: string) {
  const fd = openSync(path, 'r')
  const b = Buffer.alloc(512 * 1024)
  let n = 0
  try {
    n = readSync(fd, b, 0, b.length, 0)
  } finally {
    closeSync(fd)
  }
  const ascii = (start: number, end: number) => b.toString('ascii', start, end)
  let size: { width: number; height: number } | undefined
  if (n >= 24 && b.readUInt32BE(0) === 0x89504e47 && ascii(12, 16) === 'IHDR')
    size = { width: b.readUInt32BE(16), height: b.readUInt32BE(20) }
  else if (n >= 30 && ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') {
    const kind = ascii(12, 16)
    if (kind === 'VP8X') size = { width: 1 + b.readUIntLE(24, 3), height: 1 + b.readUIntLE(27, 3) }
    else if (kind === 'VP8L') {
      const bits = b.readUInt32LE(21)
      size = { width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1 }
    } else if (kind === 'VP8 ')
      size = { width: b.readUInt16LE(26) & 0x3fff, height: b.readUInt16LE(28) & 0x3fff }
  } else if (b[0] === 0xff && b[1] === 0xd8) {
    // Walk the segments to the start-of-frame marker, which holds the dimensions.
    let i = 2
    while (i + 9 < n) {
      if (b[i] !== 0xff) {
        i++
        continue
      }
      const m = b[i + 1] ?? 0
      if (m === 0xff || m === 0x01 || (m >= 0xd0 && m <= 0xd8)) {
        i += m === 0xff ? 1 : 2
        continue
      }
      if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) {
        size = { height: b.readUInt16BE(i + 5), width: b.readUInt16BE(i + 7) }
        break
      }
      i += 2 + b.readUInt16BE(i + 2)
    }
  }
  if (!size?.width || !size.height)
    throw Error('Cannot read the image. Use a JPEG, PNG or WebP file.')
  return { ...size, seconds: 0 }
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
  const metadata = slot === 'video' ? await inspectVideo(path) : inspectImage(path)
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
      : { ...day[slot], id: 'sample', width: 1600, height: 900, seconds: 0 }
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
