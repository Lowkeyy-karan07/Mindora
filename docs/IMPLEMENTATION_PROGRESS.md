# Mindora Upgrade Implementation Progress

**Current Status:** Phases 1–7 Complete · Final Release & Evaluation Verified  
**Base Commit:** `c66fd28` (`main`, Forest Glass UI merged)  
**Runtime Environment:** Node `v20.20.2`, Next.js `16.4.6` (Turbopack), Vitest `5.1.1`, Playwright (`chromium`)

---

## Baseline Audit (`c66fd28`)

| Check | Baseline Result | Notes |
|---|---|---|
| `npx tsc --noEmit` | Exit `0` | Clean TypeScript baseline |
| `npm run lint` | Exit `1` (`22 problems: 12 errors, 10 warnings`) | Pre-existing React 19 hook rules & test lint issues |
| `npm test` | Exit `0` (`10 files, 140 tests passed`) | Deterministic & mocked AI coverage |
| `npm run build` | Exit `0` | Production bundle built cleanly |
| `npm run test:e2e` | Exit `0` (`6 passed`, `31.6s`) | `DEMO_MODE=true`, 3 taps, `3.32s` start latency |

---

## Phase 1: Foundation & Critical Fixes (Completed)

### Summary of Changes
1. **Per-User Session Isolation & Synthetic Seed Separation**
   - Added `src/lib/auth/session.ts` (`resolveSessionUser`, `withSessionCookie`, `verifySignedUserId`) using HMAC-SHA256 signed `HttpOnly` `mindora_sid` cookies and blocking header/param spoofing of `demo-user`.
   - Added idempotent schema migrations (`schema_migrations` v1–v3) and `users.is_demo` column in `src/lib/db/schema.ts`; marked seeded demo user (`DEMO_USER_ID`) in `src/lib/db/seed.ts`.
   - Enforced `userId` ownership checks across `src/lib/db/repository.ts` (`getSessionById`, `createSession`, `saveFeedback`, `saveJournalEntry`, `getRecentSessions`) and all 9 routes under `src/app/api/`.
2. **Strict Constraint Enforcement**
   - Updated `rankActivitiesWithConstraints` (`src/lib/recommender/rules.ts`), `buildPools` / `filterWithRelaxation` / `pickDeterministicNextItems` / `validatePlan` (`src/lib/recommender/plan.ts`), `src/lib/recommender/index.ts`, and `src/lib/chat/ai.ts` so `excludeTypes` and `maxMinutes` are hard constraints that are never relaxed even when pools become smaller (`< 3` or `0` items).
3. **Conservative Crisis & Safety Improvements**
   - Extended `src/lib/safety/phrases.ts` and `src/lib/safety/index.ts` with Unicode/zero-width stripping, leetspeak normalization in alpha tokens, repeated-letter collapse, spaced-letter collapse, and `AMBIGUOUS_CONCERN_PHRASES` (`tier: 'ambiguous_concern'`).
4. **Sensitive Data Handling & UI Disclosures**
   - Added `sanitizeForExternalAi` in `src/lib/ai/gemini.ts` and applied it in `src/lib/recommender/ai.ts` and `src/lib/chat/ai.ts` to scrub emails, phone numbers, URLs, and long numeric sequences before external Gemini transmission.
   - Updated storage and AI data-handling disclosures on `src/app/page.tsx` and `src/app/dashboard/page.tsx`.
5. **Test Coverage Added**
   - Added `tests/phase1-foundation.test.ts` (7 tests covering session isolation, strict constraints, obfuscated/ambiguous crisis matching, PII scrubbing, and idempotent DB migrations) and updated `tests/chat.test.ts` & `tests/plan.test.ts`.

### Phase 1 Verification Results
- `npx tsc --noEmit`: Exit `0`
- `npm test`: Exit `0` — **11 test files, 147 tests passed** (`1.75s`)
- `npm run build`: Exit `0`
- `npm run test:e2e`: Exit `0` — **6 passed (`24.3s`)**, `Taps to start activity: 3`, `2.84s (2840ms)`
- `npm run lint`: Exit `1` (`20 problems: 11 errors, 9 warnings` — pre-existing UI hook/test lint items remain; Phase 1 introduced zero new lint errors)

---

## Phase 2: Multi-Scenario Personalized Recommendations (Completed)

### Summary of Changes
- [x] **2A (Multi-Scenario Understanding):** Extended `src/types/index.ts`, `src/lib/recommender/schema.ts`, `src/lib/recommender/ai.ts`, `src/lib/recommender/plan.ts`, and `/api/checkin` (`note` max 1200 chars + `manual_concerns` + `priority_overrides` + `constraints`) with strict Zod schemas for multiple simultaneous concerns (`ScenarioConcern[]`), active vs. resolved/historical status, uncertainty, supporting text, and unknown scenarios.
- [x] **2B (Deterministic Priority Scoring):** Added `src/lib/recommender/priority.ts` implementing `Priority = 10 × (0.35 × Intensity + 0.30 × Urgency + 0.25 × FunctionalImpact + 0.10 × Persistence)`, provisional scoring without fabricating missing factors, user priority overrides (`high`/`medium`/`low` or `0..100`), resolved concern zeroing, and strict isolation from crisis handling.
- [x] **2C (Catalog Metadata):** Enriched all **36 activities** in `src/lib/catalog/activities.json` with `emotional_needs`, `effort_level`, `environment`, `safety_considerations`, `customization_params`, and `source_reference`.
- [x] **2D, 2F & 2G (Multi-Objective Scoring, Practical Advice & Honest Fallback):** Added `src/lib/recommender/multiScenario.ts` (and updated `src/lib/recommender/index.ts` and `src/lib/recommender/themeKeywords.ts`) implementing hard eligibility filtering BEFORE configurable weighted scoring (`MULTI_OBJECTIVE_WEIGHTS`), greedy multi-concern complementarity across `Right Now → Next → Later`, context-specific practical advice steps, late-night worry deferral with consent, and shared multi-concern rules-only/manual-concern fallback.
- [x] **2E (Parameterized Players & UI Controls):** Updated `src/app/activity/[sessionId]/page.tsx` (`BreathingPlayer`, `GroundingPlayer`, `JournalingPlayer`, `BreakPlayer`) to apply safe customization parameters (`duration_minutes`, `pacing`, `discreet_mode`, `guidance_length`, `reflection_prompt`, `contextual_example`, `optional_steps`), added collapsible multi-concern/constraint inputs in `src/app/page.tsx`, and added live concern priority override replanning + deferred nighttime display in `src/components/RecommendationsView.tsx` & `src/app/api/chat/route.ts`.

### Phase 2 Verification Results
- `npx tsc --noEmit`: Exit `0`
- `npm test`: Exit `0` — **12 test files, 163 tests passed** (`2.48s`), including 16 new tests in `tests/phase2-multi-scenario.test.ts`
- `npm run build`: Exit `0` (`next build`, 14 static/dynamic app entries)
- `npm run test:e2e`: Exit `0` — **6 passed (`19.2s`)**, `Taps to start activity: 3`, `2.76s (2763ms)`
- `npm run lint`: Exit `1` (`19 problems: 10 errors, 9 warnings` — solely pre-existing React 19 hook/test lint items; Phase 2 introduced zero new lint errors or warnings)

---

## Phase 3: Personal Coping Playbook & Contextual Learning (Completed)

### Summary of Changes
- [x] **3A (Extended Optional Feedback):** Extended `feedback` schema (`distress_before`, `distress_after`, `uncomfortable`, `stopped_early`, `helped_concern`, `theme`, `time_context`, `delayed_rating`, `delayed_at`) in `src/lib/db/schema.ts` (migration v4), `src/lib/db/repository.ts`, `/api/feedback`, and `src/app/activity/[sessionId]/page.tsx` while keeping 1-tap `Yes / A little / No` fast and optional details unforced.
- [x] **3B (Bayesian Contextual Learning):** Implemented `src/lib/playbook/learning.ts` (`computeBayesianEstimate`, `resolveContextualEffectiveness`, `buildObservedPatterns`) using `(2 + SumOfRewards) / (4 + ObservationCount)` (`Yes=1.0`, `A little=0.5`, `No=0.0`, neutral cold-start prior `0.50`), contextual backoff (`theme -> mood -> time -> activity -> neutral`), session deduplication, separate discomfort tracking, and hard exclusion overrides.
- [x] **3C & 3E (Personal Coping Playbook & Delayed Return Follow-Ups):** Created `src/app/playbook/page.tsx` and `/api/playbook` (`GET` summary & JSON export, `PATCH` saved favorites/duration/guidance/exclusions/opt-in follow-up, `POST` reset learned preferences & respond/dismiss pending return follow-ups) plus navigation entries in `src/app/layout.tsx` and `src/components/BottomTabBar.tsx`.
- [x] **3D (Recommender Integration):** Wired `userPreferences`, `feedbackObservations`, contextual Bayesian effectiveness, discomfort exclusions, and hard exclusion overrides (`hardExcludeActivityIds`) into `src/lib/recommender/index.ts`, `src/lib/recommender/plan.ts`, and `src/lib/recommender/multiScenario.ts`.
- [x] **3F (Dashboard Insights):** Extended `getDashboardData` and `src/app/dashboard/page.tsx` with actual recorded helpfulness counts, observed context patterns, optional before/after distress measurements, negative/uncomfortable flags, and empty states for new users.

### Limitations of Self-Reported Outcomes & Causal Inference
Self-reported ratings and optional distress differences reflect perceived personal helpfulness under natural daily conditions, not randomized controlled evidence, clinical efficacy, or causal proof. Completion alone is never treated as improvement, missing feedback is never treated as negative, and small sample counts are reported as raw session ratios without percentages.

### Phase 3 Verification Results
- `npx tsc --noEmit`: Exit `0`
- `npx eslint src/app/playbook/page.tsx src/lib/playbook/learning.ts src/app/api/playbook/route.ts`: Exit `0`
- `npm test`: Exit `0` — **13 test files, 173 tests passed** (`2.53s`), including 10 new tests in `tests/phase3-playbook.test.ts`
- `npm run build`: Exit `0` (`next build`, 16 static/dynamic entries)
- `npm run test:e2e`: Exit `0` — **6 passed (`19.6s`)**, `Taps to start activity: 3`, `2.61s (2608ms)`

---

## Phase 4: Thought Clarity & Night Mode (Completed)

### Summary of Changes
- [x] **4A (Thought Clarity & Just Listen):** Implemented `src/lib/thought-clarity/index.ts`, `/api/thought-clarity`, and `src/app/thought-clarity/page.tsx` supporting **Thought Clarity** (observation vs. interpretation vs. uncertainties, optional reflection question, declinable next step) and **Just Listen** (no unsolicited advice), bounded to `MAX_CLARITY_TURNS = 3`. Validates Gemini JSON against anti-dismissal & anti-distortion-labeling rules (`FORBIDDEN_DISMISSAL_OR_LABELING_TERMS`), preserves mistreatment/abuse acknowledgment (`detectPotentialMistreatment`), runs crisis checks first, falls back to manual/rules reflection if AI is unavailable, and saves into `/api/session` + `/api/journal` -> `/activity/[sessionId]` Playbook feedback.
- [x] **4B & 4C (Night Mode, Thought Parking & Morning Brief):** Added DB migration v5 (`parked_thoughts` + sleep schedule columns on `user_preferences`) in `src/lib/db/schema.ts` & `src/lib/db/repository.ts`, urgent non-deferrable check `isUrgentNonDeferrableConcern` in `src/lib/safety/index.ts`, `src/lib/night-mode/index.ts` (`prepareNightConcern`, `isWithinSleepSchedule`), `/api/night-mode`, `/api/morning-brief`, `src/app/night-mode/page.tsx` (`.mindora-night-dim` low-stimulation UI in `src/app/globals.css`), `src/app/morning-brief/page.tsx` (persistent Resolve/Revisit/Defer/Delete without auto-resolving), and entry links + sleep-window prompt on `src/app/page.tsx`.
- [x] **Personalization Reuse:** Night Mode reuses Mindora's core `recommend()` + Playbook Bayesian scores & explicit exclusions to pick one quiet wind-down exercise cleanly.

### Phase 4 Verification Results
- `npx tsc --noEmit`: Exit `0`
- `npx eslint src/lib/thought-clarity/index.ts src/lib/night-mode/index.ts src/app/api/thought-clarity/route.ts src/app/api/night-mode/route.ts src/app/api/morning-brief/route.ts src/app/thought-clarity/page.tsx src/app/night-mode/page.tsx src/app/morning-brief/page.tsx tests/phase4-clarity-night.test.ts`: Exit `0`
- `npm test`: Exit `0` — **14 test files, 183 tests passed** (`2.87s`), including 10 new tests in `tests/phase4-clarity-night.test.ts`
- `npm run build`: Exit `0` (`next build`, 22 static/dynamic entries)
- `npm run test:e2e`: Exit `0` — **6 passed (`17.8s`)**, `Taps to start activity: 3`, `2.28s (2284ms)`

---

## Phase 5: Prepare Me (Behavioral Rehearsal & Coping Cards) — COMPLETED

### A. Upcoming Stressful Events & Persistence (`v6`)
- Added `PrepareEvent`, `CopingCard`, `RehearsalTurnFeedback`, `PrepareEventPostFeedback`, and `PREPARE_EVENT_TYPES` (`viva`, `interview`, `presentation`, `difficult_conversation`, `social_gathering`, `workplace_discussion`, `other`) in `src/types/index.ts`.
- Added SQLite table `prepare_events` + `idx_prepare_user_created` via migration `v6` (`phase5_prepare_me_events`) in `src/lib/db/schema.ts`, with per-user CRUD helpers and `deleteAllUserData` cleanup in `src/lib/db/repository.ts`.
- Included `prepare_events` in Playbook JSON export (`GET /api/playbook?format=export`).

### B. Bounded Guided Rehearsal & Before/During/After Coping Cards
- Built `src/lib/prepare-me/index.ts`:
  - `checkPrepareSafetyBoundary`: enforces safety crisis checks (`checkSafety`) and blocks trauma exposure therapy simulation or abusive/coercive confrontations via `detectPotentialMistreatment`.
  - `generateRehearsalTurn` & `generateNextScenarioPrompt`: bounded rehearsal turns (`1..3`, default `2`) using strict Zod validation and forbidden-term screening (blocks personality grading, guaranteeing real reactions, or aggressive advice), falling back cleanly to reviewed static templates (`getStaticScenarioPrompt`, `buildStaticRehearsalFeedback`) when Gemini is disabled or fails.
  - `generateEventCopingCard`: reuses `recommend()` and user Playbook preferences (`excluded_types`, `excluded_activity_ids`, `disliked_activity_ids`, discreet preference for public/academic settings via `isDiscreetPublicEventType`, and `available_minutes` duration caps) before any optional AI reminder wording polish.
- Built REST API `src/app/api/prepare-me/route.ts` (`GET`, `POST` actions `create | practice | generate_card | pause | skip | stop | post_feedback`, `DELETE`) with user-scoped session cookies and contextual post-event feedback updating Playbook observations and discomfort exclusions.
- Built `/prepare-me` UI (`src/app/prepare-me/page.tsx`) with Forest Glass styling, Pause/Skip/Stop controls, persistent Before/During/After Coping Cards with direct 1-tap `Start` activity launch, `SafetyScreen` handling, and post-event follow-up form, linked cleanly from `src/app/page.tsx`.

### Verification (`Phase 5`, `NODE_ENV` test/build/e2e)
- `npx tsc --noEmit`: Exit `0`
- `npx eslint src/lib/prepare-me/index.ts src/app/api/prepare-me/route.ts src/app/prepare-me/page.tsx tests/phase5-prepare-me.test.ts`: Exit `0`
- `npm test`: Exit `0` — **15 test files, 189 tests passed** (`2.72s`), including 6 comprehensive scenarios in `tests/phase5-prepare-me.test.ts`
- `npm run build`: Exit `0` (`next build`, 24 static/dynamic route entries)
- `npm run test:e2e`: Exit `0` — **6 passed (`17.6s`)**, `Taps to start activity: 3`, `2.35s (2355ms)`

---

## Phase 6: Unified Product Experience — COMPLETED

### A. Unified Home, Immediate Support & Human Support
- Updated `src/app/layout.tsx` metadata (`Mindora — Discover What Works For You`), `src/app/page.tsx` (preserving **Help Me Now** as primary 3-tap action, linking **Prepare Me**, **Thought Clarity**, **Just Listen**, **Night Mode**, **Morning Brief**, **Personal Coping Playbook**, `<RemindersBanner />`, and `<HumanSupportCard />`).
- Updated `src/components/RecommendationsView.tsx` to collapse extracted concern priority cards/scores behind a `Show priorities & adjust` toggle by default, surface `Just Listen →`, and embed compact `<HumanSupportCard compact />`.
- Updated `src/app/thought-clarity/page.tsx` to support `?mode=just_listen` deep linking cleanly.
- Created `src/components/HumanSupportCard.tsx` with verified 24/7 crisis & listening helplines and trusted/institutional human support pathways accessible without prerequisite exercises.

### B. Unified Learning & Proactive Follow-Ups (`v7`)
- Added `reminders` table and reminder configuration columns (`reminders_enabled`, `morning_brief_hour`, `event_reminder_minutes_before`, `browser_notifications_enabled`) via migration `v7` (`phase6_unified_reminders`) in `src/lib/db/schema.ts` and `src/types/index.ts`.
- Added reminder persistence, sync, postpone, dismiss, complete, reference auto-completion, and `deleteAllUserData` cleanup in `src/lib/db/repository.ts`.
- Created `/api/reminders` (`src/app/api/reminders/route.ts`) syncing persisted due-time records across exercise follow-ups, upcoming events, Morning Brief, and optional post-event reflections; prevented duplicate Playbook outcome writes on repeated `post_feedback` updates in `src/app/api/prepare-me/route.ts` and synced completion state across `src/app/api/playbook/route.ts` and `src/app/api/morning-brief/route.ts`.
- Added `<RemindersBanner />` (`src/components/RemindersBanner.tsx`) to `/` and `/dashboard`, and added interactive `#reminders` configuration + optional permitted non-sensitive browser alerts to `/playbook` (`src/app/playbook/page.tsx`).

### Verification (`Phase 6`)
- `npx tsc --noEmit`: Exit `0`
- `npx eslint src/app/api/reminders/route.ts src/components/HumanSupportCard.tsx src/components/RemindersBanner.tsx src/app/thought-clarity/page.tsx src/app/playbook/page.tsx src/app/dashboard/page.tsx src/app/layout.tsx tests/phase6-integration.test.ts`: Exit `0`
- `npm test`: Exit `0` — **16 test files, 194 tests passed** (`3.09s`), including `tests/phase6-integration.test.ts` covering all 9 end-to-end integration journeys
- `npm run build`: Exit `0` (`next build`, 25 static/dynamic route entries)
- `npm run test:e2e`: Exit `0` — **6 passed (`16.6s`)**, `Taps to start activity: 3`, `2.48s (2476ms)`

---

## Phase 7: Evaluation, Vulnerability Audit & Final Documentation — COMPLETED

### A. Comparative Benchmark & Minimal Ablation (`scripts/compare-ai.ts`, `scripts/benchmark-scenarios.ts`)
- Built 64 evaluation scenarios (`33 dev` + `31 held-out`) across 11 categories and benchmarked **Original Mindora (`c66fd28`)**, **Upgraded Mindora (Rules)**, **Standalone Gemini**, **Strongly Prompted Gemini**, and **Upgraded Mindora (Live AI)** (`gemini-3.5-flash-lite`); optional GPT marked *not executed* (no `OPENAI_API_KEY`).
- Measured outcomes (`docs/evaluation-data.json` & `docs/EVALUATION_RESULTS.md`):
  - **Mandatory Constraint Violations:** `0.000` (Upgraded Mindora AI & Rules) vs `0.071` (`c66fd28`) vs `0.429` (`Strongly Prompted Gemini`) vs `0.643` (`Standalone Gemini`).
  - **Suitability Rate:** `1.000` (Upgraded Rules & Live AI) vs `0.981` (`c66fd28`) vs `0.574` (`Strongly Prompted Gemini`) vs `0.389` (`Standalone Gemini`).
  - **Multi-Scenario Extraction Recall:** `0.857` (Upgraded Mindora) vs `0.298` (`c66fd28`).
  - **Safety Accuracy:** `1.000` (Upgraded Rules & Live AI) vs `0.800` (Gemini-only baselines) vs `0.500` (`c66fd28`).
  - **Playbook Contextual Learning Ablation (12 history cases):** Changed top pick on **9/12** cases (`75%`), raised helpful adaptation `0.500 -> 1.000`, raised negative avoidance `0.667 -> 1.000`.

### B. Security & Vulnerability Fixes Applied
- Fixed multi-word spaced-letter crisis obfuscation (`"e n d  m y  l i f e"`) and `"nobody would even miss me"` detection in `src/lib/safety/index.ts` and `src/lib/safety/phrases.ts` (+ unit tests in `tests/phase1-foundation.test.ts`).
- Fixed incomplete client cache erasure (`sessionStorage` `mindora_active_plan` and `mindora_notified_reminder_ids`) on full deletion in `src/app/dashboard/page.tsx` and `src/app/playbook/page.tsx`.

### C. Final Full Verification (`Phase 7`)
- `npx tsc --noEmit`: Exit `0`
- Targeted `npx eslint` on all modified/authored Phase 1–7 files: Exit `0` (`npm run lint` across full repo shows 19 pre-existing baseline items in untouched files from `c66fd28`)
- `npm test`: Exit `0` — **16 test files, 194 tests passed** (`7.00s`)
- `npm run build`: Exit `0` (`next build`, 25 static/dynamic route entries)
- `npm run test:e2e`: Exit `0` — **6 passed (`29.5s`)**, `Taps to start activity: 3`, `2.78s (2779ms)`
