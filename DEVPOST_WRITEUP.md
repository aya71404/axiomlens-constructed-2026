# AxiomLens — Explorable STEM Misconception Monograph (ConstructEd 2026 Write-Up)

> **ConstructEd 2026 Submission Write-Up** aligned with the rubric (**30% Educational Problem**, **25% Creativity**, **25% Solution Quality**, **20% Evaluation & Planning**) including transparent AI-tool disclosure and strictly verified, real published education research citations.

---

## 1. The Educational Problem (30% — Clarity & Significance)

Across introductory STEM courses, learners routinely pass symbolic homework while retaining deeply entrenched, scientifically false mental models — an effect learning scientists identify as the **Illusion of Competence**. Four landmark bodies of peer-reviewed education research expose this gap:

- **Newtonian Mechanics (Hestenes, Wells & Swackhamer, 1992; Hake, 1998; McCloskey, 1983):** In Hake's landmark survey of 6,542 physics students across 62 courses (*Am. J. Phys.* 66:64–74), traditional passive lectures produced an average normalized gain of only $g = 0.23 \pm 0.04$ on the Force Concept Inventory, compared to $g = 0.48 \pm 0.14$ under Interactive Engagement. Students who compute $F = ma$ accurately still draw curved "impetus carry-over" trajectories when a tethered object is released from circular motion.
- **Bayesian Reasoning (Eddy, 1982; Gigerenzer & Hoffrage, 1995):** In David Eddy's Harvard Medical School study (*Judgment Under Uncertainty*, 1982), **95 out of 100 physicians** estimated the posterior probability of cancer after a positive mammogram (1% prevalence, 79.2% sensitivity, 9.6% false-positive rate) near 70–80%, nearly 10× higher than the exact 7.7% Bayesian posterior.
- **Introductory Computer Science (Sorva, 2013; Götschi, Sanders & Galpin, 2003):** Without a visible **Notional Machine** showing isolated activation records on the call stack (Sorva, *ACM TOCE* 13(2)), novice programmers project loop mental models onto recursion — assuming deeper calls overwrite a single shared `n` or that base cases exit the entire call chain immediately.
- **Non-Convex Optimization (Dauphin et al., 2014):** Learners over-generalize 1D convex calculus ($f'(x) = 0 \Rightarrow \text{minimum}$) to multi-dimensional ML loss surfaces, missing saddle plateaus and learning-rate oscillation divergence ($\eta > 2/L$).

**Why generic AI chatbots worsen this problem:** Asking a chat LLM to explain Bayes' theorem or recursion produces fluent prose that feels obvious while never eliciting the learner's prior belief, never creating **measurable cognitive conflict**, and never testing conceptual transfer.

---

## 2. What We Built: AxiomLens (25% Creativity + 25% Prototype Quality)

**AxiomLens** transforms diagnostic STEM learning into an **Archival Scientific Monograph & Brass Instrument Bench** (inspired by Bartosz Ciechanowski, Bret Victor's *Explorable Explanations*, and *Distill.pub* — featuring a warm archival Paper Monograph default plus an optional Observatory Ink dark mode). Every plate enforces a 4-stage **Predict → Observe Conflict → Diagnose → Transfer** protocol paired with live **"Build Your Own Counterexample"** sandboxes and pure **Web Audio API tactile acoustic feedback**:

1. **Plate I — "Draw Your Prediction First" RK4 Orbital Bench (`ImpetusLab.tsx`):**
   - Students literally **draw their predicted path directly onto the 2x Retina parchment canvas** (mouse or touch) as a vermilion dashed ink curve before clicking **Release & Compare**.
   - A real **4th-order Runge-Kutta (RK4)** solver animates the true cobalt Newtonian path alongside their hand-drawn curve, computes exact **point-to-point RMS L2 Divergence (px & % of radius)** and exit angle, automatically classifies the drawn curve (*Medieval Impetus Carry-Over*, *Curved Momentum Decay*, *Centrifugal Radial Fling*, *Straight-Down Velocity Reset*, or *Newtonian Alignment*), and benchmarks against **Hestenes, Wells & Swackhamer (1992)**.
   - Includes a live apparatus sandbox for orbital velocity $v_0$, tether radius $R$, and 0.35× slow-motion replay.
2. **Plate II — Eddy (1982) & Live Custom Bayesian Matrix (`BayesLab.tsx`):**
   - Ships with **Eddy (1982) Mammography**, **Rare Biomarker (1%/95%/5%)**, and **Airport Threat Scanner (0.1%)** presets PLUS a **Custom Counterexample Builder** where teachers/students enter any scenario name and adjust base rate (`0.01%–50%`), sensitivity, and false-positive rate.
   - A 1,000-particle spring-physics canvas dynamically re-clusters into True Positives (emerald), False Positives (vermilion), False Negatives (brass), and True Negatives.
3. **Plate III — 3-Trap Call-Tree & Stack-Frame Time Machine (`RecursionLab.tsx`):**
   - Switches across three classic CS1 misconception traps: **Factorial Stack Frames** (with distinct hex frame addresses), **Exponential Fibonacci Call-Tree** (redundant recomputed subcalls highlighted in vermilion vs. a **1-click Memoization Cache toggle** turning cache hits botanical emerald with live `memo` map inspection), and **Binary Search Half-Interval** (synchronized sorted array strip).
   - Step-forward/back scrubbing and Auto-Step playback map stack depth onto a pure Web Audio pentatonic harmonic pluck so learners *hear* frames push and unwind. Grounded in **Sorva (2013)**.
4. **Plate IV — Safe Zero-`eval` Custom `f(x, y)` Contour & 3-Optimizer Race (`GradientLab.tsx` + `mathParser.ts`):**
   - Embeds a custom **recursive-descent mathematical AST parser** (`src/utils/mathParser.ts`, strictly zero `eval` / zero `new Function`) supporting `x, y, pi, e, sin, cos, tan, exp, abs, sqrt, ln, log, tanh, +, -, *, /, ^` and rejecting invalid or injected syntax cleanly.
   - Includes 4 built-in presets (*Twin Local Minima*, *Saddle Trap*, *Narrow Rosenbrock Valley*, *Egg-Crate Oscillations*) plus arbitrary custom `f(x, y)` formulas; clicking anywhere on the 2x Retina topographic contour canvas races **Vanilla SGD**, **Momentum SGD**, and **Adam** simultaneously.
5. **Cross-Domain Concept Atlas & Deterministic Socratic Coach (`KnowledgeGraphView.tsx`, `DiagnosisSocraticPanel.tsx`):**
   - Maps empirical errors directly to published misconception cards with 1-line empirical citations, visualizes cross-domain transfers (e.g., *Newtonian Inertia → Gradient Momentum*), and guides learners through instant, zero-key, deterministic Socratic reconstruction and novel-context Transfer Checks.

---

## 3. Evaluation Plan & Printable Classroom Evidence Certificate (20% — Evaluation & Planning)

AxiomLens ships with built-in, privacy-first local psychometric instrumentation (`Evidence & Certificate` view) requiring zero servers or student PII:

### Live Implemented Metrics & Artifacts
1. **Hake's Normalized Learning Gain ($g$):**
   $$g = \frac{\text{Post-Transfer Mastery} - \text{Pre-Prediction Accuracy}}{1 - \text{Pre-Prediction Accuracy}}$$
   - Benchmarked directly against Hake (1998): Passive Lecture $g = 0.23 \pm 0.04$ vs. Interactive Engagement $g = 0.48 \pm 0.14$.
2. **Metacognitive Calibration (Brier Score) + Live Reliability Curve SVG:**
   $$\text{Brier} = \frac{1}{N} \sum_{i=1}^{N} \left(\frac{\text{confidence}_i}{100} - y_i\right)^2$$
   - Plotted live on an interactive Reliability Curve SVG distinguishing well-calibrated predictions from the overconfidence trap zone.
3. **1-Click Printable Classroom Evidence Certificate & Pilot JSON Export:**
   - Generates a clean, print-ready archival HTML/SVG certificate summarizing each misconception tested, predicted vs. empirical divergence (e.g., Sketch L2 px/% error, Bayesian Δ percentage points), embedded Brier Calibration Curve SVG, Hake gain, and literature citations — directly usable by STEM instructors for lab credit or diagnostic portfolios.

### Proposed 3-Phase Classroom Pilot Plan (No Fabricated Trial Data)
- **Phase 1 — Crossover Micro-Pilot (Weeks 1–3, planned $n = 40\text{–}60$ HS/Intro Undergrad learners):** Within-subject crossover comparing (A) text + standard LLM explanation vs. (B) AxiomLens Predict–Observe–Diagnose–Transfer plates, measuring immediate transfer accuracy, Brier calibration shift, and 14-day delayed retention.
- **Phase 2 — Educator Authoring & Classroom Aggregation (Weeks 4–6):** Open JSON schema for teachers to publish custom `f(x, y)` surfaces, custom Bayesian priors, and misconception rubrics while aggregating anonymized Pilot JSON exports into class-wide misconception distributions.
- **Phase 3 — Accessibility & OER Deployment (Weeks 7–10):** Full keyboard/ARIA narration for interactive canvas plates, multilingual localization, and LTI 1.3 LMS integration.

---

## 4. Technical Stack & Transparent AI Disclosure

- **Stack:** React 18, TypeScript 5.6, Vite 6, native HTML5 2D Canvas (2x Retina), SVG, pure Web Audio API, and a hand-written zero-`eval` recursive-descent math parser (`src/utils/mathParser.ts`). Zero backend dependencies; runs 100% client-side.
- **AI Assistance Disclosure (per ConstructEd 2026 guidelines):** AI coding assistants (Antigravity / Gemini) were used to accelerate TypeScript authoring, RK4/Canvas rendering loops, recursive-descent parser scaffolding, CSS monograph styling, and write-up drafting. All pedagogical structures (Predict–Observe–Diagnose–Transfer loop, real citations to Hestenes 1992, Hake 1998, Eddy 1982, Gigerenzer 1995, Sorva 2013, and Dauphin 2014), parser security tests, and production TypeScript/Vite build verification were explicitly directed and verified.
