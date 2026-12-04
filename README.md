# Mindora — Discover What Works For You

> **Disclaimer:** Mindora is an everyday non-clinical Mental Wellbeing AI Companion. It is not a therapist, medical service, diagnostic tool, or emergency service.

Mindora helps users discover, apply, and reuse personally helpful coping strategies across the lifecycle:

**Before — Prepare** (`/prepare-me`) · **During — Support** (`/` Help Me Now, `/thought-clarity`, `/night-mode`) · **After — Learn** (`/playbook`, `/dashboard`, `/morning-brief`)

Built on **Next.js 16.4.6 (App Router)**, **React 19**, **TypeScript**, **Tailwind CSS v4**, **SQLite (`better-sqlite3`)**, **Zod**, and optional **Google Gemini (`@google/genai`)** with full deterministic offline Rules Mode parity.

---

## Core Architecture & Positioning

> **The LLM understands and communicates. Mindora prioritizes, personalizes, executes, tracks, and adapts.**

- **Primary Innovation — Personal Coping Playbook:** Bayesian-smoothed contextual learning `(2 + SumOfRewards) / (4 + ObservationCount)` across theme, mood, and time-of-day with cold-start prior `0.50`, hard exclusion overrides, and separate discomfort tracking.
- **Multi-Scenario Personalized Recommendations:** Extracts multiple simultaneous concerns (`active` vs `historical/resolved`), scores priority (`Priority = 10 × (0.35 I + 0.30 U + 0.25 F + 0.10 P)`), enforces unbreakable constraints (`excludeTypes`, `maxMinutes`, `discreetOnly`, uncomfortable exclusions), and outputs **Right Now → Next → Later**.
- **Specialized Companion Modes:**
  - **Thought Clarity & Just Listen (`/thought-clarity`):** Bounded 3-turn observation/interpretation/uncertainty reflection plus zero-advice reflective listening.
  - **Night Mode & Morning Brief (`/night-mode`, `/morning-brief`):** Low-stimulation dim mode with urgency checks (`isUrgentNonDeferrableConcern`), user-approved thought parking, and persistent morning follow-up controls.
  - **Prepare Me (`/prepare-me`):** Bounded 1–3 turn behavioral rehearsal and persistent **Before / During / After** coping cards for viva, interview, presentation, workplace, social, or difficult conversations.
  - **Proactive In-App Follow-Ups & Reminders (`/api/reminders`):** Persisted due-time reminders covering exercise follow-ups, upcoming events, Morning Brief reviews, and post-event reflections with non-sensitive previews and optional explicitly permitted browser alerts while open.

---

## Setup & Verification Commands

1. **Install dependencies (Node `20.x`):**
   ```bash
   npm ci
   ```
2. **Configure `.env.local` (never commit secrets):**
   ```bash
   cp .env.example .env.local
   ```
   Set `DEMO_MODE=true` for zero-LLM deterministic Rules mode, or configure `GEMINI_API_KEY` + `DEMO_MODE=false` for live Google Gemini personalisation.
3. **Seed demo database & start:**
   ```bash
   npm run seed
   npm run dev
   ```
4. **Tests, Build, E2E & Phase 7 Comparative Evaluation:**
   ```bash
   npx tsc --noEmit     # TypeScript verification
   npm test             # Vitest unit & integration suite (16 files, 194 tests)
   npm run build        # Production build (25 routes)
   npm run test:e2e     # Playwright browser suite (6 tests, 3 taps to start activity)
   npm run check:ai     # Verify Gemini JSON health
   npm run compare:ai   # Run 64-scenario comparative benchmark + ablation study
   ```

---

## Privacy, Security & Per-User Isolation

- **Signed Cookie Sessions (`src/lib/auth/session.ts`):** Every browser session receives an HMAC-SHA256 `HttpOnly` cookie isolating user history (`u_<uuid>`) from synthetic demo records (`demo-user`).
- **Safety Gate First (`src/lib/safety/index.ts`):** Runs prior to DB persistence or AI calls, normalizing zero-width characters, leetspeak, elongated repeats, and spaced multi-word crisis phrases (`e n d  m y  l i f e`). Verified human support resources (`HumanSupportCard`) remain directly accessible without prerequisite exercises.
- **Complete Erasure:** `DELETE /api/data` atomically removes all check-ins, sessions, feedback, journals, preferences, parked thoughts, Prepare Me events, follow-ups, and reminders alongside browser `sessionStorage`.

---

## Documentation

- [System Architecture & Upgrade Roadmap (`docs/MINDORA_UPGRADE.md`)](docs/MINDORA_UPGRADE.md)
- [Implementation Progress (`docs/IMPLEMENTATION_PROGRESS.md`)](docs/IMPLEMENTATION_PROGRESS.md)
- [Phase 7 Comparative Evaluation & Ablation Results (`docs/EVALUATION_RESULTS.md`)](docs/EVALUATION_RESULTS.md)
- [Security, Privacy & Safety Audit (`docs/SECURITY_AND_SAFETY.md`)](docs/SECURITY_AND_SAFETY.md)
- [Documented Limitations (`docs/LIMITATIONS.md`)](docs/LIMITATIONS.md)
- [Software Requirements Specification (`docs/SRS.md`)](docs/SRS.md)
- [Plain-Language System Overview (`docs/SYSTEM_OVERVIEW.md`)](docs/SYSTEM_OVERVIEW.md)
- [Project Context Specification (`docs/PROJECT_CONTEXT.md`)](docs/PROJECT_CONTEXT.md)
