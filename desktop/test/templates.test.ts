import Anthropic from '@anthropic-ai/sdk'
import { expect, it, vi } from 'vitest'
import example from '../examples/daily-life.series.json' with { type: 'json' }
import {
  approve,
  blank,
  chars,
  type Day,
  limits,
  outputs,
  preset,
  settle,
} from '../src/editor/day.js'
import { parseSeries } from '../src/engine/config.js'
import { getSetting, open, setSetting } from '../src/engine/db/index.js'
import { rockDailyPlan, rockEmailPlan } from '../src/engine/publishing/rock.js'
import {
  defaultTemplates,
  longDate,
  monthDayLong,
  monthDayShort,
  normalizeVerse,
  render,
  shortsDescription,
  texts,
  withFooter,
} from '../src/engine/templates.js'
import {
  cacheLimit,
  excerpt,
  suggestTitles,
  type TitleClient,
  titlePrompt,
} from '../src/engine/titles.js'

const series = parseSeries(example)
const settings = preset(series)
const footer = series.templates.youtube?.footer ?? ''
function day(patch: Partial<Day> = {}): Day {
  return {
    ...blank('2026-12-25', settings),
    title: 'Peace on earth?',
    description: 'God is with us. ',
    prayer: 'Lord, help me rest.',
    passage: 'Luke 2:14',
    scripture: 'Glory to God in the highest,\n  and on earth peace.',
    credit: 'Photo by Ana',
    photo: { id: '5b0c3f5e-8f3a-4c41-9a51-2d1f6b8f0c11', name: 'p.jpg', size: 10, offline: false },
    thumbnail: {
      id: '6c1d4a6f-9a4b-4d52-8b62-3e2a7c9a1d22',
      name: 't.jpg',
      size: 10,
      offline: false,
    },
    ...patch,
  }
}

// Golden cases from tests/test_rock_helpers.py and the legacy uploaders (guide Part 5 §A3-§A7).
it('formats dates like the legacy Rock helpers', () => {
  expect(monthDayShort('2026-05-01')).toBe('May 1')
  expect(monthDayShort('2026-12-25')).toBe('Dec 25')
  expect(monthDayLong('2026-05-01')).toBe('May 1')
  expect(`Daily Life ${longDate('2026-05-31')}`).toBe('Daily Life May 31, 2026')
  expect(`Daily Life ${longDate('2026-01-01')}`).toBe('Daily Life January 1, 2026')
})
it('normalizes the Vista verse like normalize_vista_content', () => {
  expect(normalizeVerse('Line one\n  line two\n\tline three', '')).toBe(
    'Line one line two line three',
  )
  expect(normalizeVerse('verse text', 'Acts 1:1')).toBe('verse text – Acts 1:1')
  expect(normalizeVerse('verse text – Acts 1:1', 'Acts 1:1')).toBe('verse text – Acts 1:1')
  for (const dash of ['-', '–', '—']) {
    const src = `text ${dash} Psalm 23:1`
    expect(normalizeVerse(src, 'Psalm 23:1')).toBe(src)
  }
  expect(normalizeVerse('', 'Psalm 1:1')).toBe('')
})
it('puts the footer under the text like compose_email_message', () => {
  const f = "Here is today's Daily Life:"
  const d =
    "The way you live may either distort someone's view of God or help them see him more clearly."
  expect(withFooter(d, f)).toBe(`${d}\n\n${f}`)
  expect(withFooter('', f)).toBe(f)
  expect(withFooter('   ', f)).toBe(f)
  expect(withFooter('Just the line.', '')).toBe('Just the line.')
  expect(withFooter('  desc  ', '  footer  ')).toBe('desc\n\nfooter')
})
it('builds the Shorts description like the YouTube uploader', () => {
  expect(shortsDescription('Hello', '')).toBe('Hello\n#Shorts')
  expect(shortsDescription('Hello #Shorts', '')).toBe('Hello #Shorts')
  expect(shortsDescription('', '')).toBe('#Shorts')
  expect(shortsDescription('Hello', ' Subscribe ')).toBe('Hello\n#Shorts\n\nSubscribe')
  expect(shortsDescription('Hello', '  ')).toBe('Hello\n#Shorts')
})
it('renders fields and names the template and field it is missing', () => {
  expect(render('Daily Life {{ monthDayLong }}', { monthDayLong: 'May 1' }, 'x')).toBe(
    'Daily Life May 1',
  )
  expect(() => render('{{nope}}', {}, 'rock-daily.parentTitle')).toThrow(
    "Template rock-daily.parentTitle uses {{nope}}, which doesn't exist.",
  )
})
it('never renders an Object.prototype member as a field', () => {
  for (const key of ['toString', 'constructor', 'hasOwnProperty', 'valueOf']) {
    expect(() => render(`{{${key}}}`, { title: 'x' }, 'youtube.title')).toThrow(
      `Template youtube.title uses {{${key}}}, which doesn't exist.`,
    )
  }
  const broken = { ...settings, templates: { youtube: { title: '{{constructor}}' } } }
  expect(outputs(day(), broken)[0]?.missing[0]).toContain('{{constructor}}')
})
it('ships the defaults in the example series, so both give the same text', () => {
  const d = day()
  for (const destination of Object.keys(defaultTemplates)) {
    const own = series.templates[destination as keyof typeof series.templates]
    expect(texts(series.templates, destination, d)).toEqual(
      texts({ [destination]: { footer: own?.footer ?? '' } }, destination, d),
    )
  }
})
it('fills the six outputs with the legacy text', () => {
  const [youtube, spotify, wistia, vista, rock, email] = outputs(day(), settings)
  expect(youtube?.body).toBe(shortsDescription('God is with us.', footer))
  expect(spotify?.body).toBe(withFooter('God is with us.', series.templates.spotify?.footer ?? ''))
  expect(vista?.body).toBe(withFooter('God is with us.', series.templates.vista?.footer ?? ''))
  expect(wistia?.heading).toBe('app 261225')
  expect(rock?.heading).toBe('Daily Life December 25')
  expect(rock?.body).toContain('Reflection · Dec 25\nLord, help me rest.')
  expect(rock?.body).toContain(
    'Vista · Luke 2:14\nGlory to God in the highest, and on earth peace. – Luke 2:14',
  )
  expect(email?.heading).toBe('Daily Life December 25, 2026')
  expect(email?.body).toBe("God is with us.\n\nHere is today's Daily Life:")
  expect(outputs(day({ footerOff: true }), settings)[5]?.body).toBe('God is with us.')
  expect(outputs(day({ caption: 'Merry Christmas' }), settings)[3]?.body).toMatch(
    /^Merry Christmas/,
  )
})
it('shows a broken series template as a missing item on its own destination only', () => {
  const broken = { ...settings, templates: { youtube: { description: '{{oops}}' } } }
  const [youtube, ...rest] = outputs(day(), broken)
  expect(youtube?.missing[0]).toContain('{{oops}}')
  for (const o of rest) expect(o.missing.join()).not.toContain('{{oops}}')
})
it('carries a separate SMS template into the output and its signature', () => {
  const own = {
    ...settings,
    templates: { ...settings.templates, 'rock-email': { sms: 'SMS tags: {{tags}}' } },
  }
  const email = outputs(day({ tags: 'a' }), own)[5]
  expect(email?.sms).toBe('SMS tags: a')
  expect(email?.action).toContain('SMS has its own text')
  expect(outputs(day({ tags: 'b' }), own)[5]?.signature).not.toBe(email?.signature)
  expect(outputs(day(), settings)[5]?.action).toContain('SMS mirrors the email')
})
it('sends the rendered Rock text in the simulated requests', () => {
  const file = {
    id: 'a',
    name: 'p.jpg',
    size: 10,
    type: 'image/jpeg',
    width: 1600,
    height: 900,
    seconds: 0,
  }
  const body = rockDailyPlan(series, day({ wistia: 'app 261225' }), file).request.body as {
    children: Array<{ Title: string; Content?: string }>
    parent: { Title: string }
  }
  expect(body.children.map((c) => c.Title)).toEqual(['Dec 25', 'Luke 2:14', 'Peace on earth?'])
  expect(body.children[1]?.Content).toMatch(/peace\. – Luke 2:14$/)
  expect(body.parent.Title).toBe('Daily Life December 25')
  const mail = rockEmailPlan(
    series,
    day({ youtube: 'https://www.youtube.com/watch?v=abcdefghijk' }),
    file,
  ).request.body as { Title: string; AttributeValues: Record<string, string> }
  expect(mail.Title).toBe('Daily Life December 25, 2026')
  expect(mail.AttributeValues.EmailMessage).toBe("God is with us.\n\nHere is today's Daily Life:")
})

it('approves the exact title and drops the approval when the title changes (D6)', () => {
  const picked = approve(
    day({ title: 'Two', suggestions: ['One', 'Two'] }),
    '2026-12-19T10:00:00.000Z',
  )
  expect(picked.approved).toEqual({
    title: 'Two',
    at: '2026-12-19T10:00:00.000Z',
    source: 'suggestion 2',
  })
  expect(approve(day({ title: 'Mine' })).approved?.source).toBe('edited')
  expect(settle(picked)).toBe(picked)
  expect(settle({ ...picked, title: 'Two!' }).approved).toBeUndefined()
  expect(() => approve(day({ title: ' ' }))).toThrow('Write or pick a title first.')
})

it('cuts the transcript like the legacy app but keeps the prompt rules', () => {
  expect(excerpt('short')).toBe('short')
  const long = `${'word '.repeat(500)}end`
  const cut = excerpt(long)
  expect(cut.endsWith('word…')).toBe(true)
  expect(cut.length).toBeLessThanOrEqual(2001)
  expect(excerpt('x'.repeat(3000))).toBe(`${'x'.repeat(2000)}…`)
  const prompt = titlePrompt('hello', 5)
  expect(prompt).toContain('Generate 5 YouTube Shorts title options in this style.')
  expect(prompt).toContain('Each must be under 60 characters.')
  expect(prompt).toContain('Base them on this transcript:\nhello')
})

function fakeClient(reply: Partial<{ titles: string[]; stop: string }>) {
  const parse = vi.fn(async (_: unknown) => ({
    stop_reason: reply.stop ?? 'end_turn',
    content: reply.titles ? [{ type: 'text', text: JSON.stringify({ titles: reply.titles }) }] : [],
    usage: { input_tokens: 10, output_tokens: 5 },
  }))
  const client = { beta: { messages: { create: parse } } } as unknown as TitleClient
  return { parse, client: async () => client }
}
it('suggests titles once per transcript and caches by the full text', async () => {
  const db = open(':memory:', { migrate: true })
  const { parse, client } = fakeClient({ titles: [' One? ', 'Two...', 'One?', '', 'Three!'] })
  const first = await suggestTitles(db, series, 'A transcript', client)
  expect(first.titles).toEqual(['One?', 'Two...', 'Three!'])
  expect(first.cached).toBe(false)
  const req = parse.mock.calls[0]?.[0] as Record<string, unknown>
  expect(req.model).toBe(series.titles.model)
  expect(req.fallbacks).toBe('default')
  expect((await suggestTitles(db, series, 'A transcript', client)).cached).toBe(true)
  expect(parse).toHaveBeenCalledTimes(1)
  await suggestTitles(db, series, 'A transcript', client, true)
  await suggestTitles(db, series, 'Another transcript', client)
  expect(parse).toHaveBeenCalledTimes(3)
  db.close()
})
it('explains a missing transcript, a refusal and empty output', async () => {
  const db = open(':memory:', { migrate: true })
  const ok = fakeClient({ titles: ['x'] })
  await expect(suggestTitles(db, series, '  ', ok.client)).rejects.toThrow('Paste the transcript')
  expect(ok.parse).not.toHaveBeenCalled()
  await expect(
    suggestTitles(db, series, 'a', fakeClient({ stop: 'refusal' }).client),
  ).rejects.toThrow('Write the title yourself')
  await expect(suggestTitles(db, series, 'b', fakeClient({ titles: [] }).client)).rejects.toThrow(
    'No usable titles',
  )
  db.close()
})

// The real SDK over a canned fetch, so its parsing and errors run as they do against the API.
function apiClient(replies: Array<{ status?: number; body: unknown }>) {
  const requests: Array<{ body: Record<string, unknown>; beta: string }> = []
  const fetch = vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
    requests.push({
      body: JSON.parse(String(init?.body)),
      beta: new Headers(init?.headers).get('anthropic-beta') ?? '',
    })
    const reply = replies[Math.min(requests.length, replies.length) - 1] ?? { body: {} }
    return new Response(JSON.stringify(reply.body), {
      status: reply.status ?? 200,
      headers: { 'content-type': 'application/json', 'request-id': 'req_test' },
    })
  })
  const client = new Anthropic({ apiKey: 'sk-test', fetch, maxRetries: 0 })
  return { fetch, requests, client: async () => client }
}
const message = (text: string, stop = 'end_turn') => ({
  body: {
    id: 'msg_test',
    type: 'message',
    role: 'assistant',
    model: series.titles.model,
    content: [
      { type: 'thinking', thinking: 'Ideas…', signature: 'sig' },
      { type: 'text', text },
    ],
    stop_reason: stop,
    stop_sequence: null,
    usage: { input_tokens: 120, output_tokens: 40 },
  },
})

it('gets titles from the real SDK and asks for structured output', async () => {
  const db = open(':memory:', { migrate: true })
  const api = apiClient([message(JSON.stringify({ titles: ['Peace?', 'Rest...'] }))])
  const got = await suggestTitles(db, series, 'A transcript', api.client)
  expect(got.titles).toEqual(['Peace?', 'Rest...'])
  expect(got.usage).toEqual({ input: 120, output: 40 })
  const sent = api.requests[0]
  expect(sent?.body.max_tokens).toBe(8000)
  expect(sent?.body.fallbacks).toBe('default')
  expect(sent?.body.output_config).toMatchObject({ effort: 'low', format: { type: 'json_schema' } })
  expect(sent?.beta).toContain('server-side-fallback-2026-07-01')
  expect(sent?.beta).toContain('structured-outputs-2025-12-15')
  db.close()
})
it('reports a cut-off or refused reply plainly, even with broken JSON', async () => {
  const db = open(':memory:', { migrate: true })
  const cut = apiClient([message('{"titles": ["Peace?", "Res', 'max_tokens')])
  await expect(suggestTitles(db, series, 'a', cut.client)).rejects.toThrow(
    'The title suggestions were cut off. Try again.',
  )
  const refused = apiClient([message('{"tit', 'refusal')])
  await expect(suggestTitles(db, series, 'b', refused.client)).rejects.toThrow(
    'Claude declined to suggest titles for this transcript.',
  )
  const garbled = apiClient([message('not json')])
  await expect(suggestTitles(db, series, 'c', garbled.client)).rejects.toThrow('No usable titles')
  db.close()
})
it('turns API errors into plain messages', async () => {
  const db = open(':memory:', { migrate: true })
  const error = (status: number, type: string, msg: string) => ({
    status,
    body: { type: 'error', error: { type, message: msg } },
  })
  const cases: Array<[ReturnType<typeof error>, string]> = [
    [
      error(401, 'authentication_error', 'invalid x-api-key'),
      'Claude rejected the key. Run: dld secrets set anthropic.api_key',
    ],
    [
      error(404, 'not_found_error', 'model: nope'),
      `Claude doesn't know the model ${series.titles.model}. Check titles.model in the series.`,
    ],
    [error(400, 'invalid_request_error', 'model: unknown model'), "Claude doesn't know the model"],
    [error(429, 'rate_limit_error', 'slow down'), 'Claude is busy. Try again in a minute.'],
    [error(529, 'overloaded_error', 'Overloaded'), 'Claude is having trouble right now.'],
  ]
  for (const [reply, expected] of cases) {
    await expect(suggestTitles(db, series, 'x', apiClient([reply]).client)).rejects.toThrow(
      expected,
    )
  }
  const offline = new Anthropic({
    apiKey: 'sk-test',
    maxRetries: 0,
    fetch: async () => {
      throw new TypeError('fetch failed')
    },
  })
  await expect(suggestTitles(db, series, 'x', async () => offline)).rejects.toThrow(
    "Couldn't reach Claude.",
  )
  db.close()
})
it('misses the cache when the transcript changes past what the prompt shows', async () => {
  const db = open(':memory:', { migrate: true })
  const api = apiClient([message(JSON.stringify({ titles: ['One?'] }))])
  const head = 'word '.repeat(450)
  const a = `${head}the end`
  const b = `${head}another end`
  // Same prompt text: the change is past character 2000.
  expect(titlePrompt(a, 3)).toBe(titlePrompt(b, 3))
  expect((await suggestTitles(db, series, a, api.client)).cached).toBe(false)
  expect((await suggestTitles(db, series, a, api.client)).cached).toBe(true)
  expect((await suggestTitles(db, series, b, api.client)).cached).toBe(false)
  expect(api.fetch).toHaveBeenCalledTimes(2)
  db.close()
})
it('keeps only the newest cached suggestion sets', async () => {
  const db = open(':memory:', { migrate: true })
  for (let i = 0; i < cacheLimit + 5; i++) setSetting(db, `titles.cache.old${i}`, { titles: ['x'] })
  db.run(
    "UPDATE settings SET updated_at = '2000-01-01T00:00:00.000Z' WHERE key LIKE 'titles.cache.%'",
  )
  setSetting(db, 'other', 1)
  const api = apiClient([message(JSON.stringify({ titles: ['New?'] }))])
  await suggestTitles(db, series, 'Fresh transcript', api.client)
  const count = db.one<{ n: number }>(
    "SELECT count(*) AS n FROM settings WHERE key LIKE 'titles.cache.%'",
  )?.n
  expect(count).toBe(cacheLimit)
  expect((await suggestTitles(db, series, 'Fresh transcript', api.client)).cached).toBe(true)
  expect(getSetting(db, 'other')).toBe(1)
  db.close()
})

it('checks the YouTube limit on the rendered title and flags text that renders empty', () => {
  const title = 'T'.repeat(95)
  const branded = {
    ...settings,
    templates: { ...settings.templates, youtube: { title: '{{title}} | Daily Life' } },
  }
  const [youtube] = outputs(day({ title }), branded)
  expect(youtube?.heading).toBe(`${title} | Daily Life`)
  expect(youtube?.missing).toContain('YouTube title under 100 characters')
  expect(limits(day({ title }), branded)[0]?.used).toBe(108)
  expect(outputs(day({ title }), settings)[0]?.missing).not.toContain(
    'YouTube title under 100 characters',
  )
  const empty = {
    ...settings,
    templates: { ...settings.templates, youtube: { title: '{{credit}}', description: ' ' } },
  }
  const missing = outputs(day({ credit: '' }), empty)[0]?.missing
  expect(missing).toContain('YouTube Shorts title is empty')
  expect(missing).toContain('YouTube Shorts text is empty')
})
it('counts the Instagram caption in code points, like the Vista check', () => {
  expect(chars('🙏🏽 Amen')).toBe(7)
  const caption = '🙏'.repeat(10)
  const used = limits(day({ caption, description: caption }), settings)[1]?.used
  expect(used).toBe(chars(outputs(day({ caption }), settings)[3]?.body ?? ''))
  expect(used).toBeLessThan((outputs(day({ caption }), settings)[3]?.body ?? '').length)
})
