# Step 1.9 — Rock Daily Experience simulation

Open **Connections → Rock · Daily Experience → Connect practice channel → Open Publishing**. A run uploads the verse photo, then creates the Reflection, Vista and Spotlight sections and the "Daily Life [date]" parent. It links the three sections to the parent, then reads them back. It ends **Scheduled**: active on the date, in practice only.

When Planner has no Wistia video name, the run waits for the same date's Wistia run to reach Processed. It then polls Rock's media until that video ("app YYMMDD") appears, because an upload receipt alone can't unblock Spotlight (roadmap). The polls hold no transfer slot. The real wait is set in the series (`rock.mediaSynced`: every 5 minutes, for up to 3 days). In practice, each tick counts as one poll. A name typed in Planner means staff have already confirmed the sync, so the run doesn't wait.

- **Slow Rock sync** (Daily Experience only): the video takes five more polls to appear.
- **Dropped connection:** the reply to the Spotlight create is lost. The next step looks each section up by title and date, reuses the Spotlight it finds and creates only the parent.
- **Service outage:** a create fails three times. Retry continues from the sections already made, without uploading the photo again.
- **Expired login:** only Daily Experience disconnects.

## Decisions made

- A partial item resumes instead of being deleted, following the roadmap ("Resume a partial item after interruption"). The older guide text said to remove what the run created.
- Section fields come from the day (title, prayer, passage, scripture, photo credit) and from the series' Rock settings and text. They are not yet the legacy wording that step 1.5 will port. Every Rock id and attribute key is a placeholder.

## Gates

These are the same as [step 1.8](step-1.8.md).

## Known gaps

The sync check is simulated: how Rock syncs Wistia media, and whether REST can trigger the sync, is still M1's question. Structured (EditorJS) content, background-image upload and exact titles are not modelled.

## Next step needs

The answers to M1 and M2, then step 1.5's templates, so section text matches what the old app posted.
