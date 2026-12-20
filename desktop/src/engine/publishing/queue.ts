import { randomUUID } from 'node:crypto'
import { type Db, getSetting, recordEvent, setSetting } from '../db/index.js'
import type {
  Board,
  Checkpoint,
  Destination,
  Job,
  Plan,
  Scenario,
  SimulationConnector,
} from './types.js'
import { dependencies, labels, reached, SimulatedAuthError, span } from './types.js'

type Row = { id: string; state: Job['state']; snapshot: string; checkpoint: string }
function decode(row: Row): Job {
  return {
    ...JSON.parse(row.snapshot),
    ...JSON.parse(row.checkpoint),
    state: row.state,
    id: row.id,
  }
}
function checkpoint(j: Job): Checkpoint {
  const {
    phase,
    attempts,
    scenario,
    offset,
    retries,
    started,
    message,
    session,
    result,
    receipt,
    media,
    profiles,
    upstream,
    link,
    polls,
    items,
    finished,
    requeued,
    waitingSince,
    recovered,
    log,
  } = j
  return {
    phase,
    attempts,
    scenario,
    offset,
    retries,
    started,
    message,
    session,
    result,
    receipt,
    media,
    profiles,
    upstream,
    link,
    polls,
    items,
    finished,
    requeued,
    waitingSince,
    recovered,
    log,
  }
}
export class SimulationQueue {
  private connectors: Map<string, SimulationConnector>
  constructor(
    private db: Db,
    private series: string,
    connectors: SimulationConnector[],
    private validate: (job: Job) => void,
  ) {
    this.connectors = new Map(connectors.map((c) => [c.destination, c]))
  }
  connected(destination: string) {
    return getSetting<boolean>(this.db, `simulation.${this.series}.${destination}`) === true
  }
  connect(destination: string, enabled: boolean) {
    if (!this.connectors.has(destination)) throw Error('No simulator for this destination.')
    setSetting(this.db, `simulation.${this.series}.${destination}`, enabled)
  }
  private usage(connector: SimulationConnector) {
    const budget = connector.dailyStarts
    if (!budget) return { key: '', used: 0, limit: 0 }
    const day = this.db.clock().toLocaleDateString('sv-SE', { timeZone: budget.zone })
    const key = `simulation.${connector.destination}.inserts.${day}`
    return { key, used: getSetting<number>(this.db, key) ?? 0, limit: budget.limit }
  }
  board(): Board {
    const connections: Board['connections'] = {}
    for (const connector of this.connectors.values()) {
      const { used, limit } = this.usage(connector)
      connections[connector.destination] = {
        used,
        limit,
        connected: this.connected(connector.destination),
      }
    }
    return {
      connections,
      jobs: this.db
        .all<Row>(
          'SELECT * FROM simulation_jobs WHERE series_id=? ORDER BY rowid DESC',
          this.series,
        )
        .map(decode),
    }
  }
  private save(job: Job, from: Job['state'] | null) {
    if (from !== job.state)
      job.finished = ['scheduled', 'processed', 'failed'].includes(job.state)
        ? this.db.now()
        : undefined
    this.db.run(
      'UPDATE simulation_jobs SET state=?, checkpoint=? WHERE id=? AND series_id=?',
      job.state,
      JSON.stringify(checkpoint(job)),
      job.id,
      this.series,
    )
    if (from !== job.state)
      recordEvent(this.db, {
        entity: 'simulation',
        entityId: job.id,
        from,
        to: job.state,
        reason: job.message || job.phase,
      })
  }
  enqueue(plans: Plan[], scenario: Scenario) {
    this.db.tx(() => {
      for (const plan of plans) {
        if (!this.connected(plan.destination)) throw Error('Connect the simulator first.')
        if (
          this.db.one(
            "SELECT 1 FROM simulation_jobs WHERE series_id=? AND destination=? AND date=? AND sample=? AND state!='cancelled' AND (sample=0 OR state NOT IN ('scheduled','processed'))",
            this.series,
            plan.destination,
            plan.date,
            Number(plan.sample),
          )
        )
          throw Error(
            `${plan.date} is already in the simulation. Cancel the original before replacing it.`,
          )
        const id = randomUUID()
        const job: Job = {
          ...plan,
          id,
          state: 'queued',
          phase: 'Queued',
          attempts: 0,
          offset: 0,
          scenario,
          retries: 0,
          started: this.db.now(),
          message: '',
          log: [
            'Queued offline',
            ...(plan.publishAt && Date.parse(plan.publishAt) <= this.db.clock().getTime()
              ? ['Past time · Rehearsal only. Choose a future time for real publishing.']
              : []),
          ],
        }
        this.db.run(
          "INSERT INTO simulation_jobs VALUES (?,?,?,?,?,'queued',?,?)",
          id,
          this.series,
          plan.destination,
          plan.date,
          Number(plan.sample),
          JSON.stringify(plan),
          JSON.stringify(checkpoint(job)),
        )
        this.save(job, null)
      }
    })
  }
  control(id: string, action: 'cancel' | 'retry') {
    this.db.tx(() => {
      const row = this.db.one<Row>(
        'SELECT * FROM simulation_jobs WHERE id=? AND series_id=?',
        id,
        this.series,
      )
      if (!row) throw Error('Simulation not found.')
      const job = decode(row)
      if (action === 'cancel') {
        if (job.state === 'cancelled') return
        // Cancelling only forgets the run here; anything already at the destination would stay
        // there and the next run would post it again. Pull (step 3.1) removes it properly.
        if (!job.sample && reached(job))
          throw Error(
            `This run already reached ${labels[job.destination]}. Remove it there by hand for now; Pull arrives in step 3.1.`,
          )
        job.phase = 'Cancelled'
        job.state = 'cancelled'
        job.message = ''
      } else {
        if (job.state !== 'failed') throw Error('Only failed simulations can be retried.')
        if (!this.connected(job.destination)) throw Error('Reconnect the simulator first.')
        job.state = 'queued'
        job.phase = 'Queued'
        job.message = ''
        job.retries = 0
        job.requeued = this.db.now()
        // A retry gets a fresh wait for its upstream result.
        job.waitingSince = undefined
      }
      job.log.push(job.phase)
      this.save(job, row.state)
    })
  }
  get(id: string) {
    const row = this.db.one<Row>(
      'SELECT * FROM simulation_jobs WHERE id=? AND series_id=?',
      id,
      this.series,
    )
    return row && decode(row)
  }
  /** The newest run for a date, cancelled or not; a different date's result never counts. */
  latest(destination: Destination, date: string, sample: boolean) {
    const row = this.db.one<Row>(
      'SELECT * FROM simulation_jobs WHERE series_id=? AND destination=? AND date=? AND sample=? ORDER BY rowid DESC LIMIT 1',
      this.series,
      destination,
      date,
      Number(sample),
    )
    return row && decode(row)
  }
  /**
   * True once the same date's upstream result is attached to the job; otherwise the phase to show
   * while it waits. Until the job has used the result, the result must still be the newest run's.
   */
  private resolve(job: Job): true | string {
    const need = dependencies[job.destination]
    if (!job.needs || !need) return true
    const source = this.latest(job.needs, job.date, job.sample)
    const gone = () =>
      Error(
        `The ${need.label} run for ${job.date} was cancelled or is missing. Cancel this item, add the ${need.field.toLowerCase()} in Planner or run ${need.label} again, then run it again.`,
      )
    if (job.upstream) {
      if (
        !job.link &&
        (!source || source.state === 'cancelled' || source.result !== job.upstream.id)
      )
        throw gone()
      return true
    }
    if (!source || source.state === 'cancelled') throw gone()
    if ((source.state !== 'scheduled' && source.state !== 'processed') || !source.result) {
      job.waitingSince ??= this.db.now()
      const cap = job.wait?.capS
      if (cap && Date.parse(this.db.now()) - Date.parse(job.waitingSince) > cap * 1000)
        throw Error(
          `Waited ${span(cap)} for ${need.label}. Run ${need.label} for ${job.date} or add the ${need.field.toLowerCase()} in Planner, then retry.`,
        )
      return source.state === 'failed'
        ? `Waiting for ${need.label} · its run failed, retry it`
        : `Waiting for ${need.label}`
    }
    job.upstream = { id: source.result, title: source.title }
    job.waitingSince = undefined
    job.log.push(`Using the ${need.label} result for ${job.date} · ${source.result}`)
    return true
  }
  // Each committed checkpoint is independently resumable after a restart.
  tick() {
    if (
      !this.db.one(
        "SELECT 1 FROM simulation_jobs WHERE series_id=? AND state IN ('running','queued') LIMIT 1",
        this.series,
      )
    )
      return false
    return this.db.tx(() => {
      const rows = this.db.all<Row>(
        "SELECT * FROM simulation_jobs WHERE series_id=? AND state IN ('running','queued') ORDER BY state DESC,rowid",
        this.series,
      )
      let advanced = 0
      let changed = false
      for (const row of rows) {
        const job = decode(row)
        if (!this.connected(job.destination)) continue
        const connector = this.connectors.get(job.destination)
        // Waiting for another destination or a remote sync holds no transfer slot.
        let slot = true
        // With both slots busy, later rows still show their waits, but nothing else advances.
        const full = advanced >= 2
        const logged = job.log.length
        try {
          if (!connector) throw Error('Connector unavailable.')
          const waiting = this.resolve(job)
          if (waiting !== true) {
            if (job.phase === waiting) continue
            job.phase = waiting
            job.log.push(`${waiting} · ${job.date}`)
            slot = false
          } else if (full && !connector.polling?.(job)) {
            // Save only an upstream result attached just now.
            if (job.log.length === logged) continue
            slot = false
          } else if (job.state === 'queued') {
            this.validate(job)
            job.state = 'running'
            job.phase = job.session ? 'Recovering' : 'Start'
            job.attempts++
            job.log.push(`Attempt ${job.attempts}`)
          } else {
            // Check the file first, so a run that fails the check never uses a daily upload.
            this.validate(job)
            if (connector.dailyStarts && job.phase === 'Start') {
              const { used, limit, key } = this.usage(connector)
              if (used >= limit)
                throw Error(
                  `Daily simulation limit reached. Retry after midnight in ${connector.dailyStarts.zone}.`,
                )
              setSetting(this.db, key, used + 1)
            }
            const before = job.retries
            if (connector.advance(job) === 'waiting') slot = false
            if (job.retries > before) job.recovered = (job.recovered ?? 0) + job.retries - before
          }
        } catch (error) {
          job.message = error instanceof Error ? error.message : 'Simulation failed.'
          job.state = 'failed'
          job.phase = 'Failed'
          job.log.push(job.message)
          if (error instanceof SimulatedAuthError) this.connect(job.destination, false)
        }
        this.save(job, row.state)
        changed = true
        if (slot) advanced++
      }
      return changed
    })
  }
}
