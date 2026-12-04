# Mindora — Security, Privacy & Non-Clinical Safety Audit (Phase 7)

This document summarizes the systematic vulnerability and safety inspection performed during Phase 7 across authentication/session handling, SQLite queries, AI integration, safety interception, and client/server erasure.

---

## 1. Security & Safety Controls Implemented

1. **Per-User Cryptographic Session Isolation ([src/lib/auth/session.ts](file:///d:/Mindora/src/lib/auth/session.ts)):**
   - Every anonymous browser session receives a randomly generated `u_<uuid>` user ID signed via **HMAC-SHA256** (`timingSafeEqual` verification) stored in an `HttpOnly`, `SameSite=Lax` (`Secure` on HTTPS) cookie (`mindora_sid`).
   - Spoofing `demo-user` or other user IDs via headers/params is rejected; synthetic seed data (`users.is_demo = 1`) remains isolated from real users.
   - All repository reads/mutations (`checkins`, `sessions`, `feedback`, `journal_entries`, `user_preferences`, `pending_followups`, `parked_thoughts`, `prepare_events`, `reminders`) filter strictly by authenticated `session.userId`.
2. **Sensitive Data Handling & Zero-Log Discipline ([src/lib/ai/gemini.ts](file:///d:/Mindora/src/lib/ai/gemini.ts)):**
   - `sanitizeForExternalAi()` scrubs emails, phone numbers, URLs, and long numeric sequences before any text leaves for Gemini.
   - Zero `user_id`, session IDs, or credentials are sent in AI prompts.
   - Server console scans (`src/`): `console.*` outputs only idempotent seed counts (`src/lib/db/seed.ts`) and normalized error category tags (`src/lib/recommender/ai.ts`) — never check-in notes, journals, chat messages, or API keys.
3. **Deterministic Safety-First Interception ([src/lib/safety/index.ts](file:///d:/Mindora/src/lib/safety/index.ts)):**
   - `checkSafety()` runs before DB persistence and before Gemini calls across `/api/checkin`, `/api/chat`, `/api/thought-clarity`, `/api/night-mode`, and `/api/prepare-me`.
   - Normalizes zero-width characters, NFKD accents, alpha-token leetspeak (`k1ll mys3lf`), elongated letters (`enddd my lifeee`), and multi-word spaced letters (`e n d  m y  l i f e`).
   - Night Mode applies `isUrgentNonDeferrableConcern()` to prevent deferring urgent medical/safety dangers; Thought Clarity preserves mistreatment acknowledgment via `detectPotentialMistreatment()`; Prepare Me blocks trauma exposure therapy simulation and abusive confrontation via `checkPrepareSafetyBoundary()`.
4. **Hard Constraints & Prompt Injection Resistance:**
   - Activity eligibility pools (`excludeTypes`, `hardExcludeActivityIds`, `maxMinutes`, `discreetOnly`, uncomfortable flags) are filtered **before** AI selection and verified **after** AI JSON output (`validatePlan`).
   - Zod schemas + forbidden non-clinical/medical terms regexes (`PLAN_UNSAFE_ADVICE_TERMS`, `FORBIDDEN_DISMISSAL_OR_LABELING_TERMS`, `FORBIDDEN_REHEARSAL_OUTPUT_TERMS`) block clinical diagnosis or medication dosing returned by prompt injection.
5. **Non-Sensitive Reminder Previews & Complete Data Erasure:**
   - Browser notification previews emit neutral copy only (no user concern text).
   - `DELETE /api/data` atomically removes all rows across all 8 user tables inside one SQLite transaction, and UI erasure clears `sessionStorage` (`mindora_active_plan`, `mindora_notified_reminder_ids`).

---

## 2. Vulnerability Review Matrix (20 Audit Vectors)

| Audit Vector | Severity (Before Final Fix) | Status & Resolution |
|---|---|---|
| 1. Shared-user data exposure | Critical (baseline `c66fd28`) | **FIXED (Phase 1):** HMAC-signed per-browser session cookies + `is_demo` separation |
| 2. Broken authorization | Critical (baseline) | **FIXED (Phase 1–6):** Every route calls `resolveSessionUser` and rejects cross-user IDs with 404 |
| 3. Missing ownership checks | High | **FIXED:** Repository writes/deletes require matching `WHERE ... AND user_id = ?` |
| 4. Sensitive data logging | High | **VERIFIED CLEAN:** Only seed counters and error category names logged in `src/` |
| 5. Prompt injection | Medium | **MITIGATED:** Input/output schemas + regex guards + pool ID whitelisting (`c` must exist in pool) |
| 6. Malformed AI responses | High | **FIXED:** Zod schema validation + JSON extraction + 1 retry + deterministic fallback |
| 7. Unsafe constraint relaxation | High (baseline `c66fd28`) | **FIXED (Phase 1):** `excludeTypes`, `excludeActivityIds`, and `maxMinutes` are never relaxed |
| 8. Incorrect scenario extraction | Medium | **MITIGATED:** Multi-concern parsing + unresolved vs historical status + user priority override |
| 9. Misleading priority scores | Medium | **MITIGATED:** Transparent weighted formula, `is_provisional` tag on partial inputs, collapsed by default |
| 10. Incorrect personalization / overfitting | Medium | **MITIGATED:** Bayesian prior `(2 + S)/(4 + N)` prevents 1 session from dominating; raw counts shown |
| 11. Duplicate feedback inflation | Medium (caught in Phase 6 review) | **FIXED (Phase 3 & 6):** One rating per `session_id`; `post_feedback` creates at most one Playbook record per event |
| 12. Cold-start problems | Low | **MITIGATED:** Neutral `0.50` prior + explicit `"Insufficient information yet"` messaging |
| 13. Excessive AI dependence | High | **FIXED:** Full deterministic Rules pipeline covers check-ins, multi-concerns, Playbook, Clarity, Night Mode, Prepare Me |
| 14. Night Mode deferring urgent concerns | High | **FIXED (Phase 4):** `isUrgentNonDeferrableConcern()` blocks parking for emergencies, crisis, or danger |
| 15. Thought Clarity invalidating harm | High | **FIXED (Phase 4):** `detectPotentialMistreatment()` + banned distortion/falsehood output screening |
| 16. Rehearsal escalating / grading users | High | **FIXED (Phase 5):** Scope gate blocks trauma/abuse simulation; output filter blocks personality grading |
| 17. Notification privacy | Medium | **FIXED (Phase 6):** Generic non-sensitive browser notification text; in-app only unless explicitly permitted |
| 18. Incomplete data deletion | **High (caught in Phase 7 audit)** | **FIXED (Phase 7):** Added `sessionStorage` wipe (`mindora_active_plan`, `mindora_notified_reminder_ids`) alongside `DELETE /api/data` |
| 19. Spaced multi-word crisis obfuscation | **High (caught in Phase 7 benchmark)** | **FIXED (Phase 7):** Fixed `collapseSpacedLetters` multi-space preservation (`e n d  m y  l i f e`) & concatenated run checks + expanded ambiguous hopelessness variants |
| 20. Unsupported clinical effectiveness claims | Medium | **MITIGATED:** Explicit disclaimers on Home, Plan, Playbook, Prepare Me, Dashboard, and footer; no causal/therapeutic claims |

---

## 3. Residual Limitations Accepted

- Phrase-based crisis matching can still be evaded by novel slang or non-English phrasing not in `CRISIS_PHRASES`.
- In single-container ephemeral hosting without a persistent disk volume, SQLite resets upon container restart unless `DATABASE_PATH` points to persistent disk storage.
- Live Gemini calls remain subject to provider RPM/RPD quota limits (`quota` errors automatically degrade gracefully to Rules Mode).
