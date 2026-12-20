import { createHash } from 'node:crypto'
import type Anthropic from '@anthropic-ai/sdk'
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod'
import { z } from 'zod'
import type { Series } from './config.js'
import { type Db, getSetting, setSetting } from './db/index.js'

// §S12: title suggestions from the pasted transcript (legacy core/llm_title_gen.py, guide §A8).

/** Enough text to find the message's theme; the cache key still hashes the whole transcript. */
export const promptChars = 2000
/** Legacy cut: the last space before the limit when it falls in the last 20%, else a hard cut. */
export function excerpt(transcript: string) {
  if (transcript.length <= promptChars) return transcript
  let cut = transcript.lastIndexOf(' ', promptChars - 1)
  if (cut < Math.floor(promptChars * 0.8)) cut = promptChars
  return `${transcript.slice(0, cut).trimEnd()}…`
}

/** The legacy prompt rules, kept word for word apart from the output instruction. */
export function titlePrompt(transcript: string, count: number) {
  return [
    'You are an expert social-media copywriter for a faith-based YouTube Shorts channel. The channel covers Christian topics: faith, scripture, prayer, spiritual growth, and everyday application of biblical principles. Titles are conversational, curiosity-driven, and speak directly to the viewer. They use rhetorical questions, incomplete sentences that create tension, or bold statements. Emoji use is encouraged — include 1 relevant emoji in most titles to add personality and energy.',
    '',
    "Examples of this channel's style:",
    "- 'Our actions are not what condemn us? 🤔'",
    "- 'Attacked by a BEE?! 🐝'",
    "- 'Will you choose to remove the filter?! 🕶️'",
    "- 'Has there been a time where you have felt behind?'",
    "- 'Let's detox our worries! 😌'",
    "- 'It is IMPOSSIBLE to please God without...'",
    "- 'Your faith is more precious than gold! 🏆'",
    '',
    `Generate ${count} YouTube Shorts title options in this style. Each must be under 60 characters. Include at least: one question, one incomplete sentence ending with '...', and one bold declarative statement.`,
    '',
    `Base them on this transcript:\n${excerpt(transcript)}`,
  ].join('\n')
}

const Output = z.object({ titles: z.array(z.string()) })
type Cached = { titles: string[]; model: string; at: string }
export type TitleClient = Pick<Anthropic, 'beta'>
export type Suggestions = Cached & { cached: boolean; usage?: { input: number; output: number } }

/**
 * Returns up to series.titles.count suggestions. A cache hit (same full transcript, model and
 * count) makes no call. Throws a plain message for a missing transcript, a refusal or bad output.
 */
export async function suggestTitles(
  db: Db,
  series: Series,
  transcript: string,
  client: () => Promise<TitleClient>,
  refresh = false,
): Promise<Suggestions> {
  const text = transcript.trim()
  if (!text) throw Error('Paste the transcript first. A title you write yourself works too.')
  const { model, count, endpoint } = series.titles
  if (endpoint)
    throw Error('A local title server is not supported in this build. Remove titles.endpoint.')
  const key = `titles.cache.${createHash('sha256').update(`${model}\n${count}\n${text}`).digest('hex')}`
  const hit = refresh ? undefined : getSetting<Cached>(db, key)
  if (hit) return { ...hit, cached: true }
  const response = await (await client()).beta.messages.parse({
    model,
    max_tokens: 2000,
    // Short creative output: low effort keeps it fast and cheap.
    output_config: { effort: 'low', format: betaZodOutputFormat(Output) },
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    messages: [{ role: 'user', content: titlePrompt(text, count) }],
  })
  if (response.stop_reason === 'refusal')
    throw Error('Claude declined to suggest titles for this transcript. Write the title yourself.')
  if (response.stop_reason === 'max_tokens')
    throw Error('The title suggestions were cut off. Try again.')
  const seen = new Set<string>()
  const titles = (response.parsed_output?.titles ?? [])
    .map((t) => t.trim())
    .filter((t) => t && t.length <= 100 && !seen.has(t) && seen.add(t))
    .slice(0, count)
  if (!titles.length) throw Error('No usable titles came back. Try again or write one yourself.')
  const result: Cached = { titles, model, at: db.now() }
  setSetting(db, key, result)
  return {
    ...result,
    cached: false,
    usage: { input: response.usage.input_tokens, output: response.usage.output_tokens },
  }
}

/** The real client, built only when a call is needed; the key lives in the keychain (§S4). */
export async function claudeClient(key: () => Promise<string | null>): Promise<TitleClient> {
  const apiKey = await key()
  if (!apiKey) throw Error('Add a Claude key first: dld secrets set anthropic.api_key')
  const { default: Anthropic } = await import('@anthropic-ai/sdk')
  return new Anthropic({ apiKey })
}
