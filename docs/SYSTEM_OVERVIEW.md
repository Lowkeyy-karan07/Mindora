# Mindora — System Architecture, Engineering Complexity & Feature Walkthrough

> **Purpose of this document:** A comprehensive technical overview and presentation guide explaining how **Mindora** was built, the engineering complexity behind its hybrid architecture, its safety and privacy invariants, and verified quality metrics.

---

## 1. Executive Summary: Why Mindora Is More Than an AI Wrapper

Most LLM demo apps pass user text directly to an API and render whatever comes back. **Mindora is engineered as a safety-critical, deterministic-first hybrid wellbeing system** where **the LLM proposes, while deterministic code constrains, guards, validates, repairs, and persists**.

Even if Google Gemini is completely offline, rate-limited (`503` / `429`), returns malformed JSON, or suggests something harmful or contradictory (such as recommending a *"25-Minute Focus Sprint"* at 3:00 AM when a user cannot sleep), Mindora catches the violation deterministically at the code boundary and seamlessly repairs only the violating slot—or falls back cleanly in under 5 milliseconds.

---

## 2. End-to-End Architecture

```mermaid
flowchart TD
    UI["Client UI (Next.js 16 + React 19 + Tailwind CSS 4)"]
    API["9 Node-Runtime API Routes (/api/* + Zod Validation)"]
    Safety["Pre-Execution Crisis Safety Gate (63 Boundary-Normalized Phrases)"]
    SafetyUI["Safety Screen (Crisis Helplines, Zero Storage, Zero AI Calls)"]

    subgraph Rec ["Hybrid Ordered-Plan Engine (Now -> Next -> Later)"]
        Scorer["Deterministic Scorer: mood_fit * 3 + feedback(-2..+2) - 24h penalty(-1.5)"]
        Pools["Theme-Free Pool Builder: now_pool (<=5 quick) & next_pool (<=8 balanced)"]
        Gemini["Google Gemini JSON Engine (8s Timeout, 1 Retry, Open-Ended Understanding)"]
        Guards["Code-Side Validators & Contradiction Guards (what_not_to_suggest + Late-Night Rule)"]
        Honest["Honest Rules Mode (6 High-Confidence Situations or Unmatched Mood Guidance)"]
    end

    Player["Multi-Modal Activity Player (Breathing / Grounding / Journal / Break + Stop)"]
    DB[("SQLite WAL Persistence (better-sqlite3, 5 Tables, 6 Indexes)")]

    UI -->|"POST /api/checkin or /api/chat"| API
    API -->|"Step 1: Always First"| Safety
    Safety -->|"Triggered"| SafetyUI
    Safety -->|"Clear"| Scorer
    Scorer --> Pools
    Pools -->|"AI On"| Gemini
    Gemini --> Guards
    Guards -->|"Valid or Partial Slot Repair"| UI
    Pools -->|"AI Off / Fallback"| Honest
    Honest --> UI
    UI --> Player
    Player -->|"Complete + Yes/A little/No Feedback"| DB
    DB -->|"Adapts Future Rankings"| Scorer
```

---

## 3. Core Features & How We Built Them

### 3.1 Low-Friction Guided User Journey (3 Taps, 1.18s)
- **Check-In (`/`):** Users select one of **5 affective moods** (`Anxious`, `Stressed`, `Sad`, `Overwhelmed`, `Okay`) and optionally enter a free-text note (strictly capped at **300 characters** via Zod).
- **Ordered Plan (`Now → Next → Later`):** Instead of overwhelming a stressed user with a long list, Mindora structures support into:
  1. **Calm Reflection + Identified Need Tag:** Warm, non-clinical acknowledgement (`<= 60` words) and need badge (e.g., `Looks like you need: rest`).
  2. **Your Situation Card:** A concise summary and *"What's in your control"* framing.
  3. **Right Now (`now`):** **1 quick micro-activity** (`<= 2 minutes`) tailored to the mood's relief goal (`calm` for `Anxious`/`Stressed`/`Overwhelmed`, gentle `lift` for `Sad`/`Okay`) with a custom 60-second instruction.
  4. **Next, When You're Ready (`next`):** **2 distinct follow-on activities** enforcing type diversity (max 2 of any activity type across all 3 slots; `Okay` never receives passive-only exercises).
  5. **Later Today (`later`):** **3 concrete everyday action steps** mapped to `now`, `today`, and `this_week` timelines plus a closing low-effort `next_step`.

### 3.2 Pre-Execution Crisis Safety Gate (`src/lib/safety/`)
- **Safety-First Guarantee:** [`checkSafety()`](file:///d:/Mindora/src/lib/safety/index.ts#L61-L83) runs **before** database insertion or any LLM call on both check-ins (`POST /api/checkin`) and follow-up chat (`POST /api/chat`).
- **False-Positive Resistance:** Normalizes Unicode (`NFKD`), hyphens, apostrophes, and punctuation into space-padded token boundaries across **63 curated crisis phrases** ([phrases.ts](file:///d:/Mindora/src/lib/safety/phrases.ts)), preventing false triggers on isolated benign words (e.g., *"kill"*, *"tired"*, *"my muscles hurt from workout"*).
- **Zero-Footprint Interception:** When triggered, the API returns `{ safety: true }` with **zero SQLite writes** and **zero Gemini calls**, immediately rendering [`SafetyScreen`](file:///d:/Mindora/src/components/SafetyScreen.tsx) with non-country-specific human crisis resources.

### 3.3 Curated Domain Catalog & Weighted Feedback Engine (`src/lib/catalog/`, `src/lib/recommender/rules.ts`)
- **36 Curated Activities ([activities.json](file:///d:/Mindora/src/lib/catalog/activities.json)):** Spanning 4 modalities (`breathing`, `grounding`, `journaling`, `break`), tagged with `duration_minutes`, `quick`, `relief` (`calm` | `lift` | `both`), weighted `mood_fit` (`1 | 2 | 3`, capped at `<= 3` moods per activity), `target_themes`, and domain tags (`work`, `study`, `focus_sprint`, `sleep`, `comfort`, `conflict`, etc.).
- **Feedback-Aware Scoring Formula:**
  $$\text{Score} = (\text{Mood Fit} \times 3) + \text{Feedback Preference} - \text{24h Recency Penalty} + \text{Weak Theme Tie-Breaker}$$
  - **Mood-Fit Dominance:** `mood_fit * 3` (`3`, `6`, or `9`) guarantees that bounded feedback (`-2` to `+2`) can never push a non-fitting activity (`fit = 0`) ahead of a strong mood match (`fit = 3`).
  - **Mood-Aware Feedback Weighting:** Feedback recorded under the same mood carries `1.0x` weight; feedback from a different mood carries `0.5x` weight.
  - **Anti-Repetition & Determinism:** Activities completed in the last 24 hours receive `-1.5`, with deterministic alphabetical tie-breaking by `activity.id`.

### 3.4 AI-First Open-Ended Understanding & Code-Side Contradiction Guards (`src/lib/recommender/ai.ts`, `plan.ts`)
Rather than trapping unpredictable user notes inside a closed list of keyword categories, Mindora separates **AI reasoning** from **code enforcement**:
- **Open-Ended Understanding Schema:** In a single structured JSON call, Gemini interprets the full raw note (time of day, urgency, life context) into:
  ```json
  {
    "main_concern": "...",
    "urgency": "low | medium | high",
    "time_context": "...",
    "constraints": ["..."],
    "what_not_to_suggest": ["studying", "caffeine", "screens", "focus sprint"]
  }
  ```
- **Theme-Free Candidate Pools (`buildPools`):** Keyword themes were removed from `buildPools` so unexpected notes (e.g., *"my phone broke and my trip is tomorrow"*, *"my pet is sick"*, *"job interview in an hour"*) always receive balanced general and situational options rather than being hijacked by brittle keywords.
- **Negation-Aware Contradiction Guards (`contradictsWhatNotToSuggest`):** Code inspects Gemini's chosen `now` activity, `next` activities, `now.instruction`, and `action_steps` against `what_not_to_suggest` (distinguishing helpful avoidance guidance like *"put your phone face down"* from contradictory suggestions like *"open your laptop"*).
- **Universal Late-Night Guard (`isLateNightOrSleeplessContext`):** Whenever a note or `time_context` signals late night or sleeplessness (e.g., *"3am, can't sleep, exam tomorrow"*), code deterministically blocks all activities tagged `work`, `study`, or `focus_sprint`—replacing **only** violating slots with the ranker's gentlest valid choice.

### 3.5 Honest Rules Mode (`src/lib/recommender/fallbackTemplates.ts`, `fallbackSituations.ts`)
- When AI is disabled (`DEMO_MODE=true`), unconfigured, or unreachable, Mindora avoids pretending to understand arbitrary text via brittle keyword traps (e.g., matching `"broke"` in `"my phone broke"` as financial debt).
- Specific rule templates are strictly limited to **6 high-confidence situations** (`sleep`, `exam`, `conflict`, `loneliness`, `romance`, `money`), with `sleep` taking precedence over `exam`.
- Unmatched notes receive calm, mood-based steps paired with the explicit disclosure *"Turn on AI mode to get suggestions based on your note."*—and the UI suppresses *"Based on what you wrote and how you feel"* unless `note_interpreted` is genuinely true.

### 3.6 Ephemeral Follow-Up Refinement Chat (`src/lib/chat/`)
- **Scoped In-Place Adjustments:** The *"Want to adjust these?"* panel adjusts **only** `now` and `next` activity cards while keeping `situation` and `later` steps intact, capped at **6 messages per session**.
- **Rule + AI Constraint Merging:** [`parseConstraints()`](file:///d:/Mindora/src/lib/chat/intent.ts#L14-L110) extracts `max_minutes`, `exclude_types`, `include_types`, `wants_swap`, `wants_why`, and `wants_steps` deterministically and merges them with optional Gemini intent within a **5,000ms timeout**, applying 3-stage progressive relaxation (`excludeActivityIds` $\rightarrow$ `maxMinutes` $\rightarrow$ types) so users never hit an empty state.
- **Zero-Persistence Privacy:** Chat messages remain strictly in React client state and are never written to SQLite or server logs.

### 3.7 Interactive Multi-Modal Activity Players & Dashboard (`src/app/`)
- **4 Modality Players (`/activity/[sessionId]`):** Synchronized animated breathing cycles (*Box 4-4-4-4*, *4-7-8*, *Physiological Sigh*), step-by-step grounding wizards, unpressured journaling (`/api/journal`), and countdown movement breaks—every player keeps a prominent persistent **Stop** control.
- **Dashboard & Right to Erasure (`/dashboard`):** Aggregates total sessions, completed sessions, mindful minutes, completion rate, mood distribution, feedback badges, and journal history, backed by atomic multi-table deletion (`DELETE /api/data`).

---

## 4. Technical Stack & Complexity Breakdown

### 4.1 Technology Choices
| Layer | Stack | Engineering Rationale |
| :--- | :--- | :--- |
| **Framework & UI** | Next.js `16.4.6` (App Router, Turbopack), React `19.3.0`, Tailwind CSS `4.3.3` | Unified SSR/CSR routing with strict Node-runtime isolation for server secrets and DB access |
| **Language & Validation** | TypeScript `^5`, Zod `^4.6.7` | End-to-end static types paired with runtime schema verification of untrusted client & LLM JSON |
| **Persistence** | SQLite via `better-sqlite3` `11.10.0` (WAL + Foreign Keys, no ORM) | Zero-latency synchronous prepared statements, atomic transactions, predictable single-file deployment |
| **LLM Integration** | `@google/genai` `^3.6.1` (`v1beta` JSON mode) | Single structured turn with `Promise.race` timeouts (`8s` plan / `5s` chat), 1 retry, zero-PII payloads |
| **Testing & QA** | Vitest `^5.1.1`, V8 Coverage, Playwright `^1.65.1` | Fast unit/mocked-AI suites + headless Chromium E2E verification in production mode |
| **Hosting & Security** | Render Web Service (`render.yaml`), Node `20.x` (`.node-version`), HTTP security headers | `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy`, startup auto-seed (`SEED_ON_START`) |

### 4.2 Codebase Scale & Algorithmic Complexity
- **Codebase Scale:** `39` source files (`11,543` lines under `src/`), `9` API route handlers, `5` indexed SQLite tables, `36` catalog activities, `63` crisis phrases, and `12` automated test suites.

| Subsystem | Time Complexity | Space Complexity | Bounded / Operational Guarantee |
| :--- | :--- | :--- | :--- |
| **Crisis Safety Gate** | $O(P \cdot L)$ | $O(P + L)$ | $P = 63$, $L \le 300$; executes in `< 1 ms` before DB/AI |
| **Rules Scoring & Pools** | $O(A \cdot S + A \log A)$ | $O(A)$ | $A = 36$, $S \le 20$ recent sessions; executes in `< 5 ms` |
| **AI Plan Call + Validation** | $O(1)$ network + $O(W \cdot (C + K))$ validate | $O(A + W)$ | Max 1 retry, hard `8,000 ms` abort, slot-level guard repair |
| **Chat Constraint Parser** | $O(M)$ + optional $O(1)$ AI call | $O(M)$ | $M \le 300$ chars, max 6 turns, hard `5,000 ms` timeout |
| **SQLite Operations** | $O(\log N)$ writes / $O(N)$ dashboard read | $O(N)$ | 6 composite indexes, WAL concurrency, atomic wipe |

---

## 5. Verification, Privacy & Engineering Rigor

- **Unit & Integration Suite (`npm run test:coverage`):** **140 / 140 tests passed** across `10` test files (`85.12%` statement coverage, `86.46%` line coverage, **`100%` coverage on `src/lib/safety/`**, `96.62%` on `src/lib/ai/gemini.ts`).
- **End-to-End Browser Tests (`npm run test:e2e`, Chromium, `DEMO_MODE=true`):** **6 / 6 journeys passed** in `11.8s`, verifying **3 taps** and **1.18s** start latency, crisis interception, follow-up chat filtering, breathing/grounding/journaling flows, feedback ranking feedback-loop updates, and data deletion.
- **Privacy & Compliance Guarantees:** Outbound Gemini JSON strictly omits `user_id`, timestamps, and session IDs; server logs omit all notes, chat messages, and raw LLM text (logging only error categories like `timeout`, `quota`, `bad JSON`, or `request error`); persistent clinical non-claim disclaimers appear across pages, cards, and chat.

---

## 6. Presentation Talking Points (Quick Q&A Reference)

1. **"How is this different from calling Gemini directly?"**  
   *Mindora treats the LLM as an untrusted planner inside a bounded sandbox: a deterministic safety gate runs first, theme-free ranking builds valid candidate pools, Zod verifies structure and word budgets, and code-side contradiction guards catch unsafe or late-night mistakes (such as study advice at 3am) before anything reaches the UI.*
2. **"What happens if the AI fails, times out, or has no API key?"**  
   *Every AI call sits behind an 8-second `Promise.race` timeout and falls back transparently to Honest Rules Mode—returning deterministic mood-goal plans in under 5ms and never fabricating note comprehension for unmatched notes.*
3. **"How does Mindora personalize over time without accounts or user tracking?"**  
   *Completed session feedback (`yes`, `a_little`, `no`) adjusts candidate scores using mood-weighted preferences (`1.0x` same mood, `0.5x` cross-mood) and 24h anti-repetition penalties, while `DELETE /api/data` wipes all user history in one atomic SQLite transaction.*
