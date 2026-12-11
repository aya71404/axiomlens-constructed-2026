# AxiomLens — Explorable STEM Misconception Monograph & Instrument Bench

> **ConstructEd 2026 Hackathon Submission** · Built in the editorial tradition of Bartosz Ciechanowski, Bret Victor's *Explorable Explanations*, and *Distill.pub*.

**AxiomLens** is a browser-native, 100% deterministic, zero-backend, zero-API-key **Counterfactual STEM Misconception Laboratory** that helps students and teachers uncover, quantify, and dismantle entrenched STEM misconceptions before memorizing formulas.

---

## Signature Differentiators

### 1. Archival Scientific Monograph & Brass Instrument Bench (+ Observatory Ink Mode)
- Designed as a sunlit, museum-grade **Paper Monograph** (`#F7F4EC` archival paper, `#FFFDF8` elevated parchment cards, 1px engineering drafting grid, `#141923` editorial ink, `#C83E2B` vermilion hypothesis ink, `#1B55C2` cobalt Newtonian ground truth, `#157347` botanical emerald verification, `#9A6B2F` warm brass) paired with `Newsreader`, `Plus Jakarta Sans`, and `IBM Plex Mono`, plus a 1-click **Observatory Ink** dark-mode toggle.
- Pure **Web Audio API Acoustic Instrument Engine (`src/utils/soundEngine.ts`)**: zero external audio files — synthesizes crisp mechanical micrometer detents on sliders, brass tether-release snaps, harmonic plucked strings mapped directly to call-stack depth, and warm transfer-mastery chimes (with a 1-click Header Mute/Unmute toggle).

### 2. Plate I — "Draw Your Prediction First" RK4 Orbital Bench (`src/labs/ImpetusLab.tsx`)
- Before releasing the tethered bob, the learner **sketches their predicted trajectory directly onto the 2x Retina parchment canvas** via mouse or touch as a vermilion dashed ink curve.
- Clicking **Release & Compare** integrates true orbital and force-free dynamics with a **4th-order Runge-Kutta (RK4)** solver, renders live point-to-point error bridges, computes the exact **RMS L2 Divergence (px & % of radius)** and initial exit angle, automatically classifies the drawn curve's historical misconception (*Medieval Impetus Carry-Over*, *Curved Momentum Decay*, *Centrifugal Radial Fling*, or *Straight-Down Velocity Reset*), and benchmarks against **Hestenes, Wells & Swackhamer (1992), *Force Concept Inventory*, *The Physics Teacher* 30(3):141–158**.
- Includes a live **Counterexample Sandbox** to vary orbital velocity $v_0$ and tether radius $R$.

### 3. Plate II — Eddy (1982) & Custom Natural-Frequency Bayesian Matrix (`src/labs/BayesLab.tsx`)
- Features 3 published/canonical presets — led by **Eddy's (1982) Harvard Medical School Mammography Study** (1.0% base rate, 79.2% sensitivity, 9.6% false-positive rate → 7.7% true posterior, where 95 of 100 physicians estimated 70–80%) — plus a **Live Custom Counterexample Builder** where teachers or students type any condition name and vary Base Rate (`0.01%–50%`), Sensitivity, and False-Positive Rate.
- A 1,000-particle spring-physics 2x Retina canvas immediately re-partitions citizens into True Positive (emerald), False Positive (vermilion), False Negative (brass), and True Negative clusters.

### 4. Plate III — 3-Trap Call-Tree & Stack-Frame Time Machine (`src/labs/RecursionLab.tsx`)
- Switch among **3 classic CS1 misconception traps** with forward/back scrubbing, Auto-Step playback, and harmonic pitch mapped to stack depth:
  1. **Factorial Stack Frames (`fact(n)`)**: simulated memory addresses (`0x1040`, `0x1080`, …) proving private per-frame `local n` bindings and return-time unwinding.
  2. **Exponential Fibonacci Call-Tree (`fib(n)`)**: live SVG call tree highlighting **redundant recomputed subcalls in vermilion** vs. a **1-click Memoization Cache toggle** turning cached hits **botanical emerald** with a live `memo = { ... }` table.
  3. **Binary Search Half-Interval (`bsearch`)**: live sorted-array interval strip showing `[lo .. mid .. hi]` shrinking logarithmically alongside isolated stack frames.
- Grounded in **Sorva (2013), *Notional machines and introductory programming education*, ACM TOCE 13(2), Article 8** and **Götschi, Sanders & Galpin (2003), SIGCSE**.

### 5. Plate IV — Custom `f(x, y)` Safe AST Contour & 3-Optimizer Race (`src/labs/GradientLab.tsx`)
- Embeds a **zero-`eval` Recursive-Descent Math Expression Parser (`src/utils/mathParser.ts`)** supporting `x, y, pi, e, sin, cos, tan, exp, abs, sqrt, ln, log, tanh, +, -, *, /, ^` while strictly rejecting unknown identifiers, property access, or injection payloads.
- Includes 4 mathematical presets (*Twin Local Minima*, *Saddle Trap*, *Narrow Rosenbrock Valley*, *Egg-Crate Oscillations*) plus live custom formula entry; clicking anywhere on the 2x Retina topographic contour map drops **Vanilla SGD (vermilion)**, **Momentum SGD (cobalt)**, and **Adam (emerald)** side-by-side.

### 6. Printable Classroom Evidence Certificate & Local Psychometric Telemetry (`src/components/TelemetryView.tsx`)
- Computes **Hake's Normalized Learning Gain ($g$)**, **Brier Metacognitive Calibration Score**, High-Confidence Trap counts, and an inline **Brier Calibration Reliability Curve SVG**.
- Includes **1-Click Print Classroom Evidence Certificate** (archival print-ready HTML/SVG report with learner/course header, Hake & Brier metrics, embedded calibration SVG, empirical divergence table, and published citations) plus **Pilot JSON Export** — 100% client-side with zero student PII leaving the browser.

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
- **McCloskey, M. (1983).** *Intuitive Physics.* Scientific American, 248(4), 122–130.
- **Eddy, D. M. (1982).** *Probabilistic reasoning in clinical medicine: Problems and opportunities.* In Kahneman, Slovic & Tversky (Eds.), *Judgment Under Uncertainty*. Cambridge University Press.
- **Gigerenzer, G., & Hoffrage, U. (1995).** *How to improve Bayesian reasoning without instruction: Frequency formats.* Psychological Review, 102(4), 684–704.
- **Sorva, J. (2013).** *Notional machines and introductory programming education.* ACM Transactions on Computing Education (TOCE), 13(2), Article 8.
- **Götschi, T., Sanders, I., & Galpin, V. (2003).** *Mental models of recursion.* ACM SIGCSE Bulletin, 35(1), 346–350.
- **Dauphin, Y. N., et al. (2014).** *Identifying and attacking the saddle point problem in high-dimensional non-convex optimization.* NeurIPS 2014.
