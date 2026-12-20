# Step 1.4 — Publishing simulations

## Done

Launch [Airfold](../../../desktop/Airfold.command) on the development Mac. Choose **Connections → Connect simulator → Open Publishing → Run sample**. No account setup, API keys or media are required. The sample uses synthetic metadata for a 42-second vertical clip. It never creates a planner entry.

For your own dates, save a title, description, vertical video and YouTube time in Planner. Select dates in Publishing and choose **Simulate selected**. Airfold checks the actual local file and the series aspect ratio and duration. A failed check prevents the whole selection from entering the queue. Once queued, the saved title, description, tags, media reference and schedule are fixed. Cancel or unschedule a run to replace it with a newer version.

- **Normal connection** runs through a private upload request, simulated transfer, processing and schedule verification.
- **Dropped connection** queries the last acknowledged byte and resumes automatically.
- **Service outage** exhausts three automatic retries. Use Retry to simulate recovery.
- **Expired login** pauses the channel. Reconnect in Connections, return to Publishing, then retry the failed item.

Open a run’s details to see the request, UTC schedule, byte ranges, attempts and local ID. Past dates work for rehearsal and are flagged in the details. A scheduled simulation never becomes a real post. Staff confirmations, manual links, other platforms and exports stay separate.

## Decisions made

- [Queue](../../../desktop/src/engine/publishing/queue.ts) runs in the Electron main process with two concurrent slots. Closing Airfold stops work. Reopening continues saved checkpoints. Migration 003 isolates simulation history and enforces one active entry per date, destination, series and sample flag. Cancelling retains the history.
- [YouTube simulator](../../../desktop/src/engine/publishing/youtube.ts) uses local metadata and synthetic protocol results. No account authorization, HTTP upload transport, external video link or production mode is available. The sample, schedule readback and byte acknowledgments are simulations. The planner’s separate browser shortcuts remain manual.
- The local budget models Google’s [default daily upload allocation](https://developers.google.com/youtube/data/determine_quota_cost) of 100 upload starts per Pacific day, independent of the legacy quota setting. Resuming a session does not count as a new start.
- The connector follows the [resumable protocol](https://developers.google.com/youtube/data/guides/using_resumable_upload_protocol) and [video status fields](https://developers.google.com/youtube/data/reference/rest/v3/videos). LCBC’s series is configured for 9:16. A live connector must block past times and reconfirm the channel and publishing intent before enabling writes.

## Gates

Run `npm --prefix desktop run check` and `npm --prefix desktop run test:editor`. The Electron test uses ffmpeg only to generate local fixtures in an isolated profile. It covers a week of handoffs, seven publishing entries, cancellation, restart, expired login, reconnect, retry and unscheduling.

## Manual items

No credentials required. Review simulated requests and practice failure recovery.

## Known gaps

This milestone deliberately excludes live API calls, Google OAuth, provider-side verification and scheduled publication. Real provider eligibility, quotas, network handling and processing behavior remain untested. The other five destinations use staff handoffs.

## Next step needs

Before adding a transport, preserve the separation of simulation records and actual remote IDs. Real account testing needs a separate approved step with an isolated channel.
