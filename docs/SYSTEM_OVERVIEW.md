# Mindora — Plain-Language Guide, Architecture & Evaluation Summary

> **Product Identity:** **Mindora — Discover what works for you.**  
> **Lifecycle:** **Before — Prepare** · **During — Support** · **After — Learn**

---

## 1. What Problem Mindora Solves

When people feel anxious before an exam, wide awake late at night, overloaded with multiple stressors, or unsure how to prepare for a high-pressure conversation, generic libraries and long open-ended chatbots increase decision fatigue.

Mindora provides structured, non-clinical coping support centered on a **Personal Coping Playbook**:
- **During Support (`Help Me Now`):** Check in in seconds, capture multiple simultaneous stressors in one note, keep complex priority numbers tucked away unless asked, and launch a personalized **1–2 minute Right Now reset** in **3 taps** (**~2.78s** measured in Playwright E2E).
- **Reflective Clarity (`Thought Clarity` & `Just Listen`):** Untangle what happened vs. what it feels like vs. what remains uncertain without labeling "cognitive distortions" or dismissing genuine harm—or choose **Just Listen** when advice is unwanted.
- **Night Calm (`Night Mode` & `Morning Brief`):** Offload nonurgent nighttime worries onto an explicit review-and-park card (blocking acute emergencies from being deferred) and pick one quiet wind-down activity.
- **Before Event (`Prepare Me`):** Practice short, bounded responses (`1–3` turns with Pause/Skip/Stop controls) for interviews, vivas, presentations, or workplace conversations alongside a saved **Before / During / After Coping Card**.
- **After Learning (`Personal Coping Playbook` & `Reminders`):** Every exercise, reflection, and event feeds into **one** Bayesian-smoothed coping profile (`(2 + R) / (4 + N)`) with hard exclusions, honest sample counts, configurable in-app reminders, and 1-click JSON export or full data deletion.

---

## 2. How Safety, Constraints & AI Work Together

> **The LLM understands and communicates. Mindora prioritizes, personalizes, executes, tracks, and adapts.**

1. **Deterministic Safety Gate First:** Crisis and severe hopelessness normalization runs before saving data or calling Gemini—catching spaced letters (`e n d  m y  l i f e`), leetspeak (`k1ll mys3lf`), and zero-width obfuscation locally with zero AI dependency.
2. **Accessible Human Support:** Verified 24/7 crisis lines and institutional human support options (`HumanSupportCard`) are open anytime without completing an exercise first.
3. **Hard Code Constraints Over Prompting:** In Phase 7 testing across **64 scenarios**, even a strongly prompted standalone Gemini model violated explicit time caps or excluded categories on **42.9%** of constrained cases. Mindora's pre/post validation layer reduced violations to **0.0%** (`0`), even when external AI quota failed and Rules Mode stepped in automatically.

---

## 3. Verified Quality & Phase 7 Evaluation Snapshot

- **Unit & Integration Suites (`npm test`):** **16 Vitest files, 194 tests passing**.
- **End-to-End Browser Suite (`npm run test:e2e`):** **6 Playwright tests passing** (`Taps to start activity: 3`, `2.78s` end-to-end).
- **Comparative Benchmark (`npm run compare:ai`, 64 scenarios: 33 dev / 31 held-out):**
  - Constraint violation rate: `0.000` (Upgraded Mindora) vs `0.071` (`c66fd28`) vs `0.429` (`Strongly Prompted Gemini`) vs `0.643` (`Standalone Gemini`).
  - Suitability rate: `1.000` (Upgraded Mindora Rules & Live AI) vs `0.574` (`Strongly Prompted Gemini`) vs `0.389` (`Standalone Gemini`).
  - Contextual Playbook Ablation: **9/12** top recommendations adapted; helpful-history recall rose from **50.0%** (no learning) to **100.0%** (with Playbook learning).

See [Evaluation Results](docs/EVALUATION_RESULTS.md), [Security & Safety](docs/SECURITY_AND_SAFETY.md), and [Limitations](docs/LIMITATIONS.md) for full details and honest constraints.
