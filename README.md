# AxiomLens — Explorable STEM Misconception Monograph & Instrument Bench

> **ConstructEd 2026 Hackathon Submission** · Built in the editorial tradition of Bartosz Ciechanowski, Bret Victor's *Explorable Explanations*, and *Distill.pub*.

**AxiomLens** is a browser-native, 100% deterministic, zero-backend, zero-API-key **Counterfactual STEM Misconception Laboratory** that helps students and teachers uncover, quantify, and dismantle entrenched STEM misconceptions before memorizing formulas.

**Live App:** [https://aya71404.github.io/axiomlens-constructed-2026/](https://aya71404.github.io/axiomlens-constructed-2026/)

---

## Signature Capabilities

### 1. Archival Scientific Monograph, Acoustic Instrument Engine & Teacher Sharing
- Designed as a sunlit **Paper Monograph** (`#F6F3EB` archival paper, `#FFFDF9` elevated parchment cards, 1px drafting grid, `#141923` ink, `#C83E2B` vermilion hypothesis ink, `#1B55C2` cobalt ground truth, `#157347` botanical emerald verification, `#9A6B2F` warm brass) paired with `Newsreader`, `Plus Jakarta Sans`, and `IBM Plex Mono`, plus a 1-click **Observatory Ink** dark-mode toggle.
- Pure **Web Audio API Acoustic Instrument Engine (`src/utils/soundEngine.ts`)**: synthesizes crisp micrometer detents, brass tether-release snaps, harmonic plucked strings mapped to call-stack depth, and transfer-mastery chimes.
- **1-Click Teacher Share Problem Links (`src/utils/shareCodec.ts`)**: encodes any custom plate configuration (360° orbit angle/speed/radius, Bayesian prevalence/sensitivity/FPR, recursion mode/`n`/memoization, or custom `f(x, y)` loss formula & drop point) into a strictly sanitized URL hash (`#plate=...`) with automatic `localStorage` session persistence across reloads.
- **Keyboard Shortcuts**: `Space` (Release / Run), `R` (Reset), `1`–`4` (Switch Plates I–IV), `M` (Mute / Unmute).

### 2. Plate I — 360° Orbital Release Bench & RK4 Integrator (`src/labs/ImpetusLab.tsx`)
- **Draggable 360° Release Gate** with a brass-and-ink compass reticle (5°/15°/45° vernier ticks & cardinal bearings) so learners test circular-release intuition from any orientation, not only 12 o'clock.
- **Draw Your Prediction First**: learners sketch their predicted path directly onto the 2x Retina parchment canvas as a vermilion dashed ink curve before clicking **Release & Compare**.
- Integrates tethered centripetal motion and force-free flight with a **4th-order Runge-Kutta (RK4)** solver, displays a live **RK4 kinetic energy-conservation drift readout (`ΔE/E₀`)** alongside point-to-point **RMS L2 Divergence (px & % of radius)** and exit angle, triggers a **glowing tether-snap spark burst** the exact frame tension drops to zero, and toggles orthogonal **velocity/centripetal vector decomposition (`vₓ, vᵧ, F_c → 0`)**.
- Grounded in **Hestenes, Wells & Swackhamer (1992), *Force Concept Inventory*, *The Physics Teacher* 30(3):141–158**.

### 3. Plate II — Eddy (1982) & Natural-Frequency Bayesian Matrix (`src/labs/BayesLab.tsx`)
- Features canonical presets led by **Eddy's (1982) Mammography Study** (1.0% prevalence, 79.2% sensitivity, 9.6% false-positive rate → 7.7% true posterior, where 95 of 100 physicians estimated 70–80%) plus a **Custom Counterexample Builder** (base rate `0.05%–35%`, sensitivity, FPR).
- **1,000-Particle Spring-Physics Canvas** with smooth migration trails, **individual person inspection** (hover or click any dot to inspect e.g. `Person #417 — Healthy · False Positive`), a toggleable translucent **Natural-Frequency Split-Bar Overlay**, and a live **Likelihood Ratio (`LR+ = TPR/FPR`) & Log-Odds Bayesian Update strip**.
- Grounded in **Eddy (1982)** and **Gigerenzer & Hoffrage (1995), *Psychological Review* 102(4):684–704**.

### 4. Plate III — Call-Tree & Stack-Frame Time Machine (`src/labs/RecursionLab.tsx`)
- Switches across **Factorial (`n = 3..6`)**, **Fibonacci + Memoize (`n = 3..7`)**, and **Binary Search** (selectable hit/miss targets) with forward/back scrubbing, Auto-Step playback, and harmonic pitch mapped to stack depth.
- **Clickable Bezier Call-Tree** synced directly to isolated stack frames anchored at downward-growing addresses (`0x7FF0`, `0x7FB0`, …) with active stack-frame pulse and a live **`O(2ⁿ)` vs `O(n)` memoized call-savings badge**.
- Grounded in **Sorva (2013), *Notional machines and introductory programming education*, ACM TOCE 13(2), Article 8**.

### 5. Plate IV — Safe AST `f(x, y)` Contour, Live Hessian HUD & 3-Optimizer Race (`src/labs/GradientLab.tsx`, `mathParser.ts`, `mathCurvature.ts`)
- Embeds a **zero-`eval` Recursive-Descent Math Expression Parser (`src/utils/mathParser.ts`)** supporting `x, y, pi, e, sin, cos, tan, exp, abs, sqrt, ln, log, tanh, +, -, *, /, ^` while strictly rejecting unknown identifiers or code injection.
- Embeds an analytical **2×2 Hessian & Curvature Analyzer (`src/utils/mathCurvature.ts`)** computing central-difference `∇f(x, y)`, symmetric Hessian `H`, exact closed-form eigenvalues `λ₁, λ₂`, principal curvature axes, condition number `κ`, stability limit `η_max = 2/L`, and local classification (`Convex Bowl`, `Saddle Point`, `Concave Peak`, `Flat`) in a live **Cursor Hover Hessian HUD** on ANY user-entered formula.
- Supports **click-anywhere multi-drop basin comparison** (up to 4 simultaneous drops), **glowing optimizer comet trails** (`SGD`, `Momentum`, `Adam`), and an embedded compact **3-curve Loss-vs-Step SVG sparkline HUD**.
- Grounded in **Dauphin et al. (2014), NeurIPS**.

### 6. Printable Classroom Evidence Certificate & Multi-Student Cohort Aggregator (`src/components/TelemetryView.tsx`)
- Computes **Hake's Normalized Learning Gain (`g`)**, **Brier Metacognitive Calibration Score**, High-Confidence Trap counts, and an inline **Brier Calibration Reliability Curve SVG**.
- Includes **1-Click Print Certificate** (archival HTML/SVG report), **Export Pilot JSON**, and a **Multi-Student Cohort JSON Dropzone** where instructors drop 1..N exported learner JSON files locally to aggregate real class-wide Hake `<g>`, mean Brier calibration, binned reliability curve, and per-plate misconception distributions — with zero server uploads and zero fabricated data.

---

## Running Locally

```bash
npm install
npm run dev      # Local Vite dev server
npm run build    # TypeScript typecheck + production bundle
```

---

## Published Education Research Grounding

- **Hestenes, D., Wells, M., & Swackhamer, G. (1992).** *Force Concept Inventory.* The Physics Teacher, 30(3), 141–158.
- **Hake, R. R. (1998).** *Interactive-engagement versus traditional methods: A six-thousand-student survey of mechanics test data for introductory physics courses.* American Journal of Physics, 66(1), 64–74.
- **Eddy, D. M. (1982).** *Probabilistic reasoning in clinical medicine: Problems and opportunities.* In Kahneman, Slovic & Tversky (Eds.), *Judgment Under Uncertainty*. Cambridge University Press.
- **Gigerenzer, G., & Hoffrage, U. (1995).** *How to improve Bayesian reasoning without instruction: Frequency formats.* Psychological Review, 102(4), 684–704.
- **Sorva, J. (2013).** *Notional machines and introductory programming education.* ACM Transactions on Computing Education (TOCE), 13(2), Article 8.
- **Dauphin, Y. N., et al. (2014).** *Identifying and attacking the saddle point problem in high-dimensional non-convex optimization.* Advances in Neural Information Processing Systems (NeurIPS 2014).
