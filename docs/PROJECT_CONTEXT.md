=== MINDORA SYSTEM CONTEXT SPEC (PHASES 1–7) ===
Product: Mindora — Personalized Mental Wellbeing AI Companion ("Discover what works for you.")
Lifecycle: Before (Prepare) -> During (Support) -> After (Learn).
Scope: Strictly non-clinical everyday coping decision support. NOT a therapist, diagnostic tool, or emergency response service.

Architectural Principle:
"The LLM understands and communicates. Mindora prioritizes, personalizes, executes, tracks, and adapts."

Stack & Runtime:
- Next.js 16.4.6 (App Router, runtime="nodejs" on SQLite API routes), React 19, TypeScript, Tailwind CSS v4 (Forest Glass UI), Zod, better-sqlite3 (`./data/mindora.db`, WAL mode, foreign keys ON), `@google/genai`, Vitest, Playwright.
- Auth & Isolation: HMAC-SHA256 signed `HttpOnly` session cookies (`mindora_sid` -> `u_<uuid>`). Synthetic seed user (`demo-user`, `users.is_demo = 1`) strictly isolated from browser sessions. No login walls.

Database Schema (`v1`–`v7` idempotent migrations tracked in `schema_migrations`):
- `users(id, is_demo, created_at)`
- `checkins(id, user_id, mood, note, created_at)`
- `sessions(id, user_id, checkin_id, activity_id, started_at, completed_at, completed)`
- `feedback(id, user_id, session_id, rating yes|a_little|no, mood, distress_before, distress_after, uncomfortable, stopped_early, helped_concern, theme, time_context, delayed_rating, delayed_at, created_at)`
- `journal_entries(id, user_id, session_id, prompt, text, created_at)`
- `user_preferences(user_id, saved_activity_ids, disliked_activity_ids, excluded_activity_ids, excluded_types, preferred_duration, preferred_guidance_length, followup_delay_minutes, followup_opt_in, sleep_start_hour, sleep_end_hour, night_auto_suggest, reminders_enabled, morning_brief_hour, event_reminder_minutes_before, browser_notifications_enabled, learning_reset_at, updated_at)`
- `pending_followups(id, user_id, session_id, activity_id, due_at, dismissed, answered_at, created_at)`
- `parked_thoughts(id, user_id, raw_concern, approved_summary, saved_context, next_step, status, sleep_window_used, created_at, updated_at)`
- `prepare_events(id, user_id, title, event_type, event_datetime, main_concern, preparation_goal, practice_intensity, max_turns, turns_completed, turns_json, coping_card_json, post_feedback_json, status, created_at, updated_at)`
- `reminders(id, user_id, kind, reference_id, title, action_href, due_at, status, postponed_count, created_at, updated_at)`

Catalog & Decision Algorithms:
- 36 curated activities in `src/lib/catalog/activities.json` with `mood_fit`, `relief`, `environment`, `effort_level`, `emotional_needs`, `customization_params`, and `source_reference`.
- Safety Gate (`src/lib/safety/index.ts`): Deterministic crisis + ambiguous concern detection (NFKD, zero-width stripping, alpha-token leetspeak, elongated repeats, multi-word spaced-letter collapse), mistreatment detection (`detectPotentialMistreatment`), and non-deferrable night urgency (`isUrgentNonDeferrableConcern`). Runs BEFORE persistence or LLM calls.
- Multi-Scenario & Priority (`src/lib/recommender/priority.ts`, `multiScenario.ts`): Extracts multiple simultaneous concerns (distinguishing active vs resolved/historical), scores `Priority = 10 × (0.35 I + 0.30 U + 0.25 F + 0.10 P)` with provisional flags and user overrides.
- Hard Eligibility Filtering: `excludeTypes`, `excluded_activity_ids`, `uncomfortable`, `maxMinutes`, and `discreetOnly` are NEVER relaxed.
- Personal Coping Playbook (`src/lib/playbook/learning.ts`): Single unified learning profile across immediate exercises, Thought Clarity reflections, Night Mode wind-down, and Prepare Me post-event feedback using Bayesian smoothing `(2 + SumOfRewards) / (4 + ObservationCount)` across `theme -> mood -> time -> activity -> neutral prior (0.50)`. Single feedback record per session / event prevents inflation.
- Specialized Flows:
  - Help Me Now (`/` -> `RecommendationsView` -> `/activity/[sessionId]` -> Feedback) keeping 3-tap start & priority details collapsed until requested.
  - Thought Clarity & Just Listen (`/thought-clarity`, `/api/thought-clarity`): 3-turn reflection separating observations, interpretations, and uncertainties without labeling cognitive distortions or dismissing mistreatment.
  - Night Mode & Morning Brief (`/night-mode`, `/morning-brief`): Low-stimulation dim view, blocks urgent/crisis parking, requires user approval before persisting, persistent unresolved tracking.
  - Prepare Me (`/prepare-me`, `/api/prepare-me`): Low-risk everyday rehearsal (1–3 turns, Pause/Skip/Stop) + persistent Before/During/After Coping Cards + post-event Playbook feedback.
  - Reminders (`/api/reminders`, `RemindersBanner`, `/playbook#reminders`): Persisted in-app schedules across all 4 sources with non-sensitive previews and optional permitted browser notifications while open.
- Privacy & Erasure: `sanitizeForExternalAi` strips emails/phones/URLs before Gemini; `DELETE /api/data` atomically wipes SQLite user data + client `sessionStorage`.
=== END SPEC ===
