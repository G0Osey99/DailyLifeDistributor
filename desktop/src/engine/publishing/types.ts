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
}

export class SimulatedAuthError extends Error {}
