# Step 1.10 — Gate 1 rehearsal (practice mode)

The real Gate 1 needs access we don't have yet (M1–M6, M10). This step rehearses it against the practice connections, so the gate itself is mostly a matter of swapping connectors.

**Publishing → Ship one day everywhere → Ship to all** queues every connected destination for a date, upstream first: YouTube, Wistia, Vista Social, then Rock Daily Experience and Rock Email, which wait for their same-date upstream result. Work already queued, running or done is found, not repeated; a failed run is retried; a destination that's off, disconnected or missing something is skipped with the reason. The table under it is the end-of-run summary the gate asks for: per destination the state, result, what this ship did, time taken, automatic retries and waits (YouTube or Wistia, and Rock's sync checks). The runbook is [runbook.md](../runbook.md).

## Checked (`test/rehearsal.test.ts`, editor smoke)

- One day to all five practice connections: YouTube and Vista scheduled, Wistia processed, Daily Experience scheduled after Wistia and two Rock sync checks, Email processed with the Short's watch link. Shipping again finds all five and posts nothing.
- Quit mid-upload and reopen: shipping again finds all five runs, the YouTube upload resumes in the same session, one practice upload is counted, and the Daily Experience has each section once.
- Cancel the YouTube run: the email fails with its fix. Shipping again queues a new YouTube run and retries the email, which uses the new video.
- A disconnected destination and a missing verse photo are skipped with their reasons; the rest ship.
- In the app, shipping a date that already ran finds YouTube and Wistia and skips the three unconnected destinations.

## Fixed from the rehearsal

- **Waits were hidden behind busy slots.** With two uploads running, the queue stopped at the slot limit, so Rock runs behind them still read "Queued" instead of "Waiting for YouTube/Wistia". Later rows now still record their waits (and an upstream result attached meanwhile); only transfers are limited to two. Regression test in `rehearsal.test.ts`.

## Decisions made

- **Ship lives in Publishing, not a `dld ship` command.** Days are entered in the editor (roadmap), so the rehearsal runs where they are. The CLI flow in the guide waits for the engine process (step 2.1).
- **Disconnected means skipped.** A destination you haven't connected doesn't block the others or count as a failure.
- **Origin is per ship:** Queued now, Already there, Retried or Skipped. Real connectors will add "found remotely" when a create turns out to exist already (Rock's reconcile already logs this in practice).
- **Ship to all needs an approved title** for YouTube (guide D6), added in the [audit pass](audit-1.5-1.10.md). The practice **Run selected** button still doesn't check it.

## Not verified

- Anything real: no account, key or real day is involved. The real Gate 1 run (a real upcoming day as drafts, `dld probe`, interrupting a real upload) waits on M1–M6 and M10.
