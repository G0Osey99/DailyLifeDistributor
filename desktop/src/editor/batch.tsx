import { Check, ChevronLeft, ChevronRight, Minus, X } from 'lucide-react'
import { useState } from 'react'
import { PlatformIcon } from './art.js'
import { type Day, dateLabel, outputs, type Preset, platforms, shift, week } from './day.js'
import { zoneName } from './format.js'

export type Selection = Record<string, string[]>

export function Batch({
  date,
  days,
  settings,
  selection,
  update,
  busy,
}: {
  date: string
  days: Record<string, Day>
  settings: Preset
  selection: Selection
  update: (value: Selection) => void
  busy: boolean
}) {
  const [anchor, setAnchor] = useState(date)
  const dates = week(anchor)
  const rows = dates.map((key) => {
    const day = days[key]
    const items = day ? outputs(day, settings) : []
    const ready = items.filter((o) => !o.missing.length && !o.done).map((o) => o.name)
    const selected = selection[key] ?? []
    return { key, day, items, ready, selected }
  })
  const keys = Object.keys(selection).sort()
  const compact = (key: string) => dateLabel(key, { month: 'short', day: 'numeric' })
  function apply(changes: Selection) {
    const next = { ...selection, ...changes }
    update(Object.fromEntries(Object.entries(next).filter(([, names]) => names.length)))
  }
  const unavailable = rows.filter((row) => !row.ready.length).length
  const full = rows.filter((r) => r.items.length && r.items.every((o) => !o.missing.length)).length
  const partly = rows.filter(
    (r) => r.items.some((o) => !o.missing.length) && r.items.some((o) => o.missing.length),
  ).length
  // What blocks the dashes in the grid, grouped so the reason is visible without hovering.
  const needs = new Map<string, string[]>()
  for (const row of rows)
    for (const o of row.items)
      for (const missing of o.missing) {
        // Publish times belong to one destination, so name it.
        const item = missing === 'Publish time' ? `${o.name} publish time` : missing
        const list = needs.get(item) ?? []
        if (!list.includes(compact(row.key))) list.push(compact(row.key))
        needs.set(item, list)
      }
  return (
    <fieldset disabled={busy} className="batch">
      <div className="row between">
        <div className="row">
          <button type="button" title="Earlier week" onClick={() => setAnchor(shift(anchor, -7))}>
            <ChevronLeft size={17} />
          </button>
          <strong>
            {compact(dates[0] ?? date)} –{' '}
            {dateLabel(dates[6] ?? date, { month: 'short', day: 'numeric', year: 'numeric' })}
          </strong>
          <button type="button" title="Later week" onClick={() => setAnchor(shift(anchor, 7))}>
            <ChevronRight size={17} />
          </button>
        </div>
        <div className="row">
          <button type="button" disabled={!keys.length} onClick={() => update({})}>
            Clear all
          </button>
          <button
            type="button"
            className="weekButton"
            disabled={unavailable === 7}
            onClick={() =>
              apply(
                Object.fromEntries(
                  rows.map((r) => [r.key, Array.from(new Set([...r.selected, ...r.ready]))]),
                ),
              )
            }
          >
            Select entire week
          </button>
        </div>
      </div>
      <p>
        Select a date for all ready destinations, or pick individual boxes. Week selection skips
        anything incomplete or already published.
      </p>
      <div className="matrix">
        <div className="batchRow">
          <small>{zoneName(settings.zone)}</small>
          {platforms.map((name, i) => (
            <span key={name}>
              <PlatformIcon index={i} />
              <small>{name}</small>
            </span>
          ))}
        </div>
        {rows.map(({ key, day, items, ready, selected }) => (
          <div key={key} className="batchRow" data-picked={!!selected.length}>
            <label className="row">
              <input
                type="checkbox"
                aria-label={`Select ${dateLabel(key, { weekday: 'long', month: 'long', day: 'numeric' })}`}
                disabled={!ready.length && !selected.length}
                checked={selected.length > 0}
                ref={(node) => {
                  if (node)
                    node.indeterminate =
                      selected.length > 0 && ready.some((name) => !selected.includes(name))
                }}
                onChange={() => apply({ [key]: selected.length ? [] : ready })}
              />
              <span>
                <strong>
                  {dateLabel(key, { weekday: 'short', month: 'short', day: 'numeric' })}
                </strong>
                <small title={day?.title}>
                  {day?.title || (day ? 'Untitled draft' : 'No entry')}
                </small>
              </span>
            </label>
            {platforms.map((name, i) => {
              const o = items[i]
              const label = `${dateLabel(key, { weekday: 'long', month: 'long', day: 'numeric' })} · ${name}`
              if (!o || o.missing.length)
                return (
                  <span
                    key={name}
                    title={o ? `Needs ${o.missing.join(', ')}` : 'No entry'}
                    role="img"
                    aria-label={`${label} unavailable`}
                  >
                    <Minus size={14} />
                  </span>
                )
              const checked = selected.includes(name)
              return (
                <label
                  key={name}
                  title={o.done ? 'Published by staff · Select to include again' : name}
                >
                  <input
                    type="checkbox"
                    aria-label={label}
                    checked={checked}
                    onChange={() =>
                      apply({
                        [key]: checked ? selected.filter((n) => n !== name) : [...selected, name],
                      })
                    }
                  />
                  {o.done && !checked && <Check size={14} />}
                </label>
              )
            })}
          </div>
        ))}
      </div>
      {needs.size > 0 && (
        <details className="needsBox">
          <summary>
            {needs.size} {needs.size === 1 ? 'thing' : 'things'} missing this week · Show
          </summary>
          <ul className="needsList">
            {[...needs].map(([item, list]) => (
              <li key={item} className="need">
                <Minus size={13} />
                <span>
                  <b>{item}</b> missing · {list.join(', ')}
                </span>
              </li>
            ))}
          </ul>
        </details>
      )}
      <div className="chosen">
        {keys.length ? (
          keys.map((key) => (
            <button
              type="button"
              key={key}
              title={`Remove ${key}`}
              onClick={() => apply({ [key]: [] })}
            >
              {compact(key)} · {selection[key]?.length}{' '}
              {selection[key]?.length === 1 ? 'post' : 'posts'}
              <X size={12} />
            </button>
          ))
        ) : (
          <small>No dates selected</small>
        )}
      </div>
      <small>
        {keys.length} {keys.length === 1 ? 'date' : 'dates'} selected · This week: {full}{' '}
        {full === 1 ? 'date' : 'dates'} fully ready, {partly} partly ready
      </small>
    </fieldset>
  )
}
