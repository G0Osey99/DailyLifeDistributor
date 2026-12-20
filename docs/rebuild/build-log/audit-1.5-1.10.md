# Audit pass — steps 1.5 and 1.7–1.10

Five parallel reviews (Vista, Rock, titles and templates, queue and ship, editor UI and docs) of everything from #123 through #126, then each finding checked against the code before fixing. About 47 findings, with heavy overlap; most were reproduced with throwaway tests. The new regression tests are in `test/rehearsal.test.ts` (the block after "Audit pass") and `test/templates.test.ts`.

## Fixed

**Ways a rerun could post twice**
- Cancel ("Unschedule", "Remove") only forgot a run locally, and the next ship or run posted again: a second Facebook post after a partial Vista failure, a second Rock email draft, duplicate Daily Experience sections, a second YouTube upload. Three reviewers found it separately. A real run that reached its destination (a result, Wistia media, Rock items or a Vista post) can no longer be cancelled; the button is hidden, **Cancel all** skips it, and the engine refuses with a pointer to Pull (step 3.1). Samples can still be unscheduled.
- Ship ignored staff marking a destination **Published** in the handoff. Ship and Run selected now skip it.
- Two ships of one date at once: commands now run one at a time.

**Stale or wrong content**
- Retry and Ship resent a failed run's old plan, so a fixed caption, title or re-attached file never went out (a changed file looped forever). Both now rebuild the plan: an unchanged one is retried, a changed one with nothing out is replaced, and a changed one that is partly out (one Vista profile) is refused rather than posting mixed text.
- An attached upstream result was never checked again, so the email could link a cancelled video. It's now rechecked until the link is saved.
- A typed YouTube link went to Rock as typed (`/shorts/`, `youtu.be` with a tracking parameter). It's now always `watch?v=<id>`.
- A typed Wistia name wasn't checked against the date; another date's video is now refused.
- The Spotlight logged empty media when the Wistia name was typed, and the check passed anyway.
- The thumbnail and verse photo were checked by size only. Their JPEG, PNG or WebP header is now read for the dimensions, and anything else is refused.
- Template fields like `{{toString}}` rendered native function source instead of failing.
- Readiness checked the raw title against YouTube's 100 characters, not the rendered heading; a heading or body that renders empty now counts as missing.
- Ship to all now requires an approved title for YouTube (D6).

**Waits and the queue**
- A failed upstream left the Rock item at "Waiting for YouTube" with no hint; it now says the upstream failed. Waits stop at the series caps (`waits`), which were never read, and the Rock sync's poll interval comes from the series.
- Rock sync checks stopped while two uploads held both slots; polling no longer needs a slot.
- A failed file check still used a day's YouTube practice upload.

**Vista**
- The partial-failure message assumed exactly two profiles; it now names who is scheduled. The "one profile fails" practice picks Instagram or the last profile.
- Verify compared the plan with itself. Each profile now keeps the time Vista reported, and verify compares that and the profile set with the request (new mismatch test).
- A retry with nothing left to post sent an empty request; a profile without a post id now counts as pending.
- Two profiles on one network were merged silently; the series now rejects them.
- The editor and the plan counted caption length differently (UTF-16 vs code points); both use `chars()`.

**Titles**
- A cut-off or refused reply showed the SDK's raw "Failed to parse structured output" error: the code now checks `stop_reason` before parsing (`beta.messages.create` with the same format and betas). `max_tokens` went from 2000 to 8000, as Opus 5.5 always thinks.
- API errors (bad key, unknown model, rate limit, network, outage) now get plain messages.
- The title cache key now covers the prompt, schema, effort and `max_tokens`, and keeps the newest 256 entries.
- Tests now go through a real `Anthropic` client with a stubbed `fetch`, which is what hid the first bug.

**Summary and UI**
- The summary's Result column showed the Wistia name or the watch link for Rock; it now shows the id each destination made. Retries count every automatic retry (dropped connections too), and Took starts from the latest manual retry.
- Selected dates that Ship just queued now drop out of **Run selected**.
- Persistent job messages use `role="status"` instead of a burst of alerts; the ship table has a caption; `<Titles>` is keyed by date.
- The runbook: 4 of 6 is the ready state before the Rock links exist; approval, cancel and the new messages are described; series edits need a restart; `dld db backup <new-file>`.

## Left for later

- **Startup recovery.** A run that was mid-step when the app quit resumes at its phase. The practice connectors commit each remote effect with its checkpoint, so it's safe here. Real connectors (step 2.x) must start every running job at Recovering and look before creating.
- **Past publish times** are only logged for real runs; the real connectors must refuse them.
- **Approval** is tied to the typed title, not the rendered heading, and lives in the day's JSON, while the `days` table also has `approved_title` columns nobody writes. Settle when `dld approve` arrives (step 2.2).
- **Vista limits** beyond the 2,200 characters (hashtags, Reel length) and whether its upload resumes wait for M3. SMS counting by segment waits for the email work in Rock.
- **Pull** (step 3.1) is the only way to take down something that went out.
- A title suggestion still in flight when you switch dates can land on the old date's callback.
