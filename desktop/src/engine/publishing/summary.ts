import { type Destination, dependencies, destinations, type Job, type ShipResult } from './types.js'

// The end-of-run summary Gate 1 asks for: per destination the state, link, origin, time taken,
// retries and waits (build guide step 1.10).

export type SummaryRow = {
  destination: Destination
  state: Job['state'] | 'not run'
  phase: string
  /** The id the destination returned: video, media, posts or Rock item. */
  result: string
  origin?: ShipResult['origin']
  reason?: string
  /** Seconds from queueing (or the latest manual retry) to the final state; undefined while it runs. */
  seconds?: number
  attempts: number
  retries: number
  waits: string[]
}

/** One row per destination for a date's newest real run, from board order; samples never count. */
export function summary(jobs: Job[], date: string, shipped?: ShipResult[]): SummaryRow[] {
  return destinations.map((destination) => {
    // Board order is newest first.
    const job = jobs.find((j) => j.destination === destination && j.date === date && !j.sample)
    const result = shipped?.find((r) => r.destination === destination)
    const extra = { origin: result?.origin, reason: result?.reason }
    if (!job)
      return {
        destination,
        state: 'not run',
        phase: '',
        result: '',
        attempts: 0,
        retries: 0,
        waits: [],
        ...extra,
      }
    const need = dependencies[destination]
    const waits: string[] = []
    if (job.needs && need)
      waits.push(`${need.label}${job.upstream ? ` · ${job.upstream.id}` : ' · still waiting'}`)
    if (job.polls) waits.push(`Rock sync · ${job.polls} ${job.polls === 1 ? 'check' : 'checks'}`)
    return {
      destination,
      state: job.state,
      phase: job.phase,
      result: job.result ?? '',
      seconds: job.finished
        ? Math.max(
            0,
            Math.round((Date.parse(job.finished) - Date.parse(job.requeued ?? job.started)) / 1000),
          )
        : undefined,
      attempts: job.attempts,
      retries: job.recovered ?? 0,
      waits,
      ...extra,
    }
  })
}
