# Step 1.8 — Rock Email simulation and same-date dependencies

Open **Connections → Rock · Email & SMS → Connect practice channel → Open Publishing**. A run builds one draft item, "Daily Life [Month day, year]": the description above the standing footer, SMS mirroring the email, the YouTube link and the email thumbnail, with Sent = No. The run ends at **Draft saved**. Practice items never send, and nothing leaves the Mac.

The YouTube link comes from Planner when one is typed there. Otherwise the run waits for **the same date's** YouTube run, then uses its result. The sample works the same way: run a YouTube sample first.

- **Dropped connection:** Rock accepts the item, but the reply is lost. The next step looks the item up by title and date and reuses it, so no second item is created.
- **Service outage:** creating the item fails three times. Retry continues without uploading the thumbnail again.
- **Expired login:** only Rock Email disconnects. Reconnect it, then retry.

## Decisions made

- [Queue](../../../desktop/src/engine/publishing/queue.ts) dependencies follow the roadmap: YouTube supplies Email's link and Wistia supplies Spotlight's media. A dependent job checks only the newest run for its own date and sample flag, so it never uses another date's result. If that run is cancelled or missing, the job fails and says how to recover.
- While a job waits for its dependency, or for Rock's media sync in step 1.9, it holds neither of the two transfer slots. Other dates and destinations keep moving. While it waits, the job stays queued and shows "Waiting for YouTube".
- A dependency is set when the plan is made, so an edit made in Planner later doesn't change a queued item. That matches the other destinations.
- [Simulator](../../../desktop/src/engine/publishing/rock.ts): the REST paths (`/api/BinaryFiles/Upload`, `/api/ContentChannelItems`, `/api/AttributeValues`), the attribute keys and the channel id are placeholders. The channel id is deliberately invalid even though the series has real ones. M1 and M2 decide the real request shapes, and whether any Rock write is safe in the pilot.
- The queue's file check now applies until a transfer finishes and uses the job's slot (video, thumbnail or photo). Previously it always checked the video.

## Gates

Biome on the project files, `tsc --noEmit` and Vitest (202 passed, 3 skipped) all pass. `npm --prefix desktop run test:editor` passes, and now also opens the Email & SMS tab. `npm run check` still stops on the git-ignored `desktop/.impeccable/hook.cache.json`.

## Known gaps

The real Rock schema, attribute keys, binary upload, footer source and send trigger are all unconfirmed. SMS length isn't enforced, because SMS mirrors the email as it did in the legacy app. The practice YouTube link is built from a synthetic id.

## Next step needs

M1: a Rock REST key and what actually sends an item with Sent = No. M2: a test channel nothing sends from. Until both exist, Email stays a preview and a staff handoff.
