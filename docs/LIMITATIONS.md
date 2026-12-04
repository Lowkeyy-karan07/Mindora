# Mindora — Documented Limitations & Ethical Boundaries

Mindora was evaluated empirically during Phase 7 to document not only what improved, but also what remains genuinely limited in the current system.

---

## 1. Non-Clinical Boundaries (Strict Scope)

- **Not Healthcare or Crisis Intervention:** Mindora is an everyday non-clinical coping support tool. It is **not** a licensed therapist, medical diagnostic device, suicide risk estimator, or emergency service.
- **No Causal Effectiveness Proof:** Self-reported `Yes / A little / No` ratings and optional before/after distress scores (`0–10`) reflect perceived immediate suitability under daily life conditions, **not** clinical trial outcomes. Mood shifts co-occur with time, rest, and external circumstances.
- **Zero Crisis Prediction:** Mindora's phrase detector is a safety circuit-breaker for known distress phrases and acute urgency keywords; it does **not** predict future self-harm or mental health crises.

---

## 2. Measured Technical & Modeling Limitations

1. **Multilingual & Novel-Slang Coverage in Rules Mode:**
   - Deterministic theme detection, multi-concern heuristics, and crisis normalization (`src/lib/safety/index.ts`, `src/lib/recommender/themeKeywords.ts`) currently cover English phrasing cleanly. Non-English check-ins or unfamiliar life events in strict offline Rules Mode fall back honestly to mood-based suggestions rather than pretending scenario comprehension.
2. **Live LLM Variability & Pool Override Trade-off (`hh-4` benchmark observation):**
   - Because Gemini chooses freely inside eligible `now_pool` / `next_pool` sets (consistency rate `0.667` vs `1.000` in Rules Mode) and can pick general cognitive/focus tasks (e.g., `25-minute-focus-sprint`) when they remain eligible in `next_pool`, live AI occasionally overlooks a subtle Playbook context match that deterministic Rules Mode selects (`hh-4`: live AI scored `0.833` vs Rules `1.000`).
3. **LLM API Quota & Latency Dependency:**
   - During the 64-scenario live benchmark on free-tier `gemini-3.5-flash-lite`, sustained burst traffic triggered provider `quota` limits during Stage 5, leaving live latency around `1947ms` mean / `6042ms` p95 (vs `10ms` mean / `17ms` p95 offline). Mindora recovers smoothly to deterministic Rules Mode on every quota/timeout/error event, at the cost of less nuanced phrasing for unseen scenarios.
4. **No Multi-Device Accounts or Server Background Push:**
   - Sessions are scoped per browser cookie (`mindora_sid`) rather than email/password cloud sync across devices. Clearing browser cookies starts a new session unless data was exported via JSON (`/api/playbook?format=export`).
   - Reminders use persisted SQLite due-time records (`reminders`) and fire in-app (with optional explicitly permitted browser `Notification` alerts while open). Mindora does **not** run background web-push workers when the browser or app is closed.
5. **No External GPT Comparison Executed:**
   - OpenAI credentials (`OPENAI_API_KEY`) were not configured in the workspace environment, so the optional GPT baseline is reported honestly as *not executed*.
6. **Pre-Existing Baseline ESLint Items:**
   - While all files authored or modified across Phases 1–7 pass `npx eslint` with 0 errors and 0 warnings (`MODIFIED_LINT:0`), `npm run lint` across the entire repo still exits `1` due to 19 pre-existing React 19 / test warnings carried in untouched baseline UI/test files (`MoodSelector.tsx`, `ForestAmbienceBackground.tsx`, `chat/ai.ts`, `ai.test.ts`, etc.).
