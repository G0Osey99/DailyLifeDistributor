# Step 1.6 — Wistia simulation

Open **Connections → Wistia → Connect simulator → Open Publishing**. Run a sample or choose saved dates with vertical video. Switch destinations to prepare YouTube separately. Both share queue history and have independent connection states. Wistia runs use the series folder label and name template, currently Daily Life App and `app YYMMDD`. The request preview uses a synthetic folder ID.

The simulator models Wistia’s [multipart upload](https://docs.wistia.com/reference/getting-started-with-the-upload-api-1) and [encoding lifecycle](https://docs.wistia.com/docs/uploader). **Processed** means the local simulation reached ready. Staff must still verify sync in Rock and enter a real reference in Planner. The simulator never writes back IDs, confirms staff work, contacts a service or handles credentials.

- **Dropped connection** interrupts the upload before acceptance and repeats it from byte zero.
- **Service outage** simulates failed status checks. After three retries, Retry checks the same simulated media ID again.
- **Expired login** disconnects Wistia. Reconnect it and retry. YouTube stays available.

Migration 004 preserves existing simulation snapshots and checkpoints while adding a processed state. Run `npm --prefix desktop run check` and `npm --prefix desktop run test:editor`. The Electron test uses a temporary profile and checks a local clip, recovery, shared history and the original Spotlight reference.

Before enabling live work, verify folder permissions, media readback, handling of ambiguous upload responses, encoding failure and actual Rock sync in an isolated test folder.
