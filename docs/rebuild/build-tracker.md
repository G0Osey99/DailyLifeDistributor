# Rebuild — Build Tracker

> **LCBC scope update after step 1.2.** See the [revised roadmap](lcbc-roadmap.md) before continuing. Use manual date entry on one Mac and staff handoffs where an approved API is unavailable. The Excel planner and browser automation steps below are historical. Revise the remaining prompts before running them.

One row per step of `docs/rebuild/build-guide.md`. Each session fills in its own row (guide 1.3 rule 9).

| Step | Name | Status | PR | Log |
|---|---|---|---|---|
| 1.1 | Desktop scaffold, `dld doctor`, CI | done (Your check passed 2026-10-14) | [#117](https://github.com/G0Osey99/DailyLifeDistributor/pull/117) | [step-1.1](build-log/step-1.1.md) |
| 1.2 | Series config, store, task states, secrets | done (Your check passed 2026-10-14) | [#118](https://github.com/G0Osey99/DailyLifeDistributor/pull/118) | [step-1.2](build-log/step-1.2.md) |
| 1.3 | Manual day editor, media, previews and handoff | implemented locally, awaiting staff review | | [step-1.3](build-log/step-1.3.md) |
| 1.4 | Shared queue, Publishing and Connections | implemented locally, simulation only | | [step-1.4](build-log/step-1.4.md) |
| 1.5 | Titles and text templates | Implemented; live Claude call waits on M6 | | [step-1.5](build-log/step-1.5.md) |
| 1.6 | YouTube and Wistia connectors | Both simulations implemented, real connectors deferred | | [YouTube](build-log/step-1.4.md) · [Wistia](build-log/step-1.6.md) |
| 1.7 | Vista Social connector | Simulation implemented, real connector waits on M3 | | [step-1.7](build-log/step-1.7.md) |
| 1.8 | Rock REST client and Rock Email / SMS | Simulation implemented, real client waits on M1/M2 | | [step-1.8](build-log/step-1.8.md) |
| 1.9 | Rock Daily Experience and stock photos | Simulation implemented (no photo search), real client waits on M1/M2 | | [step-1.9](build-log/step-1.9.md) |
| 1.10 | Gate 1: one real day shipped as drafts | Rehearsed in practice mode; real run waits on M1–M6, M10 | | [step-1.10](build-log/step-1.10.md) · [runbook](runbook.md) · [audit](build-log/audit-1.5-1.10.md) |
| 2.1 | Electron shell, engine process, series setup | not started | | |
| 2.2 | Week board, approvals, preview | not started | | |
| 2.3 | Preflight, Ship, progress lanes, notifications | not started | | |
| 2.4 | Browser runner, Connections, login health, assisted mode | not started | | |
| 2.5 | Spotify for Creators connector | not started | | |
| 2.6 | Gate 2: a full week as drafts | not started | | |
| 3.1 | Verify and Pull a day | not started | | |
| 3.2 | Signed universal build and auto-update | not started | | |
| 3.3 | Legacy import, side by side, the switch to live | not started | | |
| 3.4 | Retire the legacy app | not started | | |

## Gates

| Gate | Criterion (plan "Roadmap") | Status | Date | Note |
|---|---|---|---|---|
| G0 | Every key and test result in hand | open | | |
| G1 | One real day shipped as drafts (1.10) | open | | |
| G2 | A full week as drafts (2.6) | open | | |
| G3 | Two clean weeks of drafts beside the old app (M13) | open | | |
| Live | Switched to live; first live week clean (M13), then 3.4 and M14 | open | | |
