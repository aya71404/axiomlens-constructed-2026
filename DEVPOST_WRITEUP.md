# AxiomLens — Counterfactual Misconception Laboratory (ConstructEd 2026 Submission Write-Up)

> **Ready-to-paste Devpost Submission Write-Up** (strictly aligned with the ConstructEd 2026 rubric: **30% Educational Problem**, **25% Creativity**, **25% Solution Quality**, **20% Evaluation & Planning**, including transparent AI-tool disclosure).

---

## 1. The Educational Problem (30% — Clarity & Significance)

Across STEM education, learners routinely pass homework and standardized quizzes while holding deeply entrenched, scientifically false mental models — an issue learning scientists call the **Illusion of Competence**. Classic large-scale studies demonstrate this starkly:

- **Newtonian Mechanics (Hestenes et al., 1992; Hake, 1998):** Across 6,542 physics students in 62 courses, traditional passive instruction achieved an average normalized learning gain of only $g = 0.23 \pm 0.04$ on the Force Concept Inventory. Even students who calculate $F = ma$ flawlessly still predict that an object released from circular motion will keep curving due to "acquired impetus" (McCloskey, 1983).
- **Probabilistic Reasoning (Kahneman & Tversky, 1973; Gigerenzer & Hoffrage, 1995):** Even trained physicians routinely misestimate $P(\text{Disease} \mid \text{Positive Test})$ by 5× because they confuse sensitivity with posterior probability and neglect base rates.
- **Computer Science (Götschi, Sanders & Galpin, 2003):** Novice programmers map loop mental models onto recursion, believing deeper calls overwrite a shared local variable `n` or that hitting a base case immediately terminates the entire call chain.
- **Optimization & ML Intuition (Dauphin et al., 2014):** Students generalize 1D parabolic calculus ($f'(x) = 0 \Rightarrow \text{minimum}$) to high-dimensional non-convex landscapes, failing to anticipate learning-rate oscillation divergence or flat saddle plateaus.

**Why existing EdTech and generic AI tutors fail:** Modern LLM wrappers accelerate *answer generation*, which *worsens* passive fluency. When a student asks a chatbot "explain Bayes' theorem" or "why does a puck fly tangent?", the explanation sounds obvious, never triggers **cognitive conflict**, and leaves the underlying misconception completely intact.

---

## 2. What We Built: AxiomLens (25% Creativity + 25% Prototype Quality)

**AxiomLens** is a browser-native **Counterfactual Misconception Laboratory** uniting all three ConstructEd 2026 themes (*Understand & Diagnose*, *Explain & Explore*, *Support & Empower*). Rather than lecturing or administering rote multiple-choice quizzes, every module enforces a rigorous 4-stage **Predict–Observe–Diagnose–Transfer (PODT)** learning loop:

1. **Commit & Calibrate (Predict):** Before seeing any explanation, the learner commits an explicit mental-model prediction *and* sets a **Confidence Calibration slider (10–100%)**. This surfaces the most dangerous failure mode in education: **High-Confidence Misconceptions** (wrong prediction at $\ge 70\%$ confidence).
2. **Counterfactual Side-by-Side Observation (Observe):** Real-time interactive Canvas & DOM simulations animate the learner's **vermilion ghost prediction** simultaneously alongside **cobalt ground-truth dynamics** across four foundational STEM labs:
   - **Orbital Release Lab (Physics):** 60fps tether-release simulator comparing curvilinear impetus / radial flinging ghosts against Newton's First Law tangent trajectory with velocity vectors and slow-motion inspection.
   - **Base-Rate Matrix Lab (Probability):** Dynamic 1,000-person natural-frequency icon matrix visually contrasting True Positives vs. False Positives, plus live counterfactual sliders for prevalence, sensitivity, and false-positive rate.
   - **Call-Stack Time Machine (Computer Science):** Step-by-step forward/backward call-stack frame tower with synchronized code-line highlighting proving lexical scope isolation (`n = 4, 3, 2, 1`) and return-time unwinding.
   - **Saddle & Momentum Lab (Calculus & ML):** Real-time non-convex loss-landscape race contrasting Vanilla Gradient Descent stalling in a local saddle trap against Momentum SGD escaping into the global basin, with interactive learning-rate divergence controls ($\eta > 2/L$).
3. **Research-Grounded Misconception Diagnosis & Cross-Domain Knowledge Graph (Diagnose):** A deterministic diagnostic engine maps prediction errors to 8 named cognitive misconceptions cited directly from education literature, updating a live **Interactive Concept & Misconception Knowledge Graph** that even reveals cross-domain transfers (e.g., *Newtonian Inertia $\rightarrow$ Gradient Momentum*).
4. **Hybrid Socratic Reconstruction & Novel Transfer Verification (Support & Empower):** Guided zero-key Socratic micro-dialogues lead the learner to derive the contradiction themselves, followed by a **novel-context Transfer Check** (e.g., airport anomaly scanners, grinding-wheel sparks, recursive print order) to prove durable conceptual change — plus an **optional BYOK (Bring Your Own Key) live LLM Socratic tutor** that runs purely client-side without locking out judges or classrooms that lack API keys.

---

## 3. Evaluation Plan & Classroom Pilot Roadmap (20% — Depth of Evaluation & Planning)

AxiomLens ships with built-in, privacy-first **local-only Learning Science Telemetry** (`Learning Telemetry` tab + one-click JSON export) designed to support formal classroom evaluation without collecting PII:

### Quantitative Evaluation Metrics (Implemented Live in Prototype)
1. **Hake's Normalized Learning Gain ($g$):**
   $$g = \frac{\text{Post-Transfer Mastery} - \text{Pre-Prediction Accuracy}}{1 - \text{Pre-Prediction Accuracy}}$$
   - *Benchmark Target:* Achieve $g \ge 0.48$ (matching Hake's Interactive Engagement upper band vs. $g \approx 0.23$ for passive lecture).
2. **Metacognitive Calibration (Brier Score):**
   $$\text{Brier} = \frac{1}{N} \sum_{i=1}^{N} \left(\frac{\text{confidence}_i}{100} - y_i\right)^2$$
   - Tracks whether learners become better calibrated about what they truly know vs. false fluency.
3. **High-Confidence Misconception Resolution Rate:** Percentage of errors made at $\ge 70\%$ confidence that subsequently pass novel-context transfer checks.

### 3-Phase Pilot & Scaling Plan
- **Phase 1 — Classroom A/B Micro-Pilot (Weeks 1–3, $n = 40\text{–}60$ HS/Intro Undergrad students):** Randomized crossover study comparing (A) text + standard LLM explanation vs. (B) AxiomLens PODT labs, measuring immediate transfer score AND 14-day delayed retention.
- **Phase 2 — Teacher Authoring Schema (Weeks 4–6):** Package the `curriculum.ts` misconception taxonomy into a declarative JSON spec so physics/CS/math educators can author new counterfactual labs and inspect anonymized class-wide misconception heatmaps.
- **Phase 3 — Accessibility & Open OER Packaging (Weeks 7–10):** Add full keyboard navigation + ARIA live descriptions for Canvas simulations, Spanish/Mandarin localization, and SCORM/LTI 1.3 classroom LMS export.

---

## 4. Technical Architecture & Transparent AI Disclosure

- **Stack:** React 18, TypeScript, Vite 6, native HTML5 2D Canvas & SVG (zero bloated chart dependencies, instant sub-second static hosting, 100% functional offline).
- **AI Assistance Disclosure (per ConstructEd 2026 guidelines):** AI coding assistants (Antigravity / Gemini) were used to accelerate TypeScript scaffolding, Canvas animation loops, CSS design tokens, and drafting the evaluation protocol. All pedagogical design choices (Predict–Observe–Diagnose–Transfer flow, misconception taxonomy grounded in Hake/McCloskey/Gigerenzer/Götschi, Brier calibration telemetry, and end-to-end interactive verification) were directed, inspected, and tested to ensure scientific accuracy and zero broken flows.
