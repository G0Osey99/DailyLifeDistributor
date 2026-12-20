# Step 1.5 — Titles and text templates

Every destination's text now comes from the series templates (`src/engine/templates.ts`), with `{{field}}` placeholders. The defaults reproduce the old app word for word, and the golden cases from `tests/test_rock_helpers.py` pass against them (`test/templates.test.ts`):

- **YouTube Shorts:** the description, then `#Shorts` on its own line unless it's already there, then a blank line and the footer.
- **Spotify, Vista Social and the email:** the text, a blank line, then the footer. An empty side drops the blank line. Vista uses the caption when there is one.
- **Daily Experience:** parent "Daily Life December 25" (no year), Reflection "Dec 25" with the prayer, Vista titled with the passage, the verse with whitespace collapsed and " – passage" added unless it already ends with it. Spotlight uses the episode title.
- **Email:** "Daily Life December 25, 2026".

A template that names a field that doesn't exist shows up as a missing item on that destination ("Template youtube.description uses {{oops}}, which doesn't exist."), so a typo in the series can't break the editor. The Rock simulators send the rendered text.

## Title ideas and approval

The Details tab has **Title ideas from the transcript**: paste the transcript, choose **Suggest titles**, click an idea to use it. **Approve title** records the exact title, when and where it came from (`suggestion 2` or `edited`). Any edit to the title clears the approval, in the editor and again when the day is saved (D6).

Suggestions come from Claude (`series.titles.model`, `claude-opus-5-5` in the example) through the Anthropic SDK, using the old app's prompt rules: Shorts style, under 60 characters, at least one question, one unfinished sentence and one bold statement. The transcript is cut to 2,000 characters at a word boundary, like the old app. The answer comes back as structured output, so there is no JSON to repair. Refusals fall back through the server-side `fallbacks: "default"` option. Results are cached by a hash of the whole transcript, model and count, so asking again costs nothing; **New ideas** skips the cache. The key is read from the keychain (`anthropic.api_key`) only when you ask for ideas.

## Decisions made

- **Approval doesn't block anything yet.** Practice runs and handoffs still work without it. The gate belongs with the live connectors.
- **A typed title always works.** Ideas are optional, and nothing needs the key unless you ask for them.
- **No `dld titles` or `dld preview` commands.** Days live in the editor now (roadmap), so the editor is where titles and previews happen. The CLI commands from the guide are left out.
- **No local title server.** `titles.endpoint` is refused with a message rather than ignored.
- **Effort `low`.** Short creative output doesn't need deep reasoning; it keeps the call fast.

## Not verified

- No real Claude call was made. The request shape is checked against the SDK's types and a faked client; the first live call needs M6 (`dld secrets set anthropic.api_key`).
