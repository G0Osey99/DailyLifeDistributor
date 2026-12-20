import { z } from 'zod'
export const destinations = ['youtube', 'wistia', 'vista'] as const
export type Destination = (typeof destinations)[number]
export const outputIndex = { youtube: 0, wistia: 2, vista: 3 } as const
const destination = z.enum(destinations).default('youtube')
export const scenarios = ['normal', 'interrupted', 'unavailable', 'expired', 'profile'] as const
// A failed social profile only exists where one post targets several profiles.
export const scenariosFor = (d: Destination) =>
  scenarios.filter((s) => s !== 'profile' || d === 'vista')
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
  file: { id: string; name: string; size: number; width: number; height: number; seconds: number }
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
}
export type Job = Plan &
  Checkpoint & {
    id: string
    state: 'queued' | 'running' | 'failed' | 'processed' | 'scheduled' | 'cancelled'
  }
export type Board = {
  connections: Partial<Record<Destination, { used: number; limit: number; connected: boolean }>>
  jobs: Job[]
}
export interface SimulationConnector {
  destination: Destination
  dailyStarts?: { zone: string; limit: number }
  advance: (job: Job) => void
}

export class SimulatedAuthError extends Error {}
