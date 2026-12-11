export type LabId = "impetus" | "bayes" | "recursion" | "gradient";

export type ConceptStatus = "unexplored" | "misconception" | "reconstructing" | "mastered";

export interface MisconceptionDef {
  id: string;
  labId: LabId;
  name: string;
  shortLabel: string;
  shortCitation: string;
  literatureRef: string;
  symptom: string;
  whyBrainsBelieveIt: string;
  counterExamplePrompt: string;
  socraticSteps: {
    question: string;
    choices: {
      text: string;
      isInsight: boolean;
      feedback: string;
    }[];
  }[];
  transferQuestion: {
    prompt: string;
    options: {
      label: string;
      isCorrect: boolean;
      explanation: string;
    }[];
  };
}

export interface ConceptNode {
  id: string;
  labId: LabId;
  label: string;
  domain: "Physics" | "Probability" | "Computer Science" | "Optimization";
  x: number;
  y: number;
  summary: string;
  misconceptionId: string;
}

export interface ConceptEdge {
  from: string;
  to: string;
  relation: string;
}

export interface EmpiricalMetrics {
  label: string;
  summary: string;
  divergencePx?: number;
  divergencePct?: number;
  predictedValue?: string;
  groundTruthValue?: string;
}

export interface LabAttempt {
  labId: LabId;
  predictedCorrectly: boolean;
  confidence: number; // 0..100
  diagnosedMisconceptionId: string | null;
  transferPassed: boolean;
  timestamp: number;
  empirical?: EmpiricalMetrics;
}

export const CONCEPT_NODES: ConceptNode[] = [
  {
    id: "inertia",
    labId: "impetus",
    label: "Newtonian Inertia",
    domain: "Physics",
    x: 145,
    y: 95,
    summary: "Force-free objects preserve instantaneous velocity vector, not path curvature.",
    misconceptionId: "curvilinear-impetus",
  },
  {
    id: "centripetal",
    labId: "impetus",
    label: "Centripetal Release",
    domain: "Physics",
    x: 145,
    y: 235,
    summary: "Removing inward tension sets radial acceleration to zero instantaneously.",
    misconceptionId: "radial-flinging",
  },
  {
    id: "base-rate",
    labId: "bayes",
    label: "Base-Rate Priors",
    domain: "Probability",
    x: 375,
    y: 95,
    summary: "Rare events generate large raw counts of false positives even under accurate tests.",
    misconceptionId: "base-rate-neglect",
  },
  {
    id: "inverse-cond",
    labId: "bayes",
    label: "Inverse Conditioning",
    domain: "Probability",
    x: 375,
    y: 235,
    summary: "P(Disease | Positive) differs radically from P(Positive | Disease).",
    misconceptionId: "prosecutor-fallacy",
  },
  {
    id: "lexical-frame",
    labId: "recursion",
    label: "Isolated Stack Frames",
    domain: "Computer Science",
    x: 605,
    y: 95,
    summary: "Every recursive invocation allocates its own local variable bindings on the call stack.",
    misconceptionId: "shared-var-overwrite",
  },
  {
    id: "return-unwind",
    labId: "recursion",
    label: "Return-Time Unwinding",
    domain: "Computer Science",
    x: 605,
    y: 235,
    summary: "Pending arithmetic waits suspended inside each frame until callee frames return.",
    misconceptionId: "base-case-shortcircuit",
  },
  {
    id: "gradient-step",
    labId: "gradient",
    label: "Step-Size Stability",
    domain: "Optimization",
    x: 835,
    y: 95,
    summary: "Oversized learning rates overshoot steep valley walls and diverge instead of converging faster.",
    misconceptionId: "bigger-lr-faster",
  },
  {
    id: "saddle-momentum",
    labId: "gradient",
    label: "Momentum & Saddles",
    domain: "Optimization",
    x: 835,
    y: 235,
    summary: "Zero gradient does not guarantee a global minimum; accumulated velocity escapes flat saddles.",
    misconceptionId: "zero-grad-optimum",
  },
];

export const CONCEPT_EDGES: ConceptEdge[] = [
  { from: "inertia", to: "centripetal", relation: "vector decomposition" },
  { from: "inertia", to: "saddle-momentum", relation: "velocity persistence" },
  { from: "base-rate", to: "inverse-cond", relation: "Bayes theorem" },
  { from: "lexical-frame", to: "return-unwind", relation: "LIFO state isolation" },
  { from: "gradient-step", to: "saddle-momentum", relation: "non-convex dynamics" },
  { from: "base-rate", to: "gradient-step", relation: "calibration & priors" },
];

export const MISCONCEPTIONS: Record<string, MisconceptionDef> = {
  "curvilinear-impetus": {
    id: "curvilinear-impetus",
    labId: "impetus",
    name: "Medieval Impetus Carry-Over",
    shortLabel: "Curved Impetus",
    shortCitation: "Matches 51% of students — McCloskey (1980); Hestenes et al., FCI (1992)",
    literatureRef:
      "Hestenes, Wells & Swackhamer (1992), Force Concept Inventory, The Physics Teacher 30(3):141–158; McCloskey (1983)",
    symptom:
      "Sketching a trajectory that continues curving clockwise after the tether snaps, as if circular motion left 'acquired circular impetus' inside the bob.",
    whyBrainsBelieveIt:
      "Pre-Newtonian intuition assigns a 'memory of path shape' (Jean Buridan's medieval impetus theory) rather than separating instantaneous velocity from active net force.",
    counterExamplePrompt:
      "Inspect the vermilion hand-drawn curve vs. the cobalt RK4 ground-truth tangent right at t = 0 after the brass tether snaps.",
    socraticSteps: [
      {
        question:
          "The instant the tether snaps at the release gate, what horizontal net force is still pulling the bob inward toward the pivot hub?",
        choices: [
          {
            text: "Zero — the string is severed, so inward centripetal force drops to 0 N instantaneously.",
            isInsight: true,
            feedback:
              "Exactly! With zero net force, Newton's First Law forbids any change in velocity direction. Every degree of curvature requires continuous inward acceleration.",
          },
          {
            text: "A fading circular momentum stored inside the bob from spinning around the hub.",
            isInsight: false,
            feedback:
              "Look at the RK4 cobalt trace: curvature drops to strictly zero on frame 1 after release. Forces are interactions between objects, never stored inside a single body.",
          },
        ],
      },
      {
        question:
          "If velocity direction cannot change once net force vanishes, which geometric line matches the bob's instantaneous velocity vector?",
        choices: [
          {
            text: "The straight tangent line perpendicular to the radius at the release point.",
            isInsight: true,
            feedback:
              "Precisely! Tangential velocity is perpendicular to the radius — removing centripetal force preserves that exact straight tangent with 0 px divergence.",
          },
          {
            text: "A gently widening spiral that eventually straightens out.",
            isInsight: false,
            feedback:
              "Even a gently widening spiral bends continuously, which would require an invisible inward force still tugging on the bob after release!",
          },
        ],
      },
    ],
    transferQuestion: {
      prompt:
        "Transfer Check (FCI Analog): A steel marble rolls rapidly around the inside of a flat C-shaped curved channel lying on a frictionless table. What path does it take immediately after exiting the open end?",
      options: [
        {
          label: "A straight line tangent to the exit opening of the channel.",
          isCorrect: true,
          explanation:
            "Verified! Once the channel wall stops exerting an inward normal force, net horizontal force is zero and the marble continues straight along its exit tangent.",
        },
        {
          label: "A gradually widening curve that straightens out after a short distance.",
          isCorrect: false,
          explanation:
            "That is the classic Curved Momentum Decay / Impetus Carry-Over fallacy documented on FCI Item 6.",
        },
        {
          label: "Straight sideways perpendicular to the exit mouth.",
          isCorrect: false,
          explanation:
            "Its velocity right before exiting points directly along the channel's tangent, never perpendicular to it.",
        },
      ],
    },
  },
  "radial-flinging": {
    id: "radial-flinging",
    labId: "impetus",
    name: "Centrifugal Radial-Fling Fallacy",
    shortLabel: "Radial Fling",
    shortCitation: "FCI Taxonomy CF (Centrifugal Force) — Hestenes, Wells & Swackhamer (1992)",
    literatureRef:
      "Hestenes, Wells & Swackhamer (1992), Force Concept Inventory (Taxonomy CF), The Physics Teacher 30(3):141–158",
    symptom:
      "Sketching the bob flying radially straight outward away from the pivot hub upon tether release.",
    whyBrainsBelieveIt:
      "Inside a turning car we feel pressed outward against the door — a fictitious frame effect of our own straight-line inertia — tricking us into imagining a real outward radial force.",
    counterExamplePrompt:
      "Inspect the cobalt velocity arrow right before release: it points 90° sideways (tangential), with strictly zero outward radial component.",
    socraticSteps: [
      {
        question: "Before the tether snapped, which direction was the bob actually moving at the top of the orbit?",
        choices: [
          {
            text: "Purely sideways (tangential to the circle), perpendicular to the tether.",
            isInsight: true,
            feedback:
              "Spot on! Because radial velocity was zero before release, removing tension cannot instantaneously manufacture an outward radial kick.",
          },
          {
            text: "Directly outward away from the central pivot hub.",
            isInsight: false,
            feedback:
              "If it had outward radial velocity, the circle's radius would already have been expanding before release!",
          },
        ],
      },
    ],
    transferQuestion: {
      prompt:
        "Transfer Check: Incandescent sparks detach from the rim of a spinning metal grinding wheel. In what direction do they fly the instant they break free?",
      options: [
        {
          label: "Straight along the tangent to the rim at the exact point of detachment.",
          isCorrect: true,
          explanation:
            "Verified! That is why grinder sparks form crisp straight tangent beams rather than radiating outward like wheel spokes.",
        },
        {
          label: "Radially straight outward from the center axle like bicycle spokes.",
          isCorrect: false,
          explanation:
            "Bicycle spokes point radially, whereas detached sparks retain their purely tangential rim velocity!",
        },
      ],
    },
  },
  "straight-down-drop": {
    id: "straight-down-drop",
    labId: "impetus",
    name: "Straight-Down Velocity Reset",
    shortLabel: "Straight-Down Drop",
    shortCitation: "FCI Taxonomy I1 — McCloskey, Washburn & Felch (1983)",
    literatureRef:
      "McCloskey, Washburn & Felch (1983), Journal of Experimental Psychology: Learning, Memory, and Cognition; Hestenes et al. (1992)",
    symptom:
      "Sketching the bob plummeting straight downward or snapping back toward the hub the instant the driving tether disappears.",
    whyBrainsBelieveIt:
      "Learners conflate 'no force acting' with 'velocity resets to zero' (Aristotelian motion: force is needed to maintain speed) or forget horizontal inertial carry-over.",
    counterExamplePrompt:
      "Compare your downward sketch against the RK4 cobalt trace: horizontal velocity v_x persists undiminished because F_x = 0.",
    socraticSteps: [
      {
        question:
          "On a frictionless horizontal bench, once the string snaps, does anything push backward to cancel the bob's rightward speed v_x?",
        choices: [
          {
            text: "Nothing pushes backward — inertia preserves v_x identically, carrying the bob straight horizontally.",
            isInsight: true,
            feedback:
              "Exactly! Stopping or dropping straight down would require an immense backward impulse to erase the bob's existing horizontal momentum.",
          },
          {
            text: "Without the string pulling it, its forward speed immediately vanishes.",
            isInsight: false,
            feedback:
              "That is Aristotelian physics (v ∝ F). In Newtonian mechanics, acceleration is proportional to force (a = F/m), so zero force preserves constant velocity!",
          },
        ],
      },
    ],
    transferQuestion: {
      prompt:
        "Transfer Check: A runner sprinting at constant speed holds a heavy brass ball at chest height and simply opens their fingers to let go (ignore air resistance). Where does the ball land?",
      options: [
        {
          label: "Forward along a parabola, hitting the ground right beside the runner's feet.",
          isCorrect: true,
          explanation:
            "Verified! The ball retains the runner's forward horizontal velocity while gravity accelerates it downward — it never drops straight behind where it was released.",
        },
        {
          label: "Directly beneath the exact ground spot where the fingers opened, far behind the runner.",
          isCorrect: false,
          explanation:
            "That is the Straight-Down Drop misconception (McCloskey, 1983). Releasing an object does not erase its horizontal velocity!",
        },
      ],
    },
  },
  "base-rate-neglect": {
    id: "base-rate-neglect",
    labId: "bayes",
    name: "Base-Rate Neglect",
    shortLabel: "Base-Rate Neglect",
    shortCitation: "Matches 95 of 100 physicians — Eddy (1982); Gigerenzer & Hoffrage (1995)",
    literatureRef:
      "Eddy (1982), Harvard Medical School Mammography Study; Gigerenzer & Hoffrage (1995), Psychological Review 102(4):684–704",
    symptom:
      "Estimating P(Condition | Positive) close to the test's sensitivity while ignoring how overwhelmingly large the healthy population is.",
    whyBrainsBelieveIt:
      "In Eddy's (1982) classic study, 95 out of 100 physicians swapped P(Positive | Disease) with P(Disease | Positive), overlooking that even a modest false-positive rate applied to ~990 healthy individuals swamps ~8–10 true positives.",
    counterExamplePrompt:
      "Look at the 1,000-person natural-frequency particle bench: directly compare the botanical emerald True Positives against the vermilion False Positives!",
    socraticSteps: [
      {
        question:
          "Out of 1,000 people with a 1% base rate, only ~10 truly have the condition and ~990 are healthy. Even a 5%–10% false-positive rate flags how many HEALTHY people?",
        choices: [
          {
            text: "Roughly 50 to 95 healthy people — outnumbering the ~8–10 truly affected positives by 5× to 12×!",
            isInsight: true,
            feedback:
              "Natural frequencies break the illusion immediately! When you count real people instead of abstract conditional percentages, the false-alarm majority is unmistakable.",
          },
          {
            text: "Only about 5 people, because the false-positive rate is a small percentage.",
            isInsight: false,
            feedback:
              "Check the healthy denominator: 5% of 100 is 5, so 5% of 990 healthy people is nearly 50 false alarms (and 9.6% in Eddy's study is ~95 false alarms!).",
          },
        ],
      },
    ],
    transferQuestion: {
      prompt:
        "Transfer Check: An airport AI anomaly scanner flags 99% of real threats, has a 1% false-alarm rate, and only 1 in 10,000 travelers is an actual threat. If the alarm triggers, what is true?",
      options: [
        {
          label: "Roughly 99% of alarms are STILL false positives (~100 false alarms per 1 true threat).",
          isCorrect: true,
          explanation:
            "Mastered! Out of 10,000 travelers, ~1 is a true positive while 1% × 9,999 ≈ 100 are false alarms → P(Threat | Alarm) ≈ 1%.",
        },
        {
          label: "There is a 99% probability that the flagged traveler is a real threat.",
          isCorrect: false,
          explanation:
            "That swaps P(Alarm | Threat) with P(Threat | Alarm) and neglects the 1-in-10,000 base rate.",
        },
      ],
    },
  },
  "prosecutor-fallacy": {
    id: "prosecutor-fallacy",
    labId: "bayes",
    name: "Prior Calibration Drift",
    shortLabel: "Prior Miscalibration",
    shortCitation: "Inverse conditional weighting — Eddy (1982); Gigerenzer & Hoffrage (1995)",
    literatureRef:
      "Eddy (1982) in Judgment Under Uncertainty; Gigerenzer & Hoffrage (1995), Psychological Review 102(4):684–704",
    symptom:
      "Misweighting the interaction between base prevalence, sensitivity, and false-positive rate when updating posterior probability.",
    whyBrainsBelieveIt:
      "Combining ratios mentally in percentage notation is cognitively opaque; converting rates into concrete natural headcounts out of 1,000 reveals exactly which lever controls posterior precision.",
    counterExamplePrompt:
      "Use the Custom Counterexample Sandbox below to halve the False-Positive Rate vs. raising Sensitivity and watch the emerald-to-vermilion ratio shift.",
    socraticSteps: [
      {
        question:
          "For a rare condition (1% prevalence), which instrument improvement raises P(Condition | Positive) more dramatically?",
        choices: [
          {
            text: "Cutting the False-Positive Rate in half (slashing the large crowd of vermilion false alarms).",
            isInsight: true,
            feedback:
              "Exactly! When prevalence is low, false alarms dominate the denominator — halving false positives nearly doubles positive predictive value.",
          },
          {
            text: "Increasing Sensitivity by +4% while leaving False-Positive Rate unchanged.",
            isInsight: false,
            feedback:
              "Test both in the live Sandbox! Adding 4% sensitivity catches <1 extra sick person per 1,000 while leaving dozens of false alarms untouched.",
          },
        ],
      },
    ],
    transferQuestion: {
      prompt:
        "Transfer Check: You have budget to upgrade ONE spec of a rare-disease (0.5% prevalence) screen currently at 95% sensitivity and 4% false-positive rate. Which upgrade raises Positive Predictive Value more?",
      options: [
        {
          label: "Cutting the false-positive rate from 4% down to 1%.",
          isCorrect: true,
          explanation:
            "Verified! Slashing false alarms by 4× collapses the denominator, lifting PPV from ~10.7% to ~32.3%.",
        },
        {
          label: "Raising sensitivity from 95% up to 99%.",
          isCorrect: false,
          explanation:
            "That adds only ~0.2 true positives per 1,000 people while leaving ~40 false positives intact (PPV moves barely 0.4 points).",
        },
      ],
    },
  },
  "shared-var-overwrite": {
    id: "shared-var-overwrite",
    labId: "recursion",
    name: "Shared-Variable Loop Overwrite",
    shortLabel: "Stack Overwrite",
    shortCitation: "Looping mental model of recursion — Sorva (2013), ACM TOCE; Götschi et al. (2003)",
    literatureRef:
      "Sorva (2013), Notional Machines & Intro Programming, ACM TOCE 13(2); Götschi, Sanders & Galpin (2003), SIGCSE",
    symptom:
      "Assuming that recursive calls mutate a single shared variable `n` (transferring a `for`-loop mental model onto a LIFO call stack).",
    whyBrainsBelieveIt:
      "Sorva (2013) shows novices lack an explicit notional machine for memory frames: without seeing separate activation records allocated per call, brains assume `n` lives in one overwritten slot.",
    counterExamplePrompt:
      "Scrub the Call-Stack Frame Memory Inspector: notice Frame #1 keeps `n = 4` frozen at address `0x1040` while Frame #2 creates an independent `n = 3` at `0x1080`.",
    socraticSteps: [
      {
        question:
          "When `fact(4)` invokes `fact(3)` and the deepest frame hits `n = 1`, what value remains inside `fact(4)`'s local `n` slot when control unwinds back to Frame #1?",
        choices: [
          {
            text: "Still `n = 4` — every recursive invocation allocates its own isolated activation frame on the stack.",
            isInsight: true,
            feedback:
              "Exactly! Each frame owns a private copy of `n`, so unwinding evaluates `1 → 2×1=2 → 3×2=6 → 4×6=24` instead of multiplying `1×1×1×1`.",
          },
          {
            text: "`n` was overwritten down to `1` by the deeper calls.",
            isInsight: false,
            feedback:
              "Inspect the memory addresses in the Stack Inspector: Frame #1's local binding `n = 4` never changes while frames push above it.",
          },
        ],
      },
    ],
    transferQuestion: {
      prompt:
        "Transfer Check: Consider `f(n)`: if `n == 0` return; else print `n`, call `f(n - 1)`, then print `n` again. What does `f(2)` print?",
      options: [
        {
          label: "2, 1, 1, 2 (descending on frame push, ascending as isolated frames unwind).",
          isCorrect: true,
          explanation:
            "Verified! Each suspended stack frame preserves its own private `n` binding after its child call returns.",
        },
        {
          label: "2, 1, 0, 0 (because `n` became 0 at the base case).",
          isCorrect: false,
          explanation:
            "That reflects the shared-variable overwrite misconception — `n` is never shared across frames.",
        },
      ],
    },
  },
  "base-case-shortcircuit": {
    id: "base-case-shortcircuit",
    labId: "recursion",
    name: "Base-Case Immediate Exit",
    shortLabel: "No-Unwind Fallacy",
    shortCitation: "Passive-flow recursion fallacy — Sorva (2013), ACM TOCE; Kahney (1983)",
    literatureRef:
      "Sorva (2013), ACM TOCE 13(2); Kahney (1983), What Do Novice Programmers Know About Recursion?",
    symptom:
      "Believing that hitting `return 1` in the base case exits the entire recursion immediately and outputs `1` as the final answer.",
    whyBrainsBelieveIt:
      "Novices mentally model recursion as one-way downward looping (the 'looping model' in Götschi et al., 2003), forgetting the deferred work suspended inside every waiting caller frame.",
    counterExamplePrompt:
      "Step forward through the unwinding phase (listen to the pitch descend!) to watch each paused multiplication execute one frame at a time.",
    socraticSteps: [
      {
        question: "When the top stack frame `fact(1)` executes `return 1`, where does that return value travel?",
        choices: [
          {
            text: "Strictly one frame down to its immediate caller `fact(2)`, which finishes `2 * 1 = 2`.",
            isInsight: true,
            feedback:
              "Crystal clear! A `return` pops only ONE frame off the LIFO stack and resolves the suspended expression waiting immediately below.",
          },
          {
            text: "Directly out of the program as the final result of `fact(4)`.",
            isInsight: false,
            feedback:
              "Look at the suspended frames below `fact(1)`: `fact(2)`, `fact(3)`, and `fact(4)` are all paused mid-multiplication awaiting their callee's return value!",
          },
        ],
      },
    ],
    transferQuestion: {
      prompt:
        "Transfer Check: In `pow2(n) = 1 if n <= 0 else 2 * pow2(n - 1)`, what is returned by `pow2(3)`?",
      options: [
        {
          label: "8 — three deferred multiplications by 2 execute during stack unwinding (1 → 2 → 4 → 8).",
          isCorrect: true,
          explanation:
            "Verified! Each returning frame hands its value down one level, doubling at every unwind step.",
        },
        {
          label: "1 — because the base case hits `return 1` and terminates the entire call.",
          isCorrect: false,
          explanation:
            "The base case only returns to `pow2(1)`, triggering the cascade of suspended multiplications.",
        },
      ],
    },
  },
  "bigger-lr-faster": {
    id: "bigger-lr-faster",
    labId: "gradient",
    name: "Oversized Learning-Rate Fallacy",
    shortLabel: "LR Overshoot",
    shortCitation: "Stability bound η < 2/L — Goodfellow et al. (2016); Goh (2017), Distill.pub",
    literatureRef:
      "Goodfellow, Bengio & Courville (2016), Deep Learning; Goh (2017), Why Momentum Really Works (Distill.pub)",
    symptom:
      "Assuming a larger learning rate always reaches the valley floor faster rather than vaulting over steep curvature walls and diverging.",
    whyBrainsBelieveIt:
      "In flat 1D walking, bigger strides cover distance faster — but inside curved valleys where gradient grows with distance from the center, step size η > 2/L amplifies error exponentially.",
    counterExamplePrompt:
      "Crank η above 0.85 on the custom 2D contour bench or pick the Narrow Rosenbrock Valley to watch Vanilla SGD ricochet across canyon walls!",
    socraticSteps: [
      {
        question:
          "Why can a large learning rate cause loss to INCREASE even though every single gradient step points strictly downhill?",
        choices: [
          {
            text: "Each step leaps completely across the valley minimum onto an even higher, steeper point on the opposite wall.",
            isInsight: true,
            feedback:
              "Exactly! The negative gradient only guarantees descent locally for sufficiently small steps — overshooting enters steeper territory where the next step jumps farther still.",
          },
          {
            text: "Because the gradient formula flips sign randomly when η is large.",
            isInsight: false,
            feedback:
              "The partial derivatives remain mathematically exact; the step simply vaults past the valley bottom.",
          },
        ],
      },
    ],
    transferQuestion: {
      prompt:
        "Transfer Check: Your neural network training loss explodes to `NaN` within 5 steps even though your data and loss math are bug-free. What is the #1 mathematical suspect?",
      options: [
        {
          label: "Learning rate exceeds the local stability bound `2 / L`, triggering unstable oscillation amplification.",
          isCorrect: true,
          explanation:
            "Verified! Reducing learning rate, adding warmup, or using adaptive scaling (Adam) restores contraction stability.",
        },
        {
          label: "The optimizer got trapped inside a flat local minimum.",
          isCorrect: false,
          explanation:
            "A flat minimum stalls progress with near-zero gradients — it never causes explosive divergence to NaN.",
        },
      ],
    },
  },
  "zero-grad-optimum": {
    id: "zero-grad-optimum",
    labId: "gradient",
    name: "Zero-Gradient Optimum Fallacy",
    shortLabel: "Saddle Blindness",
    shortCitation: "Saddle-point dominance in non-convex loss — Dauphin et al. (2014), NeurIPS",
    literatureRef:
      "Dauphin et al. (2014), Identifying and Attacking the Saddle Point Problem in High-Dimensional Non-Convex Optimization (NeurIPS)",
    symptom:
      "Assuming that whenever ∇f(x, y) ≈ 0 and Vanilla SGD stalls, the optimizer must have reached the global minimum.",
    whyBrainsBelieveIt:
      "Introductory 1D calculus centers on convex parabolas where f'(x) = 0 implies optimality, obscuring how high-dimensional non-convex surfaces are dominated by saddle ridges and suboptimal basins.",
    counterExamplePrompt:
      "Watch Vanilla SGD (vermilion) stall inside the local trap or saddle while Momentum (cobalt) and Adam (emerald) carry velocity into the deeper global basin!",
    socraticSteps: [
      {
        question:
          "At a flat saddle shelf or shallow ridge where local slope is near zero, why do Momentum and Adam escape while Vanilla SGD freezes?",
        choices: [
          {
            text: "Momentum accumulates exponential velocity from earlier downhill slopes, coasting smoothly across flat zero-gradient shelves.",
            isInsight: true,
            feedback:
              "You just connected Newtonian Inertia directly to Deep Learning Optimization! Inspect that cross-domain bridge in the Knowledge Graph.",
          },
          {
            text: "Momentum analytically computes the global minimum before stepping.",
            isInsight: false,
            feedback:
              "Momentum uses only local past gradients — exactly like physical inertia rolling a brass ball past a flat ledge.",
          },
        ],
      },
    ],
    transferQuestion: {
      prompt:
        "Transfer Check: Training loss plateaus early while gradient norms drop near zero, yet a second run with momentum reaches a much lower loss. What happened in the first run?",
      options: [
        {
          label: "Vanilla SGD stalled at a flat saddle point or shallow local basin; velocity/adaptive momentum carries trajectories through.",
          isCorrect: true,
          explanation:
            "Verified! Zero gradient is only a necessary condition for a stationary point — never proof of global optimality.",
        },
        {
          label: "The learning rate was too large and caused numerical overflow.",
          isCorrect: false,
          explanation:
            "Oversized learning rates oscillate wildly and blow up rather than freezing with near-zero gradients.",
        },
      ],
    },
  },
};
