# LCBC Daily Life | Rebuild proposal

**The first useful release lets staff prepare a week, see what each audience will receive, and start the ready dates together.** Each date is editable and autosaved. Each destination records its own outcome. A staff member returning tomorrow can tell what happened and what still needs attention.

The platform flow PDF defines the outputs. Manual entry replaces its spreadsheet opening. Keep the current service running through the pilot. This proposal revises the sequence after desktop step 1.2. The old step 1.3 would build an Excel importer.

## What the current code tells us

| Evidence | Consequence for the rebuild |
|---|---|
| [Dashboard](../../static/js/dld_pipeline.js) sends four dates at a time in 90 MiB chunks. [Flask](../../blueprints/media.py) reassembles files before dispatch, including on the agent path. | Remove the staging transfer where possible. Each provider still needs its own copy. Measure staff time and network time separately. |
| [Hosted runner](../../core/upload_jobs.py) and [agent runner](../../agent/run_batch.py) coordinate work separately. A Rock worker can wait on horizontal video. | Use one queue. Start Email when the same date’s Short link exists. Waiting should occupy no upload slot. |
| [History](../../core/db.py) checks success within a session. [Desktop storage](../../desktop/src/engine/db/migrations/001_init.sql) allows one task per day and destination across all modes. | Preserve history across sessions and separate test from production. A rehearsal must never suppress a real upload. |
| [Rock orchestrator](../../uploaders/rock/orchestrator.py) treats an existing parent as success but links children after creating it. | Read back all three links. Resume a partial item after interruption. Ask staff to resolve ambiguous matches. |
| [Desktop config](../../desktop/src/engine/config.ts) requires a sheet. [Day storage](../../desktop/src/engine/db/repo.ts) accepts arbitrary row data. [Task states](../../desktop/src/engine/db/states.ts) lack a handoff state. | Keep the tested foundation. Introduce validated day content, explicit outcomes and a migration for stored settings. Steps 1.1–1.2 provide infrastructure. The editor, runner and integrations still need building. |

Retain the behavior of resumable uploads, quota checks, title approval, photo credits and reuse history, per-platform previews, progress, cancel, retry and calendar history. Leave Excel, horizontal uploads, SimpleCast, audio-only episodes and the legacy relay out of the pilot. Keep old records readable.

## The operator’s week

1. **Open the week.** Show seven dates with title, media, readiness and exceptions. Let staff add any date or range. Populate times, profiles, tags, templates and footers from the series. Copy settings without carrying over yesterday’s devotional or files.
2. **Edit a day.** Enter the title and description once. Drop in the vertical video and play-button thumbnail. For Daily Experience add passage reference, scripture, prayer and a photo or search topic. Offer optional tags, caption overrides and pasted transcript for title suggestions. A manually entered title always works. Provide keyboard navigation and autosave feedback.
3. **Review.** Show the final caption, link placeholder, thumbnail, email/SMS text and Rock sections beside the editor. Optional bulk file matching can suggest dates. Require confirmation for ambiguity. Validate only selected outputs. Flag a missing thumbnail on Email only. Explain exactly what will be omitted.
4. **Run selected dates.** Show counts by action, account and local schedule before confirmation. Never silently drop a blocked item. Let staff explicitly proceed with ready work. Display separate states for uploaded, draft, scheduled, waiting for sync, needs staff, failed and verified. A provider accepting a request does not prove publication.
5. **Return later.** Open the provider record, correct one field or retry a failed step. Show the diff before changing anything already delivered. A local cancellation stops pending work and preserves remote records. Unscheduling needs separate confirmation and provider support.

## Six outputs and the proof required

| Destination | Behavior | Pilot check |
|---|---|---|
| YouTube | Resumable upload of the vertical video, approved title, description with #Shorts and footer, tags and scheduled time. Save ID and watch URL. | Check [Short eligibility](https://support.google.com/youtube/answer/15424877?hl=en), [scheduling](https://developers.google.com/youtube/data/reference/rest/v3/videos) and [project audit restrictions](https://developers.google.com/youtube/data/guides/quota_and_compliance_audits). Verify a private test upload. Before live use confirm the link will work by send time. |
| Rock Email / SMS | One item titled “Daily Life [Month day, year]”. Put description above the standing footer, mirror to SMS and attach the Short link and separate thumbnail. | Verify the footer source, binary upload and actual send trigger with LCBC. Treat “Sent = No” as potentially queued. Until an isolated channel or staging site is confirmed, preview only. Never trigger a broadcast in the pilot. |
| Wistia | [Upload](https://docs.wistia.com/reference/getting-started-with-the-upload-api-1) as `app YYMMDD` in Daily Life App. Store the hashed ID and processing status. | Use a separate test folder. Check that Rock can see it after [media sync](https://community.rockrms.com/documentation/core-concepts/rock-fundamentals/jobs/intro-to-jobs?Version=v19.0). An upload receipt alone cannot unblock Spotlight. |
| Rock Daily Experience | Build Daily Life [date] with Reflection (prayer), Vista (passage and scripture over a credited photo from Unsplash or Pexels) and Spotlight (title and Wistia video). | Inspect LCBC’s [Rock REST](https://community.rockrms.com/developer/303---blast-off/the-rock-rest-api) schema and permissions. Check media mapping, item attributes, image rendering and parent links. Verify all four records after an interrupted run. |
| Vista Social | Create one scheduled Instagram and Facebook post with shared video, description and footer. | [API v2](https://support.vistasocial.com/hc/en-us/articles/32993061787035-Vista-Social-API) documents video media and multi-profile drafts. Confirm workspace entitlement, attachment method, Reels support, time zone and status for each profile. Retry only the missing profile. |
| Spotify | Video episode with title, description and scheduled time. | Confirm show hosting. Spotify documents [partner delivery](https://creators.spotify.com/resources/expanding-video-partners-and-platforms) and [Creators uploads](https://support.spotify.com/us/creators/article/publishing-videos/). Direct publishing access for this app is unconfirmed. Keep a staff action open until the episode is confirmed. |

Only two dependencies control the queue. YouTube supplies Email’s link. Wistia supplies Spotlight’s media after Rock sync. Other dates and destinations continue independently. Never substitute a different date’s result.

## One Mac, one operator

Use the existing Node 24 and TypeScript engine, SQLite, macOS Keychain and Zod validation. Add a small Electron shell with React for the week and editor. Keep credentials, file access and network writes in a local worker. Expose narrow validated commands to the renderer. Both CLI and UI call the same engine. Keep the database on local disk, store file references and detect changed or offline media before starting. Warn before quitting during a run. The Mac must be awake for unfinished work. Confirmed provider schedules can run independently.

This gives LCBC an installable service with direct uploads and no server to administer. A shared editorial inbox or unattended processing while the Mac is off would justify revisiting hosting. Keep church-specific settings in a series preset, including channel IDs, templates, profile bindings, timezone, schedule, and file conventions. Build shared accounts and billing only after another organization demonstrates the need.

**Every destination supports staff handoff.** When an approved API is unavailable, offer Copy title, Copy message, Reveal media and Open destination. Export a dated folder if needed with final copy, attachments, schedule with time zone and a checklist. Reuse the video across destinations. Exclude secrets and internal notes. Block incomplete packets that require missing links or media. Record the operator’s confirmation and optional URL separately from API verification. Never auto-retry a completed handoff. No browser bots, captured login sessions or recordings are required.

### Durable delivery rules

- Store a typed day, its media fingerprints, and an approved revision. Changes invalidate approval for affected outputs. Snapshot the rendered payload and settings at confirmation. Resolve dependencies by date, series and environment.
- Keep a stable delivery record per day, destination, target account/profile and environment. Store attempts separately with revision, provider IDs, timestamps, origin and safe error details. Plan mode makes no remote writes. A new revision of an existing post requires review before updating it.
- Start with two simultaneous large transfers, measure on LCBC’s connection and tune. Use independent streams for each provider. Back off on throttling. Persist resumable offsets where supported. Release slots while polling processing and sync.
- On restart reconcile interrupted tasks against remote records before creating anything. If a provider may have accepted a write and no unique match is available, require inspection. Never infer success from title alone. Never auto-delete items created by staff.
- Store local publish dates with the series time zone. Resolve schedules to UTC before submission. Show the effective local time and reject ambiguous or nonexistent times until corrected.

## Delivery sequence

| Milestone | Build | Exit test |
|---|---|---|
| 0 · Prove access in parallel | Record operator time for a normal week. Ask LCBC about Rock send and sync jobs, test channels, Spotify hosting, Vista entitlement, Wistia test folder and Google project. Record non-secret answers in [access](access.md). | Classify each destination as API test, preview only or handoff. Missing keys never block offline work. |
| 1 · Replace step 1.3 | Make sheet configuration optional for old presets and absent from new setup. Migrate existing days without deleting their rows. Build the week editor, autosave, manual file attachment, destination validation, preview and handoff export. | Staff prepare seven synthetic dates without Excel, credentials or a terminal. Restart, correct one entry and export a complete Spotify packet. No external writes. |
| 2 · Run a week offline | Implement the delivery records, queue, progress, cancellation, history and retry against fake providers. Add schedule, quota and connection checks. | Simulate a crash after remote acceptance, an expired login, a delayed sync and one failed social profile. Verify no duplicates and no unrelated work blocked. |
| 3 · Prove one real date | Start with a private Short and Email preview, then Wistia and Spotlight. Add isolated Rock writes only once safe. Test Vista drafts. Exercise staff handoffs for unavailable APIs. | Operator verifies final content and links for all six outputs. Label previews and handoffs accurately. Track any untested write paths separately. |
| 4 · Pilot a week | Add photo search, attribution and reuse checks, optional title suggestions, optional filename matching, calendar, provider readback and explicit unschedule where supported. | Compare seven days with the current workflow. Check missing files, DST, link timing, partial Rock records and interruption recovery. |
| 5 · Cut over by destination | Sign and package the app, test backup and restore, import relevant history and reconcile future scheduled records. Rehearse two weeks alongside the current process with only one live writer. | LCBC approves the transition. Assign each date and platform to one writer, verify the first live week and retain a fallback. Reconcile provider records before reverting. Retire legacy components only after separate approval. |

**Proposed pilot targets** are zero duplicate posts or unintended sends, a clear outcome for every selected destination, and at least 50% less hands-on time for a comparable week including handoffs. Track time to prepare, active intervention, total elapsed time, bytes transferred and retries separately. The percentage is a target to test against the baseline.

**First implementation boundary.** Start with a synthetic one-day fixture, a validated day editor and six previews. Test that removing the thumbnail affects only Email, removing prayer affects only Daily Experience, and a missing transcript blocks nothing. Expand to the week once an operator can review the whole day without opening another tool.
