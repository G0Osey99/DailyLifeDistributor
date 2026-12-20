import { z } from 'zod'
export const destinations = ['youtube', 'wistia', 'vista', 'rock-daily', 'rock-email'] as const
export type Destination = (typeof destinations)[number]
export const outputIndex = {
  youtube: 0,
  wistia: 2,
  vista: 3,
  'rock-daily': 4,
  'rock-email': 5,
} as const
export const labels: Record<Destination, string> = {
  youtube: 'YouTube',
  wistia: 'Wistia',
  vista: 'Vista Social',
  'rock-daily': 'Daily Experience',
  'rock-email': 'Rock Email',
}
// Only two dependencies control the queue (roadmap): YouTube supplies Email's link and Wistia
// supplies Spotlight's media. A value typed in Planner removes the dependency.
export const dependencies: Partial<
  Record<Destination, { on: Destination; field: string; label: string }>
> = {
  'rock-email': { on: 'youtube', field: 'YouTube link', label: 'YouTube' },
  'rock-daily': { on: 'wistia', field: 'Wistia video name', label: 'Wistia' },
}
const destination = z.enum(destinations).default('youtube')
export const scenarios = [
  'normal',
  'interrupted',
  'unavailable',
  'expired',
  'profile',
  'delayed',
] as const
// A failed social profile only exists where one post targets several profiles.
export const scenariosFor = (d: Destination) =>
  scenarios.filter(
    (s) => (s !== 'profile' || d === 'vista') && (s !== 'delayed' || d === 'rock-daily'),
  )
export type Scenario = (typeof scenarios)[number]
export const commandSchema = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('connection'), destination, enabled: z.boolean() }),
  z.strictObject({
    type: z.literal('enqueue'),
    destination,
    dates: z.array(z.iso.date()).min(1).max(7),
    scenario: z.enum(scenarios),
  }),
  z.strictObject({ type: z.literal('sample'), destination, scenario: z.enum(scenarios) }),
  z.strictObject({ type: z.literal('ship'), date: z.iso.date() }),
  z.strictObject({ type: z.literal('cancel'), id: z.uuid() }),
  z.strictObject({ type: z.literal('retry'), id: z.uuid() }),
])
export type Command = z.infer<typeof commandSchema>
export type Plan = {
  destination: Destination
  date: string
  sample: boolean
  title: string
  schedule: string
  publishAt?: string
  needs?: Destination
  /** How long to wait for the upstream result or a remote sync (series waits). */
  wait?: { pollS: number; capS: number }
  file: {
    id: string
    name: string
    size: number
    width: number
    height: number
    seconds: number
    slot?: 'video' | 'thumbnail' | 'photo'
  }
  request: {
    method: string
    path: string
    headers: Record<string, string>
    body: Record<string, unknown>
  }
}
export type Profile = { network: string; id: string }
export type ProfileResult = Profile & {
  state: 'pending' | 'scheduled' | 'failed'
  post?: string
  /** The publish time the destination reported back. */
  at?: string
  error?: string
}
export type Checkpoint = {
  phase: string
  offset: number
  attempts: number
  scenario: Scenario
  retries: number
  started: string
  message: string
  log: string[]
  media?: { name: string; project_id: string; hashed_id: string }
  receipt?: { title: string; privacyStatus: string; publishAt: string }
  result?: string
  session?: string
  profiles?: ProfileResult[]
  upstream?: { id: string; title: string }
  link?: string
  polls?: number
  items?: { name: string; id: string }[]
  /** When the job reached scheduled, processed or failed. */
  finished?: string
  /** When a manual retry queued it again. */
  requeued?: string
  /** When it started waiting for its upstream result. */
  waitingSince?: string
  /** Automatic retries over the job's life; `retries` resets on a manual retry. */
  recovered?: number
}
export type Job = Plan &
  Checkpoint & {
    id: string
    state: 'queued' | 'running' | 'failed' | 'processed' | 'scheduled' | 'cancelled'
  }
/** What one Ship did per destination: queued a new run, found one, retried a failure, or skipped. */
export type ShipResult = {
  destination: Destination
  origin: 'created' | 'found' | 'retried' | 'skipped'
  reason?: string
}
export type Board = {
  connections: Partial<Record<Destination, { used: number; limit: number; connected: boolean }>>
  jobs: Job[]
  /** Set only on the reply to a ship command. */
  shipped?: { date: string; results: ShipResult[] }
}
export interface SimulationConnector {
  destination: Destination
  dailyStarts?: { zone: string; limit: number }
  /** Returning 'waiting' marks a poll that found nothing new; it holds no transfer slot. */
  advance: (job: Job) => unknown
  /** True while the job only polls, so it may advance even when both transfer slots are busy. */
  polling?: (job: Job) => boolean
}

/** True once anything exists at the destination: a post, item, upload or result. */
export function reached(job: Job) {
  return !!(job.result || job.media || job.items?.length || job.profiles?.some((p) => p.post))
}
/** "7200" seconds → "2 h"; "300" → "5 min". */
export const span = (s: number) =>
  s >= 3600 && s % 3600 === 0 ? `${s / 3600} h` : `${Math.max(1, Math.round(s / 60))} min`

export class SimulatedAuthError extends Error {}
