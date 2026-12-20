import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  CalendarCheck2,
  Check,
  CheckCheck,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleCheck,
  CircleHelp,
  Clock3,
  CloudOff,
  Copy,
  FileText,
  FolderOpen,
  FolderOutput,
  Keyboard,
  Link2,
  ListChecks,
  LoaderCircle,
  Maximize2,
  MessageCircle,
  PanelsTopLeft,
  Image as Picture,
  Play,
  Plus,
  Share2,
  SlidersHorizontal,
  Sparkles,
  ThumbsUp,
  Video,
  X,
} from 'lucide-react'
import { type ReactNode, useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { Mark, PlatformIcon } from './art.js'
import { Batch, type Selection } from './batch.js'
import {
  type Asset,
  approve,
  blank,
  type Day,
  dateLabel,
  limits,
  type Output,
  outputs,
  platforms,
  type Slot,
  settle,
  shift,
  smsLimit,
  titleLimit,
  week,
  youtubeLink,
} from './day.js'
import { friendly, when, zoneName, zoneShort } from './format.js'
import './style.css'
import type {} from './preload.js'
import { type Page, PageLinks, Publishing } from './publishing.js'

const api = window.studio

/** Claude title ideas from the pasted transcript, and the D6 approval of the exact title. */
function Titles({
  day,
  change,
  fail,
}: {
  day: Day
  change: (patch: Partial<Day>) => void
  fail: (e: unknown) => void
}) {
  const [busy, setBusy] = useState(false)
  const title = day.title.trim()
  const approved = Boolean(day.approved && day.approved.title === title)
  async function suggest(refresh: boolean) {
    setBusy(true)
    try {
      change({ suggestions: await api.titles(day.transcript, refresh) })
    } catch (e) {
      fail(e)
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="titles">
      <div className="row between">
        <span className="row">
          {approved ? (
            <>
              <CircleCheck size={16} className="titleOk" /> Title approved
            </>
          ) : title ? (
            'Title not approved yet'
          ) : (
            'Write a title, or get ideas from the transcript'
          )}
        </span>
        <button
          type="button"
          disabled={!title || approved}
          onClick={() => {
            try {
              change(approve(day))
            } catch (e) {
              fail(e)
            }
          }}
        >
          <Check size={16} /> Approve title
        </button>
      </div>
      <details>
        <summary>
          <span className="row">
            <Sparkles size={16} />
            Title ideas from the transcript
          </span>
          <ChevronDown size={16} />
        </summary>
        <label className="field" htmlFor="transcript">
          <span>Transcript</span>
          <textarea
            id="transcript"
            rows={4}
            value={day.transcript}
            placeholder="Paste the episode transcript"
            onChange={(e) => change({ transcript: e.target.value })}
          />
        </label>
        <div className="row">
          <button
            type="button"
            disabled={busy || !day.transcript.trim()}
            onClick={() => suggest(day.suggestions.length > 0)}
          >
            {busy ? <LoaderCircle size={16} className="spin" /> : <Sparkles size={16} />}
            {day.suggestions.length ? 'New ideas' : 'Suggest titles'}
          </button>
        </div>
        {day.suggestions.length > 0 && (
          <ul className="suggestions">
            {day.suggestions.map((s) => (
              <li key={s}>
                <button
                  type="button"
                  aria-pressed={s === title}
                  onClick={() => change({ title: s })}
                >
                  {s}
                </button>
              </li>
            ))}
          </ul>
        )}
      </details>
    </div>
  )
}
type Data = Awaited<ReturnType<typeof api.load>>
type Sent = { folder: string; count: number; request: Selection }
const tabs = ['Details', 'Devotional', 'Links & timing']
const slotLabel = { video: 'Vertical video', thumbnail: 'Email thumbnail', photo: 'Verse photo' }
const fileUrl = (id: string) => `asset://${id}/media`
const shortNames = ['Shorts', 'Spotify', 'Wistia', 'Vista', 'Rock app', 'Email']
const shortcuts = [
  ['⌘ ←  /  ⌘ →', 'Previous or next day'],
  ['⌘ E', 'Staff handoff'],
  ['⌘ ⇧ C', 'Copy the message shown in the preview'],
  ['← →', 'Move between Details, Devotional and Links & timing'],
  ['⌘ /', 'Show these shortcuts'],
]
// One line on what still stops a destination; the Short's link only exists after it goes live.
const needText = (missing: string[]) =>
  missing.length === 1 && missing[0] === 'YouTube link'
    ? 'Waiting on the Short’s link'
    : `Needs ${missing.join(', ')}`
// Short, factual steps for whoever posts each destination by hand.
const guides = [
  [
    'Open YouTube Studio and upload the vertical video.',
    'Paste the title and message, then schedule it for the publish time.',
    'Once it is live, copy its link into Links & timing for Email & SMS.',
  ],
  [
    'Open Spotify for Creators and start a new video episode.',
    'Upload the vertical video, paste the title and description, and schedule it.',
  ],
  [
    'Upload the video to the Daily Life folder in Wistia, using the name shown.',
    'After Rock syncs it, put that name in Links & timing for the Spotlight section.',
  ],
  [
    'Create one Vista Social post for Instagram and Facebook.',
    'Attach the vertical video, paste the caption and schedule it for the publish time.',
  ],
  [
    'In Rock, add a Daily Experience item for this date.',
    'Reflection holds the prayer, Vista the verse and photo, Spotlight the Wistia video.',
  ],
  [
    'In Rock, add a Daily Life email item for this date and keep it as a draft.',
    'Paste the message, attach the email thumbnail and add the YouTube link. SMS mirrors it.',
  ],
]
const minutes = (seconds: number) =>
  Number.isFinite(seconds)
    ? `${Math.floor(seconds / 60)}:${String(Math.round(seconds % 60)).padStart(2, '0')}`
    : ''
function Media({
  day,
  slot,
  change,
  fail,
}: {
  day: Day
  slot: Slot
  change: (patch: Partial<Day>) => void
  fail: (e: unknown) => void
}) {
  const [over, hover] = useState(false)
  const [removed, setRemoved] = useState<Asset | null>(null)
  const [meta, setMeta] = useState({ text: '', warn: false })
  useEffect(() => {
    if (!removed) return
    const timer = setTimeout(() => setRemoved(null), 5000)
    return () => clearTimeout(timer)
  }, [removed])
  const file = day[slot]
  async function pick(drop?: File) {
    try {
      const result = await api.attach(slot, drop)
      if (result) change({ [slot]: result })
    } catch (e) {
      fail(e)
    }
  }
  return (
    <div className={`media ${over ? 'over' : ''}${file ? ' attached' : ''}`}>
      <button
        type="button"
        onDragOver={(e) => {
          e.preventDefault()
          hover(true)
        }}
        onDragLeave={() => hover(false)}
        onDrop={(e) => {
          e.preventDefault()
          hover(false)
          if (e.dataTransfer.files[0]) pick(e.dataTransfer.files[0])
        }}
        onClick={() => pick()}
      >
        <span className="tile">
          {file?.offline ? (
            <CloudOff />
          ) : file && slot === 'video' ? (
            <video
              src={fileUrl(file.id)}
              muted
              preload="metadata"
              onLoadedMetadata={(e) => {
                const v = e.currentTarget
                const shape =
                  v.videoHeight > v.videoWidth
                    ? 'Vertical'
                    : v.videoHeight === v.videoWidth
                      ? 'Square'
                      : 'Horizontal'
                setMeta({
                  text: [minutes(v.duration), shape].filter(Boolean).join(' · '),
                  warn: shape !== 'Vertical',
                })
              }}
            />
          ) : file ? (
            <img src={fileUrl(file.id)} alt="" />
          ) : slot === 'video' ? (
            <Video />
          ) : (
            <Picture />
          )}
        </span>
        <strong>{slotLabel[slot]}</strong>
        <small title={file?.name}>
          {file?.offline ? 'Reattach missing file' : (file?.name ?? 'Drop or browse')}
        </small>
        {file && !file.offline && meta.text && (
          <small className={meta.warn ? 'warn' : undefined}>
            {meta.text}
            {meta.warn && ' · Shorts need vertical video'}
          </small>
        )}
        {!file && <Plus size={16} />}
      </button>
      {file && (
        <div className="tools">
          <button
            type="button"
            title="Reveal in Finder"
            aria-label={`Reveal ${slotLabel[slot]} in Finder`}
            onClick={() => api.reveal(file.id).catch(fail)}
          >
            <FolderOpen size={16} />
          </button>
          <button
            type="button"
            title="Remove attachment"
            aria-label={`Remove ${slotLabel[slot]}`}
            onClick={() => {
              setRemoved(file)
              change({ [slot]: undefined })
            }}
          >
            <X size={16} />
          </button>
        </div>
      )}
      {!file && removed && (
        <div className="tools" role="status">
          <button
            type="button"
            className="undo"
            onClick={() => {
              change({ [slot]: removed })
              setRemoved(null)
            }}
          >
            Removed · Undo
          </button>
        </div>
      )}
    </div>
  )
}
function CopyButton({ value, label, hint }: { value: string; label: string; hint?: string }) {
  const [copied, set] = useState(false)
  return (
    <button
      type="button"
      className="copy"
      disabled={!value}
      title={hint}
      onClick={() => {
        api.copy(value).then(() => {
          set(true)
          setTimeout(() => set(false), 1500)
        })
      }}
    >
      {copied ? <Check size={15} /> : <Copy size={15} />}
      {copied ? 'Copied' : label}
    </button>
  )
}
function Steps({ index, name }: { index: number; name: string }) {
  return (
    <ol className="steps" id="steps" aria-label={`How to post to ${name}`}>
      {(guides[index] ?? []).map((step) => (
        <li key={step}>{step}</li>
      ))}
    </ol>
  )
}
function Preview({
  day,
  o,
  index,
  series,
}: {
  day: Day
  o: Output
  index: number
  series: string
}) {
  const slot = o.files[0]
  const file = slot && day[slot]
  const vertical = slot === 'video'
  const [error, setError] = useState(false)
  const [playing, setPlaying] = useState(false)
  const video = useRef<HTMLVideoElement>(null)
  const empty = !file || file.offline || error
  const sms = [o.sms, day.youtube.trim()].filter(Boolean).join('\n\n')
  return (
    <div className="previewContent enter">
      {index === 1 ? (
        <div className="spotify">
          <span className="art">
            {empty ? <Mark /> : <video src={fileUrl(file.id)} muted preload="metadata" />}
          </span>
          <span className="meta">
            <small className="spotSub">{series}</small>
            <strong>{o.heading || 'Your episode title'}</strong>
            <small className="spotSub">
              Video episode · {dateLabel(day.date, { month: 'short', day: 'numeric' })}
            </small>
          </span>
          <span className="spotPlay" aria-hidden="true">
            <Play size={18} />
          </span>
        </div>
      ) : (
        <div className={vertical ? 'portrait' : 'wide'} data-empty={empty}>
          {empty ? (
            <span className="placeholder">
              {vertical ? <Video size={22} /> : <Picture size={22} />}
              {file?.offline
                ? 'File unavailable · Reattach it'
                : error
                  ? 'Preview unavailable · Check in Finder'
                  : vertical
                    ? 'Add a vertical video'
                    : `Add a ${slot === 'photo' ? 'verse photo' : 'email thumbnail'}`}
            </span>
          ) : vertical ? (
            <>
              <video
                ref={video}
                src={fileUrl(file.id)}
                playsInline
                onPlay={() => setPlaying(true)}
                onPause={() => setPlaying(false)}
                onEnded={() => setPlaying(false)}
                onError={() => setError(true)}
              >
                <track kind="captions" />
              </video>
              <button
                type="button"
                className="play"
                aria-label={playing ? 'Pause preview' : 'Play preview'}
                onClick={() => {
                  const v = video.current
                  if (v?.paused) v.play().catch(() => setError(true))
                  else v?.pause()
                }}
              >
                {!playing && <Play size={22} />}
              </button>
            </>
          ) : (
            <img src={fileUrl(file.id)} alt={file.name} onError={() => setError(true)} />
          )}
          {index === 4 && (
            <div className="verse">
              {day.scripture}
              <small>{day.passage}</small>
            </div>
          )}
          {vertical && !playing && (
            <div className="overlay">
              {index === 0 && (
                <div className="actions">
                  <ThumbsUp />
                  <MessageCircle />
                  <Share2 />
                </div>
              )}
              <div className="account">
                <span>
                  <Mark />
                </span>
                {series}
              </div>
              <strong>{o.heading || 'Your episode title'}</strong>
              <div>{index === 0 ? '#Shorts' : o.name}</div>
            </div>
          )}
        </div>
      )}
      <div className="copytext">
        <b>{o.heading || 'Untitled episode'}</b>
        <p>{o.body || 'Add a description to preview your copy.'}</p>
        {index === 5 ? (
          <>
            <dl className="facts">
              <div className="fact">
                <dt>Sends as</dt>
                <dd>
                  Rock draft · {o.sms === o.body ? 'SMS mirrors the email' : 'SMS has its own text'}
                </dd>
              </div>
              <div className="fact">
                <dt>YouTube link</dt>
                <dd>{day.youtube.trim() || 'Waiting on the Short'}</dd>
              </div>
            </dl>
            <div className="sms">
              <small data-over={sms.length > smsLimit}>
                SMS · {sms.length}/{smsLimit}
                {sms.length > smsLimit && ` · sends as ${Math.ceil(sms.length / 153)} texts`}
              </small>
              <p className="bubble">{sms || 'The text message is empty.'}</p>
            </div>
          </>
        ) : (
          <small>{o.action}</small>
        )}
      </div>
      <div className="row copyActions">
        <CopyButton value={o.heading} label="Copy title" />
        <CopyButton
          value={index !== 2 && !day.description.trim() ? '' : o.body}
          label={index === 2 ? 'Copy folder' : 'Copy message'}
          hint={index === 2 ? undefined : 'Copy message (⌘⇧C)'}
        />
        <button
          type="button"
          className="copy"
          title={`Open ${o.name} in browser`}
          aria-label={`Open ${o.name} in browser`}
          onClick={() => api.visit(index)}
        >
          <ArrowUpRight size={16} />
        </button>
      </div>
    </div>
  )
}
function Studio({ initial }: { initial: Data }) {
  const { settings } = initial
  const zone = zoneName(settings.zone)
  const [page, open] = useState<Page>('Planner')
  const today = new Intl.DateTimeFormat('sv-SE', { timeZone: settings.zone }).format(new Date())
  const [date, select] = useState(initial.last ?? today)
  const [days, setDays] = useState(initial.days)
  const latest = useRef(days)
  const [tab, setTab] = useState(0),
    [index, setIndex] = useState(0)
  const [saving, setSaving] = useState('Saved locally')
  const [flash, setFlash] = useState('')
  const [error, setError] = useState('')
  const [modal, show] = useState<'handoff' | 'preview' | 'keys' | null>(null)
  const [overview, showOverview] = useState(false)
  const [batch, setBatch] = useState(false)
  const [choices, setChoices] = useState<Selection>({})
  const [selection, choose] = useState<string[]>([])
  const [intro, setIntro] = useState(() => localStorage.getItem('airfold.intro') !== 'done')
  const [help, setHelp] = useState(false)
  const [introOpen, setIntroOpen] = useState(true)
  const [undo, setUndo] = useState<Partial<Day> | null>(null)
  useEffect(() => {
    if (!undo) return
    const timer = setTimeout(() => setUndo(null), 8000)
    return () => clearTimeout(timer)
  }, [undo])
  const request = batch ? choices : { [date]: selection }
  const count = Object.values(request).flat().length
  const [busy, setBusy] = useState(false),
    [exported, success] = useState<Sent | false>(false)
  const [folder, setFolder] = useState<string>()
  const dialog = useRef<HTMLDialogElement>(null)
  const panel = useRef<HTMLElement>(null)
  const calendar = useRef<HTMLInputElement>(null)
  const day = days[date] ?? blank(date, settings)
  const list = outputs(day, settings)
  const o = list[index] as Output
  const dates = week(date)
  const progress = dates.map((key) => {
    const entry = days[key]
    const all = entry ? outputs(entry, settings) : []
    return {
      key,
      entry,
      ready: all.filter((x) => !x.missing.length).length,
      done: all.filter((x) => x.done).length,
    }
  })
  const maxOutputs = dates.length * platforms.length
  const totalReady = progress.reduce((sum, item) => sum + item.ready, 0)
  const totalDone = progress.reduce((sum, item) => sum + item.done, 0)
  const daysReady = progress.filter((item) => item.ready === platforms.length).length
  const ready = list.filter((x) => !x.missing.length)
  const waiting = ready.filter((x) => !x.done).length
  const confirmed = list.filter((item) => item.done).length
  const [titleCount, , smsCount] = limits(day, settings)
  const previous = days[shift(date, -1)]
  const fail = (e: unknown) => setError(friendly(e))
  const previousDay = previous ? dateLabel(previous.date, { weekday: 'long' }) : ''
  const previousTimes = previous
    ? ([0, 1, 3] as const)
        .map(
          (i) => `${shortNames[i]} ${when(previous.times[platforms[i]], settings.zone, 'no time')}`,
        )
        .join(' · ')
    : ''
  const sameAsPrevious =
    !!previous &&
    JSON.stringify(previous.times) === JSON.stringify(day.times) &&
    previous.emailFooter === day.emailFooter &&
    previous.footerOff === day.footerOff
  const pending = useRef(0)
  const unsaved = useRef(new Set<string>())
  useEffect(() => {
    function closing(e: BeforeUnloadEvent) {
      if (pending.current || unsaved.current.size || busy) {
        e.preventDefault()
        e.returnValue = false
      }
    }
    window.addEventListener('beforeunload', closing)
    return () => window.removeEventListener('beforeunload', closing)
  }, [busy])
  useEffect(() => {
    if (!flash) return
    const timer = setTimeout(() => setFlash(''), 1600)
    return () => clearTimeout(timer)
  }, [flash])
  function persist(next: Day) {
    latest.current = { ...latest.current, [next.date]: next }
    setDays(latest.current)
    setSaving('Saving…')
    pending.current++
    api
      .save(next)
      .then(() => unsaved.current.delete(next.date))
      .catch((e) => {
        unsaved.current.add(next.date)
        fail(e)
      })
      .finally(() => {
        if (!--pending.current) setSaving(unsaved.current.size ? 'Save failed' : 'Saved locally')
      })
  }
  function change(patch: Partial<Day>) {
    // D6: any edit away from the approved title clears the approval for good.
    persist(settle({ ...(latest.current[date] ?? day), ...patch }))
  }
  // Records what each export contained, so staff can only mark published what they exported.
  function stamp(sent: Selection) {
    for (const [key, names] of Object.entries(sent)) {
      const entry = latest.current[key]
      if (!entry) continue
      const signatures = outputs(entry, settings)
        .filter((item) => names.includes(item.name))
        .map((item) => [item.name, item.signature])
      persist({ ...entry, exported: { ...entry.exported, ...Object.fromEntries(signatures) } })
    }
  }
  // Marks everything the last export contained as posted, for when staff post a whole batch.
  function publishAll(sent: Selection) {
    for (const [key, names] of Object.entries(sent)) {
      const entry = latest.current[key]
      if (!entry) continue
      const marks = outputs(entry, settings)
        .filter((item) => names.includes(item.name) && item.exported)
        .map((item) => [item.name, item.signature])
      if (marks.length)
        persist({ ...entry, completed: { ...entry.completed, ...Object.fromEntries(marks) } })
    }
  }
  // Each tab's fields feed one destination most, so the preview follows the tab.
  function pickTab(next: number) {
    if (next === tab) return
    setTab(next)
    setIndex([0, 4, 5][next] ?? 0)
    setIntroOpen(false)
  }
  function go(next: string) {
    if (!/^\d{4}-\d\d-\d\d$/.test(next) || next < '1001-01-01' || next > '9998-12-31') return
    panel.current?.scrollTo(0, 0)
    setUndo(null)
    select(next)
    api.select(next).catch(fail)
  }
  function handoff() {
    success(false)
    setBatch(false)
    choose(ready.filter((x) => !x.done).map((x) => x.name))
    setChoices({})
    api.exportFolder().then(setFolder).catch(fail)
    show('handoff')
  }
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (!e.metaKey || (modal && e.key !== '/')) return
      const typing = e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement
      const key = e.key.toLowerCase()
      if (page === 'Planner' && !typing && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
        e.preventDefault()
        go(shift(date, e.key === 'ArrowLeft' ? -1 : 1))
      } else if (e.key === '/') {
        e.preventDefault()
        show(modal === 'keys' ? null : 'keys')
      } else if (key === 'e' && !e.shiftKey) {
        e.preventDefault()
        handoff()
      } else if (
        page === 'Planner' &&
        key === 'c' &&
        e.shiftKey &&
        o.body &&
        day.description.trim()
      ) {
        e.preventDefault()
        api
          .copy(o.body)
          .then(() => setFlash(`Copied ${o.name} message`))
          .catch(fail)
      }
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  })
  useEffect(() => {
    if (modal) dialog.current?.showModal()
    else dialog.current?.close()
  }, [modal])
  function field(
    key:
      | 'title'
      | 'description'
      | 'tags'
      | 'caption'
      | 'prayer'
      | 'passage'
      | 'scripture'
      | 'credit'
      | 'youtube'
      | 'wistia',
    label: string,
    placeholder: string,
    rows = 0,
    note?: ReactNode,
  ) {
    const props = {
      value: day[key],
      placeholder,
      onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
        change({ [key]: e.target.value }),
    }
    return (
      <label className="field" htmlFor={key}>
        <span>
          {label}
          {note}
        </span>
        {rows ? <textarea id={key} {...props} rows={rows} /> : <input id={key} {...props} />}
      </label>
    )
  }
  const media = (slot: Slot) => (
    <Media key={date + slot} day={day} slot={slot} change={change} fail={fail} />
  )
  const preview = (
    <Preview
      series={settings.series}
      key={date + index + day.video?.id + day.photo?.id + day.thumbnail?.id}
      day={day}
      o={o}
      index={index}
    />
  )
  async function send() {
    setBusy(true)
    try {
      const done = await api.export(request)
      if (done) stamp(request)
      success(done && { ...done, request })
      api.exportFolder().then(setFolder).catch(fail)
    } catch (e) {
      fail(e)
    } finally {
      setBusy(false)
    }
  }
  const alert = error && (
    <div className="alert" role="alert">
      {error}
      <button
        type="button"
        onClick={() => {
          setError('')
          if (unsaved.current.has(date)) change({})
        }}
      >
        {unsaved.current.has(date) ? 'Retry' : 'Dismiss'}
      </button>
    </div>
  )
  // Items in the last export that staff have not been marked as posting yet.
  const unpublished = exported
    ? Object.entries(exported.request).reduce((sum, [key, names]) => {
        const entry = days[key]
        if (!entry) return sum
        return (
          sum +
          outputs(entry, settings).filter(
            (item) => names.includes(item.name) && item.exported && !item.done,
          ).length
        )
      }, 0)
    : 0
  const heading = dateLabel(date, {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    ...(date.slice(0, 4) === today.slice(0, 4) ? {} : { year: 'numeric' }),
  })
  const rail = (
    <aside>
      <div className="row between railHeading">
        <h2>Week planner</h2>
        <div className="row jump">
          <button
            type="button"
            className="today"
            onClick={() => {
              go(today)
              open('Planner')
            }}
          >
            Today
          </button>
          <button
            type="button"
            className="today"
            onClick={() => {
              go(shift(today, 1))
              open('Planner')
            }}
          >
            Tomorrow
          </button>
        </div>
      </div>
      <div className="row between range">
        <strong>
          {dateLabel(dates[0] ?? date, { month: 'short', day: 'numeric' })} –{' '}
          {dateLabel(dates[6] ?? date, { month: 'short', day: 'numeric', year: 'numeric' })}
        </strong>
        <div className="row nav">
          <button type="button" title="Previous week" onClick={() => go(shift(date, -7))}>
            <ChevronLeft />
          </button>
          <button type="button" title="Next week" onClick={() => go(shift(date, 7))}>
            <ChevronRight />
          </button>
        </div>
      </div>
      <nav aria-label="Days this week">
        {progress.map(({ key: d, entry, ready: count, done }) => {
          const state =
            entry && done === platforms.length
              ? 'published'
              : count === platforms.length
                ? 'ready'
                : entry
                  ? 'partial'
                  : 'empty'
          const label = {
            published: 'All published',
            ready: 'All 6 posts ready',
            partial: `${count} of 6 posts ready`,
            empty: 'No entry',
          }[state]
          return (
            <button
              type="button"
              key={d}
              aria-current={d === date && page === 'Planner' ? 'date' : undefined}
              onClick={() => {
                go(d)
                open('Planner')
              }}
            >
              <span className="stamp">
                {dateLabel(d, { month: 'short' })}
                <b>{Number(d.slice(-2))}</b>
              </span>
              <span className="dayname">
                <strong>
                  {dateLabel(d, { weekday: 'long' })}
                  {d === today && <em>Today</em>}
                </strong>
                <small title={entry?.title}>
                  {entry?.title || (entry ? 'Untitled draft' : 'No entry')}
                </small>
              </span>
              <span className="dayState" data-state={state} title={label}>
                {state === 'published' ? (
                  <CheckCheck size={16} aria-hidden="true" />
                ) : state === 'ready' ? (
                  <CircleCheck size={16} aria-hidden="true" />
                ) : state === 'partial' ? (
                  <span aria-hidden="true">{count}/6</span>
                ) : null}
                <span className="sr">{label}</span>
              </span>
            </button>
          )
        })}
      </nav>
      <div className="weekStats">
        <div className="row between">
          <span className="row">
            <CalendarCheck2 size={16} />
            Week
          </span>
          <b data-zero={!daysReady}>{daysReady}/7 days ready</b>
        </div>
        <div className="meter">
          {progress.map((r) => (
            <span
              key={r.key}
              title={`${dateLabel(r.key, { weekday: 'short', month: 'short', day: 'numeric' })} · ${r.ready} of 6 posts ready`}
            >
              <span style={{ width: `${(100 * r.ready) / 6}%` }} />
            </span>
          ))}
        </div>
        <div className="row between">
          <small>
            {totalReady}/{maxOutputs} posts ready
          </small>
          <small>{totalDone} published</small>
        </div>
      </div>
    </aside>
  )
  return (
    <>
      <header>
        <div className="logo">
          <img src="airfold.png" width="48" alt="" />
          Airfold
        </div>
        <div className="workspace row">
          <span className="row">
            <Mark />
            {settings.series}
          </span>
          <small className="church">LCBC Church</small>
        </div>
        <PageLinks page={page} open={open} />
        <span
          className="simBadge"
          title="Practice mode: nothing is published from Airfold. Staff post from the handoff."
        >
          <span>
            Practice<span className="long"> mode</span>
          </span>
        </span>
        <button
          type="button"
          className="keys"
          title="Keyboard shortcuts (⌘/)"
          aria-label="Keyboard shortcuts"
          onClick={() => show('keys')}
        >
          <Keyboard size={17} />
        </button>
        <span className="save" aria-live="polite">
          {flash ? (
            <>
              <Check size={17} />
              {flash}
            </>
          ) : saving === 'Saved locally' ? (
            <>
              <CheckCheck size={17} />
              {saving}
            </>
          ) : (
            saving
          )}
        </span>
        <button
          type="button"
          className={waiting ? 'primary' : 'primary quiet'}
          title="Staff handoff (⌘E)"
          aria-label={`Staff handoff, ${waiting} waiting`}
          onClick={handoff}
        >
          <FolderOutput size={17} />
          Staff handoff
          <span className="count" aria-hidden="true">
            {waiting}
          </span>
        </button>
      </header>
      {page !== 'Planner' ? (
        <Publishing
          page={page}
          open={open}
          date={date}
          days={days}
          settings={settings}
          saved={saving === 'Saved locally'}
          rail={rail}
          handoff={handoff}
          edit={(key) => {
            go(key)
            open('Planner')
          }}
        />
      ) : (
        <main>
          {rail}
          <section className="editor">
            {!modal && alert}
            {intro && !Object.keys(days).length && (
              <details
                className="intro"
                open={introOpen}
                onToggle={(e) => setIntroOpen(e.currentTarget.open)}
              >
                <summary>
                  <h2>How a day works</h2>
                  <ChevronDown size={16} />
                </summary>
                <ol>
                  <li>
                    <b>Details</b> — the title, description, vertical video and email thumbnail.
                  </li>
                  <li>
                    <b>Devotional</b> — the passage, scripture, prayer and verse photo for Rock’s
                    Daily Experience.
                  </li>
                  <li>
                    <b>Links & timing</b> — the YouTube link, the Wistia video name and publish
                    times.
                  </li>
                  <li>
                    <b>Staff handoff</b> exports everything staff need. Mark each destination
                    published once it is posted.
                  </li>
                </ol>
                <div className="row between">
                  <small>
                    The preview follows the tab you’re on. Press ⌘/ for keyboard shortcuts.
                  </small>
                  <button
                    type="button"
                    className="inline"
                    onClick={() => {
                      localStorage.setItem('airfold.intro', 'done')
                      setIntro(false)
                    }}
                  >
                    Don’t show again
                  </button>
                </div>
              </details>
            )}
            <div className="editorHead">
              <div className="row between dayHeading">
                <h1 className="date">
                  <button
                    type="button"
                    title="Choose date"
                    onClick={() => calendar.current?.showPicker()}
                  >
                    {heading}
                    <ChevronDown />
                  </button>
                  <input
                    type="date"
                    aria-label="Choose date"
                    tabIndex={-1}
                    ref={calendar}
                    min="1001-01-01"
                    max="9998-12-31"
                    value={date}
                    onChange={(e) => go(e.target.value)}
                  />
                </h1>
                <span
                  className="status"
                  data-state={ready.length === 6 ? 'ready' : days[date] ? 'draft' : 'empty'}
                >
                  <i />
                  {ready.length === 6 ? 'Ready' : days[date] ? 'Draft' : 'Empty'}
                </span>
              </div>
              <div
                className="tabs"
                role="tablist"
                aria-label="Day sections"
                onKeyDown={(e) => {
                  const moves: Record<string, number> = {
                    ArrowRight: (tab + 1) % 3,
                    ArrowLeft: (tab + 2) % 3,
                    Home: 0,
                    End: 2,
                  }
                  const next = moves[e.key]
                  if (next === undefined) return
                  e.preventDefault()
                  pickTab(next)
                  document.getElementById(`tab-${next}`)?.focus()
                }}
              >
                {tabs.map((label, i) => {
                  const Icon = [FileText, BookOpen, Link2][i] ?? FileText
                  return (
                    <button
                      type="button"
                      role="tab"
                      id={`tab-${i}`}
                      aria-controls="tabpanel"
                      aria-selected={tab === i}
                      tabIndex={tab === i ? 0 : -1}
                      key={label}
                      onClick={() => pickTab(i)}
                    >
                      <Icon size={16} />
                      {label}
                    </button>
                  )
                })}
                <span style={{ transform: `translateX(${tab * 100}%)` }} />
              </div>
            </div>
            <div
              key={date + tab}
              id="tabpanel"
              aria-labelledby={`tab-${tab}`}
              className="form enter"
              role="tabpanel"
            >
              {tab === 0 ? (
                <>
                  {field(
                    'title',
                    'Episode title',
                    'Give this day a title',
                    0,
                    <small data-over={titleCount && titleCount.used > titleLimit}>
                      {titleCount?.used ?? 0}/{titleLimit}
                    </small>,
                  )}
                  <Titles key={date} day={day} change={change} fail={fail} />
                  {field(
                    'description',
                    'Description',
                    'Write a short introduction for today’s episode…',
                    5,
                    <small data-over={smsCount && smsCount.used > smsLimit}>
                      {day.description.length} characters ·{' '}
                      {(smsCount?.used ?? 0) <= smsLimit
                        ? `${smsLimit - (smsCount?.used ?? 0)} left for the text message`
                        : `text message ${(smsCount?.used ?? 0) - smsLimit} over`}
                    </small>,
                  )}
                  <div>
                    <div className="row between">
                      <h2 className="label">Media</h2>
                      <small>
                        {[day.video, day.thumbnail].filter((f) => f && !f.offline).length} of 2
                        attached
                      </small>
                    </div>
                    <div className="mediaGrid">
                      {media('video')}
                      {media('thumbnail')}
                    </div>
                  </div>
                  <details>
                    <summary>
                      <span className="row">
                        <SlidersHorizontal size={16} />
                        Platform overrides
                      </span>
                      <ChevronDown size={16} />
                    </summary>
                    {field('tags', 'YouTube tags', 'Separate tags with commas')}
                    {field(
                      'caption',
                      'Vista Social caption',
                      'Defaults to your description',
                      3,
                      <small>For Instagram and Facebook · 2,200 max</small>,
                    )}
                  </details>
                </>
              ) : tab === 1 ? (
                <>
                  {field('passage', 'Passage', 'e.g. Psalm 46:10')}
                  {field('scripture', 'Scripture', 'Text for the verse image', 3)}
                  {field(
                    'prayer',
                    'Prayer',
                    'Write today’s prayer…',
                    3,
                    <small>Shows as Reflection in Rock</small>,
                  )}
                  {media('photo')}
                  {field('credit', 'Photo credit', 'Photographer and source')}
                </>
              ) : (
                <>
                  {field(
                    'youtube',
                    'YouTube Short link',
                    'https://youtu.be/…',
                    0,
                    day.youtube.trim() && !youtubeLink(day.youtube.trim()) ? (
                      <small className="warn">
                        Not a YouTube link · paste the Short’s share link
                      </small>
                    ) : (
                      <small>Add once the Short is live · used in Email & SMS</small>
                    ),
                  )}
                  <label className="field" htmlFor="emailFooter">
                    <span>
                      Email & SMS footer
                      {day.footerOff || day.emailFooter.trim() ? (
                        <button
                          type="button"
                          className="inline"
                          onClick={() => change({ emailFooter: '', footerOff: false })}
                        >
                          {day.footerOff ? 'Use series default' : 'Reset to series default'}
                        </button>
                      ) : (
                        <span className="row">
                          <small>Series default</small>
                          <button
                            type="button"
                            className="inline"
                            onClick={() => change({ emailFooter: '', footerOff: true })}
                          >
                            No footer today
                          </button>
                        </span>
                      )}
                    </span>
                    <textarea
                      id="emailFooter"
                      rows={2}
                      placeholder="No footer today"
                      value={day.footerOff ? '' : day.emailFooter || settings.email}
                      onChange={(e) => {
                        const value = e.target.value
                        change(
                          value.trim()
                            ? {
                                footerOff: false,
                                emailFooter: value === settings.email ? '' : value,
                              }
                            : { footerOff: true, emailFooter: '' },
                        )
                      }}
                    />
                  </label>
                  {field(
                    'wistia',
                    'Wistia video name',
                    'e.g. app 270110',
                    0,
                    <small>The synced video for Daily Experience’s Spotlight</small>,
                  )}
                  <div>
                    <h2 className="label">Publish times · {zone}</h2>
                    {undo ? (
                      <div className="copyRow row between" role="status">
                        <small className="copyNote">Copied {previousDay}’s times and footer</small>
                        <button
                          type="button"
                          className="inline"
                          onClick={() => {
                            change(undo)
                            setUndo(null)
                          }}
                        >
                          Undo
                        </button>
                      </div>
                    ) : (
                      previous &&
                      !sameAsPrevious && (
                        <div className="copyRow row between">
                          <small className="copyNote">
                            {previousDay}: {previousTimes}
                          </small>
                          <button
                            type="button"
                            className="inline"
                            onClick={() => {
                              setUndo({
                                times: day.times,
                                emailFooter: day.emailFooter,
                                footerOff: day.footerOff,
                              })
                              change({
                                times: { ...previous.times },
                                emailFooter: previous.emailFooter,
                                footerOff: previous.footerOff,
                              })
                            }}
                          >
                            Use {previousDay}’s times and footer
                          </button>
                        </div>
                      )
                    )}
                  </div>
                  {([0, 1, 3] as const).map((i) => {
                    const name = platforms[i]
                    return (
                      <label key={name} className="time row">
                        <PlatformIcon index={i} />
                        {name}
                        <input
                          type="time"
                          value={day.times[name] ?? ''}
                          aria-label={`${name} publish time, ${zone}`}
                          onChange={(e) => {
                            const times = { ...day.times }
                            if (e.target.value) times[name] = e.target.value
                            else delete times[name]
                            change({ times })
                          }}
                        />
                        <small className="zone">{zoneShort(settings.zone)}</small>
                      </label>
                    )
                  })}
                </>
              )}
            </div>
            <footer>
              <button
                type="button"
                className="readiness"
                onClick={() => {
                  panel.current?.scrollTo(0, 0)
                  showOverview(true)
                }}
              >
                <ListChecks size={17} />
                <span>{ready.length} of 6 posts ready</span>
                <ChevronRight size={14} />
              </button>
              <div className="row dayNav">
                <button
                  type="button"
                  title="Previous day (⌘←)"
                  aria-label="Previous day"
                  onClick={() => go(shift(date, -1))}
                >
                  <ArrowLeft size={16} />
                </button>
                <button type="button" title="Next day (⌘→)" onClick={() => go(shift(date, 1))}>
                  Next day <ArrowRight size={16} />
                </button>
              </div>
            </footer>
          </section>
          <section ref={panel} className="preview">
            <div className="row between">
              <div className="viewMode row">
                <button
                  type="button"
                  aria-pressed={!overview}
                  onClick={() => {
                    panel.current?.scrollTo(0, 0)
                    showOverview(false)
                  }}
                >
                  <PanelsTopLeft size={16} />
                  Preview
                </button>
                <button
                  type="button"
                  aria-pressed={overview}
                  onClick={() => {
                    panel.current?.scrollTo(0, 0)
                    showOverview(true)
                  }}
                >
                  <ListChecks size={16} />
                  Overview
                </button>
              </div>
              {!overview && (
                <button
                  type="button"
                  title="Expand preview"
                  aria-label="Expand preview"
                  onClick={() => show('preview')}
                >
                  <Maximize2 size={17} />
                </button>
              )}
            </div>
            {overview ? (
              <div className="overview enter">
                <h2>Daily schedule</h2>
                <p>
                  {dateLabel(date)} · {zone}
                </p>
                <div className="totals">
                  {[
                    [ready.filter((item) => !item.done).length, 'To hand off'],
                    [list.filter((item) => !item.done && item.missing.length).length, 'Needs work'],
                    [confirmed, 'Published'],
                  ].map(([num, label]) => (
                    <div key={label}>
                      <b>{num}</b>
                      <small>{label}</small>
                    </div>
                  ))}
                </div>
                {list.map((item, i) => (
                  <button
                    key={item.name}
                    type="button"
                    onClick={() => {
                      panel.current?.scrollTo(0, 0)
                      setIndex(i)
                      showOverview(false)
                    }}
                  >
                    <PlatformIcon index={i} />
                    <span>
                      <strong>{item.name}</strong>
                      <small>
                        {item.done
                          ? 'Published'
                          : item.missing.length
                            ? needText(item.missing)
                            : item.exported
                              ? 'Exported · Mark published once posted'
                              : 'Ready for handoff'}
                      </small>
                    </span>
                    <b>{when(day.times[item.name], settings.zone)}</b>
                    <ChevronRight size={14} />
                  </button>
                ))}
              </div>
            ) : (
              <>
                <div className="platforms">
                  {platforms.map((name, i) => (
                    <button
                      type="button"
                      title={name}
                      aria-label={name}
                      key={name}
                      aria-pressed={index === i}
                      onClick={() => {
                        panel.current?.scrollTo(0, 0)
                        setIndex(i)
                      }}
                    >
                      <PlatformIcon index={i} />
                      <span>{shortNames[i]}</span>
                    </button>
                  ))}
                </div>
                <div className="row between platformName">
                  <span className="row">
                    <strong>{o.name}</strong>
                    <button
                      type="button"
                      className="help"
                      aria-expanded={help}
                      aria-controls="steps"
                      title={help ? 'Hide posting steps' : `How to post to ${o.name}`}
                      aria-label={`How to post to ${o.name}`}
                      onClick={() => setHelp(!help)}
                    >
                      <CircleHelp size={16} />
                    </button>
                  </span>
                  <small>
                    <Clock3 size={13} />
                    {when(day.times[o.name], settings.zone)}
                  </small>
                </div>
                {help && <Steps index={index} name={o.name} />}
                {preview}
                <div className="needs">
                  {o.missing.length
                    ? needText(o.missing)
                    : o.done
                      ? 'Published by staff'
                      : o.exported
                        ? 'Exported · Mark published once posted'
                        : 'Ready for handoff'}
                </div>
              </>
            )}
          </section>
        </main>
      )}
      <dialog
        className={modal === 'handoff' ? 'handoff' : undefined}
        ref={dialog}
        onCancel={(e) => {
          if (busy) e.preventDefault()
          else show(null)
        }}
      >
        <div className="row between">
          <h2>
            {modal === 'preview'
              ? o.name
              : modal === 'keys'
                ? 'Keyboard shortcuts'
                : 'Staff handoff'}
          </h2>
          <button type="button" disabled={busy} title="Close" onClick={() => show(null)}>
            <X />
          </button>
        </div>
        {alert}
        {modal === 'preview' ? (
          preview
        ) : modal === 'keys' ? (
          <dl className="shortcuts">
            {shortcuts.map(([keys, what]) => (
              <div key={keys} className="shortcut">
                <dt>
                  <kbd>{keys}</kbd>
                </dt>
                <dd>{what}</dd>
              </div>
            ))}
          </dl>
        ) : (
          <>
            <div className="scope row">
              <button
                type="button"
                disabled={busy}
                aria-pressed={!batch}
                onClick={() => {
                  setBatch(false)
                  success(false)
                }}
              >
                Current date
              </button>
              <button
                type="button"
                disabled={busy}
                aria-pressed={batch}
                onClick={() => {
                  setBatch(true)
                  success(false)
                }}
              >
                Multiple dates
              </button>
            </div>
            <div className="dialogBody">
              {batch ? (
                <Batch
                  date={date}
                  days={days}
                  settings={settings}
                  selection={choices}
                  busy={busy}
                  update={(next) => {
                    success(false)
                    setChoices(next)
                  }}
                />
              ) : (
                <>
                  <p>
                    {dateLabel(date)} · {zone}
                  </p>
                  <p>
                    Export writes copy, media and a checklist to a folder on this Mac. Mark each
                    destination published once staff have posted it.
                  </p>
                  {list.map((item, i) => (
                    <div key={item.name} className="option row">
                      <label className="row">
                        <input
                          type="checkbox"
                          disabled={busy || !!item.missing.length}
                          checked={selection.includes(item.name)}
                          onChange={(e) => {
                            success(false)
                            choose(
                              e.target.checked
                                ? [...selection, item.name]
                                : selection.filter((n) => n !== item.name),
                            )
                          }}
                        />
                        <PlatformIcon index={i} />
                        <span>
                          <strong>{item.name}</strong>
                          <small>
                            {item.missing.length
                              ? needText(item.missing)
                              : item.done
                                ? 'Published'
                                : item.exported
                                  ? `Exported · ${when(day.times[item.name], settings.zone)}`
                                  : when(day.times[item.name], settings.zone, 'Ready')}
                          </small>
                        </span>
                      </label>
                      {item.missing.length ? (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => {
                            panel.current?.scrollTo(0, 0)
                            setIndex(i)
                            showOverview(false)
                            setTab(
                              item.missing.some(
                                (x) =>
                                  [
                                    'Title',
                                    'Description',
                                    'Caption',
                                    'Vertical video',
                                    'Email thumbnail',
                                  ].includes(x) || x.startsWith('Title under'),
                              )
                                ? 0
                                : item.missing.some((x) =>
                                      [
                                        'Publish time',
                                        'YouTube link',
                                        'Wistia video name',
                                      ].includes(x),
                                    )
                                  ? 2
                                  : 1,
                            )
                            open('Planner')
                            show(null)
                          }}
                        >
                          Edit
                        </button>
                      ) : !item.done && !item.exported ? (
                        <small className="later">Not exported yet</small>
                      ) : (
                        <button
                          type="button"
                          disabled={busy}
                          aria-pressed={item.done}
                          onClick={() =>
                            change({
                              completed: {
                                ...day.completed,
                                [item.name]: item.done ? undefined : item.signature,
                              },
                            })
                          }
                        >
                          {item.done ? (
                            <>
                              <Check size={15} />
                              Published
                            </>
                          ) : (
                            'Mark published'
                          )}
                        </button>
                      )}
                    </div>
                  ))}
                </>
              )}
            </div>
            <div className="dialogFoot">
              {exported ? (
                <div className="sent" role="status">
                  <CircleCheck size={20} />
                  <div className="sentText">
                    <strong>
                      Exported {exported.count} {exported.count === 1 ? 'item' : 'items'}
                    </strong>
                    <small>{exported.folder}</small>
                    <small>
                      {unpublished
                        ? 'Next: once staff have posted them, mark them published.'
                        : 'Everything in this export is marked published.'}
                    </small>
                  </div>
                  <button type="button" className="secondary" onClick={() => api.revealExport()}>
                    Show in Finder
                  </button>
                </div>
              ) : (
                <small className="destination row">
                  <FolderOpen size={15} />
                  {folder ? `Saves to ${folder}` : 'You’ll choose a folder the first time'}
                  <button
                    type="button"
                    className="inline"
                    disabled={busy}
                    onClick={() => api.chooseExportFolder().then((path) => path && setFolder(path))}
                  >
                    {folder ? 'Change' : 'Choose now'}
                  </button>
                </small>
              )}
              <div className="row dialogActions">
                {exported && (
                  <button
                    type="button"
                    className="secondary"
                    disabled={busy || !count || saving !== 'Saved locally'}
                    onClick={send}
                  >
                    <FolderOutput size={17} />
                    Export again ({count})
                  </button>
                )}
                {exported && unpublished ? (
                  <button
                    type="button"
                    className="primary export"
                    onClick={() => publishAll(exported.request)}
                  >
                    <CheckCheck size={18} />
                    Mark all published ({unpublished})
                  </button>
                ) : exported ? (
                  <button type="button" className="primary export" onClick={() => show(null)}>
                    Done
                  </button>
                ) : (
                  <button
                    type="button"
                    className="primary export"
                    disabled={busy || !count || saving !== 'Saved locally'}
                    onClick={send}
                  >
                    {busy ? (
                      <>
                        <LoaderCircle className="spin" />
                        Copying files…
                      </>
                    ) : (
                      <>
                        <FolderOutput size={18} />
                        Export selected ({count})
                      </>
                    )}
                  </button>
                )}
              </div>
            </div>
          </>
        )}
      </dialog>
    </>
  )
}
const root = createRoot(document.getElementById('root') as HTMLElement)
api
  .load()
  .then((data) => root.render(<Studio initial={data} />))
  .catch((e) => root.render(<p role="alert">{friendly(e)}</p>))
