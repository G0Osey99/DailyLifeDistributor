# Rebuild — Access and Phase 0 answers

> **LCBC scope update after step 1.2.** See the [revised roadmap](lcbc-roadmap.md) before continuing. Use manual date entry on one Mac and staff handoffs where an approved API is unavailable. The Excel planner and browser automation steps below are historical. Revise the remaining prompts before running them.

Non-secret answers from Part 4 of `docs/rebuild/build-guide.md`. **This repo is public: never put a key, token, password or private URL here.** Secrets go in the keychain with `dld secrets set <name>` (guide Part 5 §C).

## M1 — Rock REST key
- Key issued (yes / no / pending):
- Rock version:
- Security role covers the five channels and binary file upload (yes / no):
- What sends a Daily Life email / SMS item (a job on its start date while Sent = No?), and what stops it:
- Spotlight video picker: Rock's built-in media (Wistia media account) or a plugin:
- Media sync job: how often it runs; can it be triggered over REST:

## M2 — Rock test target for drafts
- Choice (a staging server / b test channels nothing sends from / none: Rock runs in plan form until the switch):
- Ids (channel ids; no private URLs):
- Drafts Wistia folder covered by Rock's media sync (yes / no):

## M3 — Vista Social API add-on
- Price:
- Video to Instagram Reels and Facebook supported:
- Media attached by (upload / public URL):
- Drafts supported:
- Schedule time format:
- Decision (API / staff handoff):

## M4 — Wistia
- Token created (yes / no):
- "Daily Life App" project hashed id:
- Drafts project ("DLD rebuild test") hashed id:
- Rock admin asked to include it in Rock's media sync (yes / no):

## M5 — YouTube
- Google Cloud project id (the one the old app uses):
- Consent screen "In production" (yes / no):
- Desktop OAuth client added (yes / no):

## M6, M7 — Claude, Unsplash, Pexels keys
- Stored in the keychain (yes / no for each):

## M8 — Spotify delivery
- Hosting provider and supported video delivery route:
- Show URL (only if it holds no private id):
- Publish time (New York):

## M10 — Real inputs (local paths only)
- Test folder:
- Synthetic manual day fixture:
- Media location available on the operator’s Mac:

## M12 — Legacy data copy (local paths only)
- Database copy:
- Credits files:
