# Step 1.3 — Offline weekly editor

## Done

Launch [Airfold.command](../../../desktop/Airfold.command) on the development Mac or run `npm --prefix desktop start` with Node 24 and dependencies installed. The legacy launcher still opens Flask.

- Pick a date from the heading or select a day in the Monday–Sunday list. Command + Left or Right moves a day outside text fields. The editor autosaves in the desktop SQLite store.
- In Details, enter the title and description, then drop or browse for a video and email thumbnail. Keep the originals available. The app stores references and checks size and modification time on reopen and export.
- In Devotional, enter the passage, scripture, prayer, verse image and credit. In Links & timing, enter the confirmed YouTube link and synced Wistia reference, review the email footer and choose publish times. Spotify requires a manual time until configured.
- Choose a platform icon to inspect the rendered copy. The artwork on an empty preview is a placeholder. Expand the preview for copy controls and the destination shortcut.
- Staff handoff shows what is missing. Choose ready outputs for the selected date and export to a parent folder. Each export creates a fresh subfolder containing instructions, a checklist and shared media. Only confirm completion after staff have done the work. A change to rendered content, timing or media reopens the affected confirmation.

### Multi-date handoff

In **Staff handoff → Multiple dates**, select date rows, individual destination boxes or **Select entire week**. Selections carry over when navigating between weeks. A dash indicates a missing prerequisite. Hover for details. Bulk selection skips confirmed items, which can be included again by checking them individually. Use **Clear all** to start over.

Choose the parent folder once. Multiple dates produce one handoff with a chronological master checklist and a subfolder per selected date. Each subfolder has its own checklist, rendered copy and only the required media. Single-date exports keep the original flat layout. If a copy fails, the app removes the incomplete export and preserves earlier handoffs.

### Airfold desktop interface

Airfold is the working product name. The workspace identifies LCBC Church and the current series separately. The launcher, window title and Dock icon carry the product identity. The existing database location and series identifier stay unchanged so prior entries remain available.

The sidebar meter tracks how many of the week’s 42 destination packets have all required inputs. **Overview** shows scheduled times first, followed by destinations without times. Select a row to inspect its preview. Confirmed items are counted separately in this view. The offline editor never posts or reads live provider status.

## Decisions made

The revised LCBC roadmap replaces the original spreadsheet step. The renderer uses React and local Inter fonts. Electron runs with sandbox and context isolation. SQLite migration 002 adds manual content alongside historical sheet rows. Settings hold local media references. The app derives templates and default times from the daily-life series. New installs omit the sheet section. Legacy presets remain valid.

## Gates

- Desktop check passed with 175 tests passing and three opt-in tests skipped. The doctor reported 16 OK, eight warnings for missing credentials, zero failures and one informational result. Prompt checks passed.
- `npm --prefix desktop run test:editor` uses ffmpeg to create temporary fixtures and Playwright to drive Electron. Verified seven dates, all six previews, playback, single-date, nonconsecutive and week exports, confirmation and restart in an isolated profile. The 1070 × 700 layout includes a sidebar overflow assertion.
- Unit coverage in desktop/test/editor.test.ts includes missing prerequisites, year boundaries, edited confirmations, file changes, cleanup, output selection and preserving legacy data.

## Manual items

Review the editor with LCBC staff and verify the local schedule and footer defaults before using a packet. No platform credentials are required.

## Known gaps

Previews approximate the destination and use locally supplied links. Staff are responsible for checking media specifications, image rights, Rock sync and actual delivery. The editor does not schedule or publish. This is a development launcher. Signing and distribution remain later work.

## Next step needs

Use the same validated day and output functions for the simulated queue. Separate staff confirmation from provider verification and keep test deliveries separate from live records.
