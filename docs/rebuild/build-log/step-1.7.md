# Step 1.7 — Vista Social simulation

Open **Connections → Vista Social → Connect practice channel → Open Publishing**. Run a sample or choose saved dates with a caption (or description), a vertical video and a Vista Social time. One practice post covers the series' Facebook and Instagram profiles, scheduled at the series time (7:00 New York for Daily Life). The details show each profile's status, the log and the request preview. Nothing leaves the Mac: no API key, network call or real profile id is used.

- **Dropped connection** interrupts the video upload before it is accepted and restarts it from byte 0.
- **Service outage** fails the post request three times. Retry posts again without uploading the video a second time.
- **Expired login** disconnects Vista Social only. YouTube and Wistia keep running. Reconnect and retry.
- **One profile fails** (Vista Social only) schedules Facebook and rejects Instagram. Retry posts only Instagram and keeps the Facebook post's id (roadmap: "Retry only the missing profile").

## Decisions made

- [Simulator](../../../desktop/src/engine/publishing/vista.ts) follows the same queue, checkpoints and connection states as YouTube and Wistia. Per-profile results are saved in the checkpoint, so a restart or retry never reposts a profile that is already scheduled. No migration: `simulation_jobs.destination` is free text.
- The request uses `POST /v2/posts/save`, the only fact guide Part 5 §B has. The media step, the body field names (`profiles`, `message`, `media`, `publish_at`, `timezone`) and the per-profile receipt are placeholders. Vista's API reference is rendered by JavaScript and its support article refuses automated reads, so none of this was confirmed (2026-12-19). Profile ids are synthetic (`sim-vista-<network>`) even when the series has real ones.
- Checks before queueing: Vista Social enabled, caption present, the publish time set and unambiguous in the series zone, caption plus footer within Instagram's 2,200 characters, and the series aspect ratio. No Reels duration limit is enforced until M3 confirms it.
- No daily budget, since Vista's rate limits are unknown.
- Connections and Publishing list Vista Social as a practice channel. Real Vista Social posts still go through Staff handoff.

## Gates

`npm --prefix desktop run check` hit one Biome formatting error in `desktop/.impeccable/hook.cache.json`, a git-ignored plugin cache outside the project. Biome on the project files, `tsc --noEmit` and Vitest (195 passed, 3 skipped) pass. `npm --prefix desktop run test:editor` passes, but the Electron smoke doesn't open the Vista Social tab yet.

## Manual items

None for the simulation. Before a real connector: M3 in [access](../access.md) (price, Reels for both networks, upload or public URL, drafts, time format), then `dld secrets set vista.api_key`.

## Known gaps

No real Vista Social endpoint, field name, media method, draft support, read-back or unschedule has been checked. Facebook Reels and Instagram Reels duration limits aren't enforced. If Vista only takes media by public URL, the real connector needs the Wistia file URL (guide 1.7 step 2).

## Next step needs

Copy the API reference pages from vistasocial.com/api-docs in a browser (or get them from Vista support), and record M3. Then replace the placeholder fields, keep the per-profile retry, and test a draft in an isolated workspace before any scheduled post.
