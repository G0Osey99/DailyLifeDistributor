import { type Destination, dependencies, destinations, type Job, type ShipResult } from './types.js'

// The end-of-run summary Gate 1 asks for: per destination the state, link, origin, time taken,
// retries and waits (build guide step 1.10).

export type SummaryRow = {
  destination: Destination
  state: Job['state'] | 'not run'
  phase: string
  /** The id, link or item the destination returned. */
  link: string
  origin?: ShipResult['origin']
  reason?: string
  /** Seconds from queueing to the final state; undefined while it runs. */
  seconds?: number
  attempts: number
  retries: number
  waits: string[]
}

const retryLine = /· retry \d+ of \d+$/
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
        link: '',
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
      link: job.link ?? job.result ?? '',
      seconds: job.finished
        ? Math.max(0, Math.round((Date.parse(job.finished) - Date.parse(job.started)) / 1000))
        : undefined,
      attempts: job.attempts,
      retries: job.log.filter((l) => retryLine.test(l)).length,
      waits,
      ...extra,
    }
  })
}
