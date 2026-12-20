import { Send } from 'lucide-react'
import { useState } from 'react'
import { summary } from '../engine/publishing/summary.js'
import type { Board, Command, ShipResult } from '../engine/publishing/types.js'
import { outputIndex } from '../engine/publishing/types.js'
import { PlatformIcon } from './art.js'
import { type Day, dateLabel, platforms } from './day.js'

const originLabel: Record<ShipResult['origin'], string> = {
  created: 'Queued now',
  found: 'Already there',
  retried: 'Retried',
  skipped: 'Skipped',
}
const stateLabel = {
  'not run': 'Not run',
  queued: 'Queued',
  running: 'Running',
  failed: 'Failed',
  processed: 'Done',
  scheduled: 'Scheduled',
  cancelled: 'Cancelled',
}
function took(seconds?: number) {
  if (seconds === undefined) return '—'
  return seconds < 90 ? `${seconds} s` : `${Math.round(seconds / 60)} min`
}

/** Gate 1 in practice: ship one date to every destination, then read its summary. */
export function ShipDay({
  dates,
  days,
  initial,
  board,
  shipped,
  busy,
  saved,
  run,
}: {
  dates: string[]
  days: Record<string, Day>
  initial: string
  board: Board
  shipped?: Board['shipped']
  busy: boolean
  saved: boolean
  run: (cmd: Command) => Promise<boolean>
}) {
  const choices = dates.filter((d) => days[d])
  const [picked, pick] = useState(initial)
  const date = choices.includes(picked) ? picked : (choices[0] ?? '')
  const results = shipped?.date === date ? shipped.results : undefined
  const rows = date ? summary(board.jobs, date, results) : []
  return (
    <details className="shipDay">
      <summary>
        <span className="row">
          <Send size={16} />
          Ship one day everywhere
        </span>
      </summary>
      <div className="row between">
        <label className="row">
          Date
          <select disabled={busy} value={date} onChange={(e) => pick(e.target.value)}>
            {choices.map((d) => (
              <option key={d} value={d}>
                {dateLabel(d, { weekday: 'short', month: 'short', day: 'numeric' })}
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          className="primary"
          disabled={!saved || busy || !date}
          onClick={() => run({ type: 'ship', date })}
        >
          Ship to all
        </button>
      </div>
      <small>
        Runs every connected destination for this date. Work already queued or done is found, not
        repeated; a failed run is retried, or replaced if the entry changed and nothing went out.
        YouTube needs an approved title. Shipping again never posts twice.
      </small>
      {date && (
        <table>
          <caption className="sr">Ship results for {date}</caption>
          <thead>
            <tr>
              <th>Destination</th>
              <th>State</th>
              <th>Result</th>
              <th>This ship</th>
              <th>Took</th>
              <th>Retries</th>
              <th>Waited for</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.destination} data-state={r.state}>
                <td>
                  <span className="row">
                    <PlatformIcon index={outputIndex[r.destination]} />
                    {platforms[outputIndex[r.destination]]}
                  </span>
                </td>
                <td>{stateLabel[r.state]}</td>
                <td title={r.result}>{r.result || '—'}</td>
                <td title={r.reason}>
                  <span>{r.origin ? originLabel[r.origin] : '—'}</span>
                  {r.reason && <small>{r.reason}</small>}
                </td>
                <td>{took(r.seconds)}</td>
                <td>{r.retries}</td>
                <td>{r.waits.join(' · ') || '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </details>
  )
}
