# Mindora Upgrade Architecture & Roadmap

## Vision & Core Philosophy

**Mindora** is a non-clinical, personalized mental wellbeing AI companion built on top of the existing Next.js 16 + TypeScript + React + Tailwind CSS v4 + SQLite + `@google/genai` architecture.

**Architectural Principle:**
> **The LLM understands and communicates. Mindora decides, optimizes, tracks, evaluates, and adapts.**

Mindora is strictly non-clinical. It is not a therapist replacement, diagnostic tool, or emergency response service. Crisis support and human-help pathways remain strictly deterministic and separated from heuristic priority scoring and recommendations.

---

## Baseline Repository Audit Findings (Commit `c66fd28`)

### Preserved Foundations
- **Framework & Toolchain:** Next.js 16.4.6 (App Router, Turbopack), React, TypeScript, Tailwind CSS v4, SQLite (`better-sqlite3`).
- **Recommendation Pipeline:** Curated 36-activity catalog (`src/lib/catalog/activities.json`: 4 breathing, 5 grounding, 19 journaling, 8 break activities), mood/theme keyword detection, deterministic `buildPools`, and Gemini (`@google/genai`) personalisation under the `Right Now → Next → Later` plan structure.
- **Interactive Players:** Dedicated `/activity/[sessionId]` page hosting Breathing, Grounding, Journaling, and Break players with explicit Stop/Exit and completion flows.
- **UI & Theme:** Mobile-first Forest Glass design system (`ui-forest`), bottom navigation bar, and ambient toggle with `prefers-reduced-motion` support.

### Resolved Documentation vs. Code Discrepancies
During the baseline audit of `c66fd28`, the following contradictions between repository docs and live code were identified:
1. `docs/PROJECT_CONTEXT.md` (not at repo root) described an older `+5` theme bonus and `suggestions` model, whereas live `src/lib/recommender/plan.ts` computes theme-independent `now_pool` / `next_pool` and validates `Right Now → Next → Later`.
2. `docs/SRS.md` referenced an `11-activity catalog`, whereas `src/lib/catalog/activities.json` actually contains **36 activities**.
3. `README.md` listed `137` unit tests, whereas actual `c66fd28` ran **140** passing tests across 10 Vitest files.

---

## Phased Upgrade Roadmap (Incremental Over Existing App)

### Phase 1: Foundation & Critical Fixes (Completed)
1. **Per-User Session Isolation & Demo Separation:**
   - Signed HMAC-SHA256 `HttpOnly` cookie sessions (`src/lib/auth/session.ts`) preventing `demo-user` spoofing.
   - `users.is_demo` separation and idempotent numbered migrations (`schema_migrations`) in `src/lib/db/schema.ts`.
   - User-scoped ownership enforcement across all API routes and `src/lib/db/repository.ts`.
2. **Strict Constraint Enforcement:**
   - Exclusions (`excludeTypes`, e.g., "no breathing exercises") and time limits (`maxMinutes`) are mandatory hard constraints in `rules.ts`, `plan.ts`, and `chat/ai.ts`. Conflicting constraints return fewer items instead of silently overriding exclusions.
3. **Conservative Crisis & Safety Improvements:**
   - Normalized text matching (zero-width stripping, alpha-token leetspeak decoding, elongated character collapse, spaced-letter collapse) and conservative `ambiguous_concern` handling in `src/lib/safety/`.
4. **Sensitive Data Handling & Honest Disclosures:**
   - `sanitizeForExternalAi` scrubs emails, phone numbers, URLs, and long numeric sequences before Gemini calls, alongside transparent storage and AI notices on `/` and `/dashboard`.

### Phase 2: Multi-Scenario Personalized Recommendations (Completed)
- **Multi-Scenario Understanding (`A`):** Extend singular `main_concern` to support multiple simultaneous concerns (e.g., exam stress + poor sleep + friend conflict + loneliness) with intensity, urgency, functional impact, persistence, emotional needs, constraints, supporting text, uncertainty, and active vs. resolved distinction under strict Zod validation. Support optional longer context notes alongside quick mood check-in.
- **Lightweight Priority Scoring (`B`):** Deterministic configurable formula `Priority = 10 × (0.35 × Intensity + 0.30 × Urgency + 0.25 × FunctionalImpact + 0.10 × Persistence)`, explicit provisional handling when factors are missing (no fabricated inputs), user priority overrides, and strict separation from crisis handling. No dependency graph in Phase 2.
- **Catalog Extension (`C`):** Add lightweight metadata (`emotional_needs`, `effort_level`, `environment`, `safety_considerations`, `customization_params`, concise verified technique references) to the 36 activities.
- **Weighted Scoring & Multi-Concern Planning (`D`):** Hard eligibility filtering BEFORE scoring, configurable weighted scoring (scenario priority relevance, mood/needs, user preferences, past helpfulness, time, environment, repetition), and greedy complementarity across `Right Now` (1 immediate), `Next` (0–2 complementary), and `Later` (practical steps / deferred concerns).
- **Personalized Exercise Delivery (`E`) & Practical Advice (`F`):** Pass safe customization parameters (`duration_minutes`, tailored reflection prompts, guidance length, discreet mode, pacing, optional steps) into `/activity/[sessionId]` players while preserving Stop/Skip controls; tailor non-clinical practical advice per scenario.
- **Honest Multi-Concern Rules Fallback (`G`):** Multi-theme detection + manual concern support running through the same deterministic recommender pipeline when AI is off or unavailable.

### Phase 3: Personal Coping Playbook & Adaptive Learning (Completed)
- **Extended Optional Feedback:** Preserved 1-tap `Yes / A little / No` plus optional distress before/after (`0–10`), `uncomfortable`, `stopped_early`, `helped_concern`, and delayed return follow-up without treating missing feedback as negative or completion as improvement.
- **Bayesian Contextual Learning (`src/lib/playbook/learning.ts`):** Uses `(2 + SumOfRewards) / (4 + ObservationCount)` (`Yes=1.0`, `A little=0.5`, `No=0.0`, neutral cold-start prior `0.50`) across theme, mood, time context, and overall history with deterministic contextual backoff, duplicate prevention per session, separate discomfort handling, and strict override by explicit exclusions.
- **Personal Coping Playbook (`/playbook`, `/api/playbook`, `/dashboard`):** Distinguishes observed patterns (reporting exact counts without misleading small-sample percentages), user-declared preferences/favorites/exclusions, and insufficient data; supports direct launch, preference editing, reset of learned weights, JSON export, optional 15–20 min return follow-ups, and complete deletion.

#### Limitations of Self-Reported Outcomes & Causal Inference
- Observed helpfulness counts and self-reported distress deltas reflect subjective experience at a moment in time—not randomized clinical trials, diagnostic outcomes, or causal proof that a specific exercise caused recovery. Mood shifts occur alongside rest, time passing, and external events; therefore Mindora uses Bayesian smoothing conservatively (`0.50` prior) and never claims clinical effectiveness.

### Phase 4: Thought Clarity & Night Mode (Completed)
- **Feature A — Thought Clarity (`src/lib/thought-clarity/index.ts`, `/thought-clarity`, `/api/thought-clarity`):**
  - Bounded structured reflection (`MAX_CLARITY_TURNS = 3`) distinguishing what the user reported happened, what they interpret it to mean, what remains uncertain, one optional reflection question, and one optional manageable next step.
  - Supports both **Thought Clarity** and **Just Listen** (empathetic reflection without unsolicited advice) modes, runs crisis and mistreatment/abuse detection (`detectPotentialMistreatment`), prohibits Gemini from dismissing beliefs as false or labeling cognitive distortions, provides manual/rules reflection fallback when Gemini is unavailable, and saves reflections & ratings directly into the existing journaling session + Playbook feedback pipeline.
- **Feature B — Night Mode, Thought Parking & Morning Brief (`src/lib/night-mode/index.ts`, `/night-mode`, `/morning-brief`, `/api/night-mode`, `/api/morning-brief`):**
  - Reuses `.forest-glass` theme tokens with a low-stimulation dim surface (`.mindora-night-dim` in `src/app/globals.css`), reduced animations, easy exit, and configurable sleep schedule auto-suggestion (`sleep_start_hour`, `sleep_end_hour`, `night_auto_suggest`).
  - Blocks crisis and urgent/dangerous concerns (`isUrgentNonDeferrableConcern`) from being parked; requires explicit user review and approval before persisting to `parked_thoughts`; offers one short eligible wind-down exercise via the core recommender + Personal Coping Playbook.
  - Morning Brief provides persistent controls (`Revisit`, `Defer`, `Resolve`, `Delete`) and never auto-resolves concerns or claims to treat insomnia.

### Phase 5: Behavioral Rehearsal & Communication Prep — **COMPLETED**
- Upcoming stressful event creator (`/prepare-me`) supporting viva, interview, presentation, difficult conversation, social gathering, workplace discussion, and other low-risk everyday scenarios.
- Bounded guided rehearsal (`1–3` turns) with compassionate feedback on emotional regulation, clear communication, uncertainty acknowledgment, and manageable next steps — strictly non-clinical, never grading personality/worth or predicting real reactions, with immediate **Pause**, **Skip**, and **Stop** controls and static template fallback when Gemini is unavailable.
- Persistent **Before / During / After** Coping Cards (`prepare_events` SQLite table + migration `v6`) reusing the core `recommend()` engine and Coping Playbook exclusions (`excluded_types`, `disliked_activity_ids`, discreet filtering, duration caps), plus optional post-event follow-up feeding contextual Playbook learning and safety boundaries blocking crisis/trauma/abuse confrontations.

### Phase 6: Unified Product Experience — **COMPLETED**
- Cohesive Forest Glass experience organized around *"Mindora — Discover what works for you · Before (Prepare) · During (Support) · After (Learn)"*, preserving **Help Me Now** as the primary 3-tap action alongside **Prepare Me**, **Thought Clarity / Just Listen**, **Night Mode / Morning Brief**, and **Personal Coping Playbook**.
- Immediate support view (`RecommendationsView`) keeps extracted concern details and numerical priority scores collapsed behind an on-demand toggle (`Show priorities & adjust`), surfaces **Just Listen** directly inside the support flow, and embeds an accessible `HumanSupportCard` with verified human/crisis resources requiring no prior exercise completion.
- Unified persisted reminders (`reminders` table + migration `v7`, `/api/reminders`, `RemindersBanner`, `#reminders` settings on `/playbook`) covering completed exercise follow-ups, upcoming `Prepare Me` events, Morning Brief reviews, and optional post-event reflections with non-sensitive previews, configurable times, enable/disable toggle, optional permitted in-app browser notifications, postpone/dismiss/delete controls, and single-outcome deduplication across Playbook learning.

### Phase 7: Comparative Evaluation, Vulnerability Review & Final Verification — **COMPLETED**
- **Comparative Benchmark (`scripts/compare-ai.ts` + `scripts/benchmark-scenarios.ts`):** Evaluated **64 scenarios** (`33 dev` + `31 held-out` across 11 categories) comparing `Original Mindora (c66fd28)` (executed from git archive), `Standalone Gemini`, `Strongly Prompted Gemini`, `Upgraded Mindora (Live AI)`, and `Upgraded Mindora (Rules)` (`GPT` baseline omitted honestly with zero configured credentials), plus a **12-case Playbook learning ablation**. Raw output saved to `docs/evaluation-data.json`.
- **Vulnerability Fixes Applied:**
  1. Preserved word breaks across multi-space obfuscated crisis phrases (`e n d  m y  l i f e`) + expanded `AMBIGUOUS_CONCERN_PHRASES` (`src/lib/safety/index.ts`, `phrases.ts`).
  2. Added client-side `sessionStorage` erasure (`mindora_active_plan`, `mindora_notified_reminder_ids`) on `Delete Everything` in `/dashboard` and `/playbook`.
- **Final Documentation:** Updated `README.md`, `docs/PROJECT_CONTEXT.md`, `docs/SRS.md`, `docs/SYSTEM_OVERVIEW.md`, `docs/MINDORA_UPGRADE.md`, and `docs/IMPLEMENTATION_PROGRESS.md`, and created `docs/EVALUATION_RESULTS.md`, `docs/SECURITY_AND_SAFETY.md`, and `docs/LIMITATIONS.md`.
