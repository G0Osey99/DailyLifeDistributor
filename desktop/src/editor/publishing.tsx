import {
  ArrowRight,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  FlaskConical,
  Link2,
  ListVideo,
  PauseCircle,
  Pencil,
  Plug,
  RotateCcw,
  ShieldCheck,
  Unlink,
  X,
} from 'lucide-react'
import { type ReactNode, useEffect, useState } from 'react'
import {
  type Board,
  type Command,
  type Destination,
  dependencies,
  destinations,
  type Job,
  outputIndex,
  reached,
  type Scenario,
  scenariosFor,
} from '../engine/publishing/types.js'
import { PlatformIcon } from './art.js'
import { type Day, dateLabel, outputs, type Preset, platforms, shift, week } from './day.js'
import { bytes, friendly, instant, schedule, zoneName } from './format.js'
import { ShipDay } from './ship.js'
import './publishing.css'

export type Page = 'Planner' | 'Publishing' | 'Connections'
export function PageLinks({ page, open }: { page: Page; open: (to: Page) => void }) {
  return (
    <div className="pages row">
      {(['Planner', 'Publishing', 'Connections'] as const).map((name) => {
        const Icon = name === 'Planner' ? CalendarDays : name === 'Publishing' ? ListVideo : Plug
        return (
          <button
            type="button"
            key={name}
            aria-current={page === name ? 'page' : undefined}
            onClick={() => open(name)}
          >
            <Icon size={16} />
            {name}
          </button>
        )
      })}
    </div>
  )
}
const scenariosLabel = {
  normal: 'Normal connection',
  interrupted: 'Dropped connection',
  unavailable: 'Service outage',
  expired: 'Expired login',
  profile: 'One profile fails',
  delayed: 'Slow Rock sync',
}
// The engine keeps short checkpoint names; people see what is happening instead.
const phaseLabel: Record<string, string> = {
  Start: 'Starting upload',
  Recovering: 'Reconnecting',
  'Encoding queued': 'Waiting to encode',
  Verifying: 'Checking schedule',
  Posting: 'Creating post',
  'Creating item': 'Creating draft',
  'Creating items': 'Creating sections',
  'Saving fields': 'Saving fields',
  Reconciling: 'Checking for earlier work',
}
const blurb: Record<Destination, string> = {
  youtube: 'Try uploads, scheduling and dropped connections. No Google account needed.',
  wistia: 'Try folder uploads and encoding checks. Rock sync stays manual.',
  vista: 'Try one scheduled post to Facebook and Instagram, including a failed profile.',
  'rock-daily': 'Try the three sections and parent, waiting for the Wistia video to sync.',
  'rock-email': 'Try a draft email with the Short’s link. Practice items never send.',
}
const runnerTitle: Record<Destination, string> = {
  youtube: 'YouTube Shorts',
  wistia: '',
  vista: 'Instagram & Facebook',
  'rock-daily': 'Rock · Daily Experience',
  'rock-email': 'Rock · Email & SMS',
}
const runnerNote: Record<Destination, string> = {
  youtube: 'Runs use saved copies of your dates. Later edits won’t change queued items.',
  wistia: 'Processed videos stay local. Confirm Rock sync separately in Planner.',
  vista: 'One post covers both profiles. Retry sends only a profile that failed.',
  'rock-daily':
    'Dates without a Wistia video name wait for that date’s Wistia run, then for Rock to sync it.',
  'rock-email':
    'Dates without a YouTube link wait for that date’s Short. Waiting holds no upload slot.',
}
const requestName: Record<Destination, string> = {
  youtube: 'YouTube',
  wistia: 'Wistia',
  vista: 'Vista Social',
  'rock-daily': 'Rock Daily Experience',
  'rock-email': 'Rock Email',
}
type Props = {
  date: string
  days: Record<string, Day>
  settings: Preset
  page: Page
  open: (page: Page) => void
  edit: (date: string) => void
  saved: boolean
  rail: ReactNode
  handoff: () => void
}
type Action = (cmd: Command) => Promise<boolean>
function Connections({
  board,
  run,
  busy,
  open,
  handoff,
}: {
  board: Board
  run: Action
  busy: boolean
  open: (destination: Destination) => void
  handoff: () => void
}) {
  return (
    <div className="connections enter">
      <div className="pageTitle">
        <h1>Connections</h1>
        <p>
          Practice mode: connect a local practice channel to try uploads, scheduling and dropped
          connections. Nothing is uploaded or posted.
        </p>
        <small className="row">
          <ShieldCheck size={15} />
          Saved on this Mac
        </small>
      </div>
      <h2>Practice channels</h2>
      <div className="channels">
        {destinations.map((destination) => {
          const connected = board.connections[destination]?.connected
          const index = outputIndex[destination]
          return (
            <div className="channel" key={destination}>
              <div className="row">
                <span className="platformTile">
                  <PlatformIcon index={index} />
                </span>
                <div>
                  <h3>
                    {index >= 4 ? 'Rock · ' : ''}
                    {platforms[index]}
                  </h3>
                  <p>
                    {connected ? 'Practice channel connected · Local only' : blurb[destination]}
                  </p>
                </div>
                <span className="status" data-state={connected ? 'ready' : 'empty'}>
                  <i />
                  {connected ? 'Connected' : 'Not connected'}
                </span>
                <div className="row channelActions">
                  <button
                    type="button"
                    className="secondary"
                    disabled={busy}
                    onClick={() => run({ type: 'connection', destination, enabled: !connected })}
                  >
                    {connected ? <Unlink size={16} /> : <Link2 size={16} />}
                    {connected ? 'Disconnect' : 'Connect practice channel'}
                  </button>
                  {connected && (
                    <button type="button" className="primary" onClick={() => open(destination)}>
                      Open Publishing <ArrowRight size={16} />
                    </button>
                  )}
                </div>
              </div>
              {connected && (
                <small className="channelNote">
                  Disconnecting pauses pending uploads. When you reconnect, unfinished uploads pick
                  up where they stopped.
                </small>
              )}
            </div>
          )
        })}
      </div>
      <h2>Staff handoffs</h2>
      <p>
        Staff post these by hand. Prepare them in the Planner, then export them from Staff handoff.
      </p>
      <div className="handoffs">
        {platforms.map(
          (name, i) =>
            !Object.values(outputIndex).includes(i as never) && (
              <button type="button" className="row handoffRow" key={name} onClick={handoff}>
                <span className="platformTile">
                  <PlatformIcon index={i} />
                </span>
                <strong>
                  {i >= 4 ? 'Rock · ' : ''}
                  {name}
                </strong>
                <small>
                  Staff handoff <ArrowRight size={14} />
                </small>
              </button>
            ),
        )}
      </div>
    </div>
  )
}
function JobRow({
  job,
  run,
  busy,
  connected,
  zone,
}: {
  job: Job
  run: Action
  busy: boolean
  connected: boolean
  zone: string
}) {
  const active = job.state === 'running' || job.state === 'queued'
  const percent = Math.floor((100 * job.offset) / job.file.size)
  return (
    <article className="job">
      <div className="row">
        <PlatformIcon index={outputIndex[job.destination]} />
        <div className="jobTitle">
          <strong>{job.title}</strong>
          <small>
            {platforms[outputIndex[job.destination]]} · {schedule(job.schedule)}
          </small>
        </div>
        <span className="status" data-state={job.state}>
          <i />
          {active && !connected ? 'Paused' : (phaseLabel[job.phase] ?? job.phase)}
        </span>
        {job.state === 'failed' && (
          <button
            type="button"
            disabled={busy}
            className="secondary"
            onClick={async () => {
              if (
                !connected &&
                !(await run({ type: 'connection', destination: job.destination, enabled: true }))
              )
                return
              run({ type: 'retry', id: job.id })
            }}
          >
            <RotateCcw size={14} />
            {connected ? 'Retry' : 'Reconnect and retry'}
          </button>
        )}
        {/* A real run that reached its destination stays until Pull (step 3.1) can remove it. */}
        {job.state !== 'cancelled' && (job.sample || !reached(job)) && (
          <button type="button" disabled={busy} onClick={() => run({ type: 'cancel', id: job.id })}>
            <X size={15} />
            {job.state === 'scheduled'
              ? 'Unschedule'
              : job.state === 'processed'
                ? 'Remove'
                : 'Cancel'}
          </button>
        )}
      </div>
      {active && (
        <div className="row upload">
          <progress aria-label={`Transfer for ${job.title}`} value={percent} max={100} />
          <small>{percent}%</small>
        </div>
      )}
      {job.message && <p role="status">{job.message}</p>}
      <details>
        <summary>
          {job.scenario !== 'normal' && `${scenariosLabel[job.scenario]} · `}
          {job.attempts ? `Attempt ${job.attempts}` : 'Not started'} · Details
        </summary>
        <p>
          {job.file.name} ·{' '}
          {job.file.seconds > 0 &&
            `${job.file.width} × ${job.file.height} · ${job.file.seconds.toFixed(1)}s · `}
          {bytes(job.file.size)}
        </p>
        {job.publishAt && Date.parse(job.publishAt) <= Date.parse(job.started) && (
          <p>This time had already passed when the run started. Practice only.</p>
        )}
        {job.publishAt && <p>Publishes {instant(job.publishAt, zone)}</p>}
        {job.profiles && (
          <ul className="profiles">
            {job.profiles.map((p) => (
              <li key={p.network} data-state={p.state}>
                {p.network === 'instagram'
                  ? 'Instagram'
                  : p.network === 'facebook'
                    ? 'Facebook'
                    : p.network}{' '}
                ·{' '}
                {p.state === 'scheduled'
                  ? 'Scheduled'
                  : p.state === 'failed'
                    ? 'Failed'
                    : 'Waiting'}
              </li>
            ))}
          </ul>
        )}
        {job.items && job.items.length > 0 && (
          <ul className="profiles">
            {job.items.map((item) => (
              <li key={item.name} data-state="scheduled">
                {item.name} · Created
              </li>
            ))}
          </ul>
        )}
        {job.link && (
          <p>
            {job.destination === 'rock-email' ? 'YouTube link' : 'Spotlight video'} · {job.link}
          </p>
        )}
        {job.result && <p>Practice ID · {job.result}</p>}
        <h3>Practice log</h3>
        <pre>{job.log.join('\n')}</pre>
        <details className="developer">
          <summary>Developer details</summary>
          <h3>{requestName[job.destination]} request preview</h3>
          <pre>{JSON.stringify(job.request, null, 2)}</pre>
        </details>
      </details>
    </article>
  )
}
export function Publishing({
  date,
  days,
  settings,
  page,
  open,
  edit,
  saved,
  rail,
  handoff,
}: Props) {
  const [board, setBoard] = useState<Board>({ connections: {}, jobs: [] })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [picked, select] = useState<string[]>([])
  const [scenario, pick] = useState<Scenario>('normal')
  const [anchor, move] = useState(date)
  const [filter, filterBy] = useState('All')
  const [shipped, setShipped] = useState<Board['shipped']>()
  useEffect(() => {
    const off = window.studio.subscribe(setBoard)
    window.studio
      .board()
      .then(setBoard)
      .catch((e) => setError(friendly(e)))
    return off
  }, [])
  const run: Action = async (cmd) => {
    setBusy(true)
    setError('')
    try {
      const next = await window.studio.simulation(cmd)
      setBoard(next)
      if (next.shipped) setShipped(next.shipped)
      if (cmd.type === 'enqueue' || cmd.type === 'sample') {
        select([])
        filterBy('All')
        // A failure scenario is for one rehearsal, never the next real batch.
        pick('normal')
      }
      return true
    } catch (e) {
      setError(friendly(e))
      return false
    } finally {
      setBusy(false)
    }
  }
  const [destination, choose] = useState<Destination>('youtube')
  function change(target: Destination) {
    if (target !== destination) {
      choose(target)
      if (!scenariosFor(target).includes(scenario)) pick('normal')
      select([])
      setError('')
    }
  }
  const connection = board.connections[destination]
  const isWistia = destination === 'wistia'
  const index = outputIndex[destination]
  const dates = week(anchor)
  const order = { running: 0, queued: 1, failed: 2, scheduled: 3, processed: 3, cancelled: 4 }
  const jobs = board.jobs.toSorted(
    (a, b) =>
      order[a.state] - order[b.state] || (order[a.state] < 2 ? a.date.localeCompare(b.date) : 0),
  )
  const rows = dates.map((key) => {
    const day = days[key]
    const copy = day && outputs(day, settings)[index]
    // A same-date upstream run fills the link or video name, as the engine does.
    const need = dependencies[destination]
    const source =
      need &&
      jobs
        .filter((j) => j.destination === need.on && j.date === key && !j.sample)
        .toSorted((a, b) => b.started.localeCompare(a.started))[0]
    const missing =
      copy?.missing.filter((m) => !(m === need?.field && source && source.state !== 'cancelled')) ??
      []
    const existing = jobs.find(
      (j) =>
        j.destination === destination && j.date === key && !j.sample && j.state !== 'cancelled',
    )
    const reason = existing
      ? [phaseLabel[existing.phase] ?? existing.phase, copy?.heading].filter(Boolean).join(' · ')
      : missing.length
        ? `Needs ${missing.join(', ')}`
        : copy?.done
          ? 'Published by staff'
          : !day
            ? 'No entry'
            : ''
    return { key, reason, heading: copy?.heading }
  })
  const eligible = rows.filter((r) => !r.reason).map((r) => r.key)
  // A date that stopped being eligible (Ship to all just queued it, say) drops out of the batch.
  const selected = picked.filter((d) => eligible.includes(d))
  const groups: Record<string, Job[]> = {
    All: jobs,
    Active: jobs.filter((j) => j.state === 'queued' || j.state === 'running'),
    Scheduled: jobs.filter((j) => j.state === 'scheduled'),
    Processed: jobs.filter((j) => j.state === 'processed'),
    Failed: jobs.filter((j) => j.state === 'failed'),
  }
  const visible = groups[filter] ?? jobs
  const real = visible.filter((j) => !j.sample)
  const samples = visible.filter((j) => j.sample)
  const uploading = jobs.filter((j) => j.state === 'running')
  const waiting = jobs.filter((j) => j.state === 'queued')
  async function cancelAll() {
    for (const job of [...waiting, ...uploading].filter((j) => j.sample || !reached(j)))
      await run({ type: 'cancel', id: job.id })
  }
  const jobRow = (job: Job) => (
    <JobRow
      key={job.id}
      job={job}
      busy={busy}
      zone={settings.zone}
      connected={!!board.connections[job.destination]?.connected}
      run={run}
    />
  )
  const sample = jobs.some(
    (j) =>
      j.destination === destination &&
      j.sample &&
      !['cancelled', 'scheduled', 'processed'].includes(j.state),
  )
  return (
    <main className="publishing">
      {page === 'Publishing' ? (
        <aside>
          <div className="row between railHeading">
            <h2>Week planner</h2>
            <small>Select dates to run</small>
          </div>
          <div className="row between range">
            <strong>
              {dateLabel(dates[0] ?? date, { month: 'short', day: 'numeric' })} –{' '}
              {dateLabel(dates[6] ?? date, { month: 'short', day: 'numeric', year: 'numeric' })}
            </strong>
            <div className="nav row">
              {[-1, 1].map((n) => (
                <button
                  type="button"
                  key={n}
                  title={n === -1 ? 'Previous week' : 'Next week'}
                  onClick={() => {
                    move(shift(anchor, n * 7))
                    select([])
                  }}
                >
                  {n === -1 ? <ChevronLeft /> : <ChevronRight />}
                </button>
              ))}
            </div>
          </div>
          <div className="queueWeek">
            {rows.map(({ key, reason, heading }) => {
              const label = dateLabel(key, { weekday: 'short', month: 'short', day: 'numeric' })
              return (
                <div key={key} className="row" data-selected={selected.includes(key)}>
                  <label className="row" title={reason || heading}>
                    <input
                      type="checkbox"
                      disabled={busy || !!reason}
                      checked={selected.includes(key)}
                      onChange={(e) =>
                        select(
                          e.target.checked ? [...selected, key] : selected.filter((x) => x !== key),
                        )
                      }
                    />
                    <span>
                      <strong>{label}</strong>
                      <small>{reason || heading}</small>
                    </span>
                  </label>
                  <button
                    type="button"
                    title="Edit in Planner"
                    aria-label={`Edit ${label} in Planner`}
                    onClick={() => edit(key)}
                  >
                    <Pencil size={15} />
                  </button>
                </div>
              )
            })}
          </div>
          <button
            type="button"
            className="today"
            disabled={busy || !eligible.length}
            onClick={() => select(eligible.length === selected.length ? [] : eligible)}
          >
            {eligible.length && eligible.length === selected.length
              ? 'Clear selection'
              : `Select ${eligible.length} ready ${eligible.length === 1 ? 'date' : 'dates'}`}
          </button>
        </aside>
      ) : (
        rail
      )}
      <section className="studioPage">
        {error && (
          <div role="alert" className="alert row between">
            {error}
            <button type="button" onClick={() => setError('')}>
              Dismiss
            </button>
          </div>
        )}
        {page === 'Connections' ? (
          <Connections
            board={board}
            busy={busy}
            run={run}
            handoff={handoff}
            open={(target) => {
              change(target)
              open('Publishing')
            }}
          />
        ) : (
          <div className="enter">
            <div className="pageTitle row between">
              <div>
                <h1>Publishing</h1>
                <p>Practice mode. Nothing leaves this Mac.</p>
              </div>
              <div className="row">
                <span className="status" data-state={connection?.connected ? 'ready' : 'empty'}>
                  <i />
                  {connection?.connected ? 'Practice channel connected' : 'Not connected'}
                </span>
                <button type="button" className="secondary" onClick={() => open('Connections')}>
                  <Plug size={16} />
                  Manage
                </button>
              </div>
            </div>
            <ShipDay
              dates={dates}
              days={days}
              initial={date}
              board={board}
              shipped={shipped}
              busy={busy}
              saved={saved}
              run={run}
            />
            <div className="filters row destinations">
              {destinations.map((target) => (
                <button
                  key={target}
                  type="button"
                  disabled={busy}
                  aria-pressed={target === destination}
                  onClick={() => change(target)}
                >
                  <PlatformIcon index={outputIndex[target]} />
                  {platforms[outputIndex[target]]}
                </button>
              ))}
            </div>
            <p className="note">Spotify goes out through Staff handoff.</p>
            {!connection?.connected && (
              <div className="offline row">
                <PauseCircle size={18} />
                {jobs.some((j) => j.state === 'failed' || j.state === 'queued')
                  ? 'The practice channel is disconnected, so the queue is paused.'
                  : 'Connect the practice channel to run dates.'}
                <button
                  type="button"
                  className="primary"
                  disabled={busy}
                  onClick={() => run({ type: 'connection', destination, enabled: true })}
                >
                  <Link2 size={15} />
                  Connect
                </button>
              </div>
            )}
            <div className="runner">
              <div className="row">
                <span className="platformTile">
                  <PlatformIcon index={index} />
                </span>
                <div>
                  <h2>{isWistia ? settings.folder : runnerTitle[destination]}</h2>
                  <p>
                    {selected.length
                      ? `${selected.length} selected · ${isWistia ? 'Wistia' : zoneName(settings.zone)}`
                      : 'Select dates in the sidebar to run them.'}
                  </p>
                </div>
                {!!connection?.limit && (
                  <small
                    className="usage"
                    title="The practice upload limit resets at midnight Pacific time"
                  >
                    {connection.used} / {connection.limit} practice uploads today
                  </small>
                )}
              </div>
              <div className="runActions row">
                <details className="practice">
                  <summary>
                    <span className="row">
                      <FlaskConical size={15} />
                      Practice options
                      {scenario !== 'normal' && <b>· {scenariosLabel[scenario]}</b>}
                    </span>
                  </summary>
                  <div className="row">
                    <label>
                      Rehearse a problem
                      <select
                        disabled={busy}
                        value={scenario}
                        onChange={(e) => pick(e.target.value as Scenario)}
                      >
                        {scenariosFor(destination).map((s) => (
                          <option value={s} key={s}>
                            {scenariosLabel[s]}
                          </option>
                        ))}
                      </select>
                    </label>
                    <button
                      type="button"
                      className="secondary"
                      disabled={!connection?.connected || busy || sample}
                      onClick={() => run({ type: 'sample', destination, scenario })}
                    >
                      Run sample
                    </button>
                  </div>
                  <small>Resets to a normal connection after each run.</small>
                </details>
                <button
                  type="button"
                  className="primary"
                  disabled={!saved || !connection?.connected || busy || !selected.length}
                  onClick={() => run({ type: 'enqueue', destination, dates: selected, scenario })}
                >
                  {busy ? 'Checking…' : `Run selected (${selected.length})`}
                </button>
              </div>
              <small>
                {sample
                  ? 'Cancel or retry the current sample before starting another.'
                  : runnerNote[destination]}
              </small>
            </div>
            <div className="filters row">
              {Object.entries(groups).map(([name, items]) => (
                <button
                  type="button"
                  key={name}
                  aria-pressed={name === filter}
                  onClick={() => filterBy(name)}
                >
                  {name}
                  <span>{items.length}</span>
                </button>
              ))}
            </div>
            {uploading.length + waiting.length > 0 && (
              <div className="queueSummary row between" role="status">
                <span>
                  {uploading.length} uploading · {waiting.length} queued
                  {!connection?.connected && ' · paused'}
                </span>
                <button type="button" disabled={busy} onClick={cancelAll}>
                  <X size={15} />
                  Cancel all
                </button>
              </div>
            )}
            {visible.length ? (
              <>
                {real.map(jobRow)}
                {samples.length > 0 && (
                  <>
                    <h3 className="groupLabel">Practice samples</h3>
                    {samples.map(jobRow)}
                  </>
                )}
              </>
            ) : (
              <div className="emptyQueue">
                <ListVideo size={23} />
                <strong>{jobs.length ? 'No matching runs' : 'Nothing has run yet'}</strong>
                <p>
                  {jobs.length
                    ? 'Choose another filter to see more runs.'
                    : 'Select ready dates in the sidebar, then run them to see progress here.'}
                </p>
                {!jobs.length && eligible.length > 0 && selected.length === 0 && (
                  <button type="button" className="secondary" onClick={() => select(eligible)}>
                    Select ready dates
                  </button>
                )}
              </div>
            )}
          </div>
        )}
      </section>
    </main>
  )
}
