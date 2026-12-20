# Runbook — shipping a day

Practice mode until Gate 1. Every connection below is a practice channel: nothing leaves the Mac, and the IDs start with `sim-`. The real connectors replace the practice ones one at a time as access arrives (M1–M6). The steps stay the same.

## Ship one day

1. **Plan the day.** In **Planner**, pick the date and fill the three tabs: title and description, the vertical video and email thumbnail (Details); prayer, passage, verse and photo credit plus the verse photo (Devotional); publish times (Links & timing). The footer reads **4 of 6 posts ready** at this point: Email & SMS and Daily Experience still need the YouTube link and the Wistia video name, which their upstream runs supply in step 6 (or type them in Links & timing).
2. **Title.** Write one, or open **Title ideas from the transcript**, paste the transcript and choose **Suggest titles** (needs `anthropic.api_key`, M6). Click an idea to use it.
3. **Approve.** Choose **Approve title**. Editing the title afterwards clears the approval; approve again. **Ship to all** skips YouTube until the current title is approved (guide D6), and the email then has no link to wait for. The practice **Run selected** button doesn't check approval.
4. **Preview.** The right-hand panel shows each destination as it will go out. **Overview** lists all six.
5. **Connect.** In **Connections**, connect each destination you want to ship. A destination that isn't connected is skipped, not failed.
6. **Ship.** In **Publishing**, open **Ship one day everywhere**, pick the date and choose **Ship to all**. It queues YouTube and Wistia first, then Vista Social, then the two Rock items, which wait for their upstream result:
   - **Email & SMS** waits for the same date's YouTube video and uses its watch link.
   - **Daily Experience** waits for the same date's Wistia video, then for Rock to sync it ("app YYMMDD").
   Typing the YouTube link or Wistia name in Planner removes that wait. A typed link in any form (`/shorts/`, `youtu.be`) goes to Rock as a plain `watch?v=` link, and a typed Wistia name must carry the day's date. Waits stop at the series caps (`waits` in the series: 2 h for YouTube, 3 days for the Rock sync).
7. **Status.** The table under the button shows, per destination: the state, the result (the ID the destination made: video, media, posts or Rock item), what this ship did (**Queued now**, **Already there**, **Retried**, **Skipped** with its reason), how long it took (from the latest retry), automatic retries (outages and dropped connections), and what it waited for. The queue below has each run's step-by-step **Practice log**.
8. **Ship again** whenever something was skipped, failed or the app quit. Work already queued, running or done is found, not repeated. A failed run is retried as planned; if the entry changed since, it's replaced with a fresh run when nothing reached the destination, and skipped when something did (see the message table). A destination staff marked **Published** in the handoff is skipped. Nothing posts twice.
9. **Pull** (removing what was shipped) is step 3.1. Until then, **Cancel** on a row only works while nothing has reached the destination; after that the button is gone, and anything that must come down is removed in the destination by hand.

## If the app quits mid-upload

Open it again. Runs pick up from their last saved checkpoint: a YouTube upload resumes at the byte it reached, and a partial Daily Experience reuses the sections it already made. Choose **Ship to all** again if you like; everything is found.

## Messages and what to do

| Message | Fix |
| --- | --- |
| Connect the practice channel first. | Connections → connect that destination, then ship again. |
| Practice login expired. / Practice Rock login expired. Reconnect … then retry. | Connections → reconnect, then **Retry** on the row (or ship again). Only that destination disconnects. |
| … did not respond after three tries (practice outage). | **Retry** on the row, or ship again. Earlier steps aren't repeated. |
| The YouTube (or Wistia) run for DATE was cancelled or is missing. | Ship again: the upstream run is queued anew and the Rock item is retried. Or type the link or video name in Planner. |
| Waiting for YouTube · its run failed, retry it | The upstream run failed; retry it (or ship again) and the Rock item carries on. |
| Waited 2 h for YouTube. … | The upstream never finished within the series cap. Run it, or type the link or name, then retry. |
| Rock hadn’t picked up NAME after 3 days. | Check the video in Wistia and Rock's media folder, then retry. |
| “NAME” isn’t this date’s Wistia video. Expected “app YYMMDD”. | Fix the Wistia video name in Planner. Another date's video is never used. |
| Missing YouTube link. Add it in Planner, or run this date's YouTube first. | Ship YouTube for that date, or type the link. |
| Attach a vertical video / the email thumbnail / the verse photo first. | Planner → attach the file, then ship again. |
| Cannot read the image. Use a JPEG, PNG or WebP file. | The thumbnail or verse photo isn't a real JPEG, PNG or WebP (a renamed HEIC, a cut-off export). Export it again and attach it. |
| File changed or unavailable. Attach it again. | The file moved or changed after you attached it. Attach it again. |
| Cannot read the video. Use a valid MP4, MOV, M4V or WebM file. | Export the video again in one of those formats. |
| Use a 9:16 vertical video for this series. | Attach a vertical export. |
| An entry changed during review. Check it and try again. | The day was edited while files were checked. Ship again. |
| Approve the title in Planner first. | Approve the current title, then ship again. |
| Published by staff. | Staff posted it by hand from the handoff; nothing to do. |
| This run already reached DESTINATION. Remove it there by hand for now… | Cancelling would only forget the run here and the next ship would post again. Leave it, or remove it in the destination. |
| The entry changed since this run was planned. Use Ship to all … | The row's **Retry** sends the old plan; **Ship to all** replaces the run with the current entry. |
| The entry changed after this run reached DESTINATION. Change it back to retry, or finish it there by hand. | Part of it is already out (one Vista profile, say). Retrying would mix old and new text, so undo the edit to retry, or finish the rest by hand. |
| DATE is already in the simulation. Cancel the original before replacing it. | Only from **Run selected**; **Ship to all** finds it instead. |
| Shorten the caption and footer to 2,200 characters. | Planner → Platform overrides → shorten the Vista caption. |
| Template X uses {{field}}, which doesn't exist. | Fix the series template (`dld series export`, edit, `dld series import`), then quit and reopen Airfold, which reads the series at start. Only that destination is blocked. |
| Daily simulation limit reached. Retry after midnight in America/Los_Angeles. | YouTube's practice upload budget is used up; ship again tomorrow. |
| Add a Claude key first: dld secrets set anthropic.api_key | Store the key (M6), or write the title yourself. |
| Claude rejected the key. Run: dld secrets set anthropic.api_key | Store a working key. |
| The title suggestions were cut off. Try again. | Try again, or write the title yourself. |

## Where logs and evidence live

- **The run's own log:** each row in Publishing → expand → **Practice log** and the request preview.
- **The database:** `~/Library/Application Support/Daily Life Distributor/state.db` (or `$DLD_DATA_DIR`). Table `simulation_jobs` holds each run's plan and checkpoint; `events` records every state change with its reason. `dld db status` shows the store's counts (practice runs aren't among them); `dld db backup <new-file>` copies the database to a file that doesn't exist yet.
- **Handoff packets:** the export folder chosen in **Staff handoff** (one folder per export, a `.txt` per destination and `Checklist.txt`).
