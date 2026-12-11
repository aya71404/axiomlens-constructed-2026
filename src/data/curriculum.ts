export type LabId = "impetus" | "bayes" | "recursion" | "gradient";

export type ConceptStatus = "unexplored" | "misconception" | "reconstructing" | "mastered";

export interface MisconceptionDef {
  id: string;
  labId: LabId;
  name: string;
  shortLabel: string;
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

export interface LabAttempt {
  labId: LabId;
  predictedCorrectly: boolean;
  confidence: number; // 0..100
  diagnosedMisconceptionId: string | null;
  transferPassed: boolean;
  timestamp: number;
}

export const CONCEPT_NODES: ConceptNode[] = [
  {
    id: "inertia",
    labId: "impetus",
    label: "Newtonian Inertia",
    domain: "Physics",
    x: 150,
    y: 95,
    summary: "Force-free objects preserve instantaneous velocity vector, not path curvature.",
    misconceptionId: "curvilinear-impetus",
  },
  {
    id: "centripetal",
    labId: "impetus",
    label: "Centripetal Release",
    domain: "Physics",
    x: 150,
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
    x: 600,
    y: 95,
    summary: "Every recursive invocation allocates its own local variable bindings on the call stack.",
    misconceptionId: "shared-var-overwrite",
  },
  {
    id: "return-unwind",
    labId: "recursion",
    label: "Return-Time Unwinding",
    domain: "Computer Science",
    x: 600,
    y: 235,
    summary: "Pending arithmetic waits suspended inside each frame until callee frames return.",
    misconceptionId: "base-case-shortcircuit",
  },
  {
    id: "gradient-step",
    labId: "gradient",
    label: "Step-Size Stability",
    domain: "Optimization",
    x: 825,
    y: 95,
    summary: "Oversized learning rates overshoot steep valley walls and diverge instead of converging faster.",
    misconceptionId: "bigger-lr-faster",
  },
  {
    id: "saddle-momentum",
    labId: "gradient",
    label: "Momentum & Saddles",
    domain: "Optimization",
    x: 825,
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
    name: "Curvilinear Impetus Fallacy",
    shortLabel: "Curved Impetus",
    literatureRef: "McCloskey (1983), Force Concept Inventory (Hestenes et al., 1992)",
    symptom: "Predicting that an object released from circular motion continues curving due to 'acquired circular momentum'.",
    whyBrainsBelieveIt: "Humans intuitively assign a 'memory of path shape' (medieval impetus theory) rather than separating instantaneous velocity from active net force.",
    counterExamplePrompt: "Watch the cyan ground-truth trajectory vs your vermilion ghost path right at t = 0 after the string snaps.",
    socraticSteps: [
      {
        question: "The instant the tether snaps, what horizontal net force is still pulling the puck inward toward the center?",
        choices: [
          {
            text: "Zero — the string is gone, so no inward force exists anymore.",
            isInsight: true,
            feedback: "Exactly! With zero net force, Newton's First Law forbids any change in velocity direction. A curved path requires continuous acceleration.",
          },
          {
            text: "A fading circular force stored inside the puck from spinning.",
            isInsight: false,
            feedback: "Notice in the simulation: the puck doesn't bend even 1 degree after release. Forces are interactions between objects, never stored inside a single object.",
          },
        ],
      },
      {
        question: "If velocity direction cannot change once net force drops to zero, which geometric line matches the puck's instantaneous velocity vector?",
        choices: [
          {
            text: "The straight tangent line perpendicular to the radius at the release point.",
            isInsight: true,
            feedback: "Locked in! Tangential velocity is perpendicular to the radius — removing centripetal force preserves that exact straight tangent.",
          },
          {
            text: "Straight outward along the radius away from the center.",
            isInsight: false,
            feedback: "Check the velocity arrow right before release: it was pointing sideways (tangential), never radially outward!",
          },
        ],
      },
    ],
    transferQuestion: {
      prompt: "Transfer Check: A marble rolls rapidly around the inside of a flat curved C-shaped tube lying on a frictionless table. What path does it take immediately after exiting the open end?",
      options: [
        {
          label: "A straight line tangent to the exit opening of the tube.",
          isCorrect: true,
          explanation: "Correct! Once the tube wall stops pushing inward, zero horizontal force acts on the marble, so it travels straight along its exit tangent.",
        },
        {
          label: "A gradually widening spiral curve that straightens out after a few meters.",
          isCorrect: false,
          explanation: "That is the classic Curvilinear Impetus misconception — there is no 'fading curve' once wall normal force vanishes.",
        },
        {
          label: "Straight sideways perpendicular to the exit mouth.",
          isCorrect: false,
          explanation: "Its velocity right before exiting points directly along the tube's tangent, not perpendicular to it.",
        },
      ],
    },
  },
  "radial-flinging": {
    id: "radial-flinging",
    labId: "impetus",
    name: "Centrifugal Flinging Fallacy",
    shortLabel: "Radial Fling",
    literatureRef: "Halloun & Hestenes (1985), Common Sense Concepts About Motion",
    symptom: "Predicting the puck flies radially straight outward away from the center when released.",
    whyBrainsBelieveIt: "Inside a turning car we feel pushed outward against the door — a fictitious effect of our own inertia — tricking us into imagining a real outward radial force.",
    counterExamplePrompt: "Inspect the velocity arrow right at release: it points 90 degrees sideways, never away from the hub.",
    socraticSteps: [
      {
        question: "Before the string snapped, which direction was the puck actually moving at the release point?",
        choices: [
          {
            text: "Sideways (tangential to the circle), perpendicular to the string.",
            isInsight: true,
            feedback: "Spot on! Because it had zero outward radial velocity before release, removing the string cannot magically create outward radial speed.",
          },
          {
            text: "Directly outward away from the center pin.",
            isInsight: false,
            feedback: "If it were moving outward, the circle's radius would have been growing before release! Its motion was purely tangential.",
          },
        ],
      },
    ],
    transferQuestion: {
      prompt: "Transfer Check: Sparks fly off a spinning metal grinding wheel. In what direction do the sparks travel the instant they detach?",
      options: [
        {
          label: "Straight along the tangent to the rim at the point of detachment.",
          isCorrect: true,
          explanation: "Correct! That's why sparks form straight tangent beams off a grinder wheel rather than radiating outward like spokes.",
        },
        {
          label: "Radially straight out from the center axle like bicycle spokes.",
          isCorrect: false,
          explanation: "Spokes point radially, whereas detached sparks keep their tangential rim velocity!",
        },
      ],
    },
  },
  "base-rate-neglect": {
    id: "base-rate-neglect",
    labId: "bayes",
    name: "Base-Rate Neglect & Inverse Probability Confusion",
    shortLabel: "Base-Rate Neglect",
    literatureRef: "Kahneman & Tversky (1973); Gigerenzer & Hoffrage (1995) Natural Frequencies",
    symptom: "Estimating P(Disease | Positive) close to the test's 95% sensitivity while ignoring that 99% of the population is healthy.",
    whyBrainsBelieveIt: "Our brains swap P(Positive | Disease) = 95% with P(Disease | Positive) and ignore how a tiny 5% false-positive rate multiplied by 990 healthy people swamps 10 sick people.",
    counterExamplePrompt: "Look at the 1,000-person icon grid: count the emerald True Positives versus the vermilion False Positives!",
    socraticSteps: [
      {
        question: "Out of 1,000 people with 1% prevalence, only ~10 actually have the condition and ~990 are healthy. With a 5% false-positive rate, roughly how many HEALTHY people test positive?",
        choices: [
          {
            text: "About 50 healthy people (5% of 990) — more than 5× the ~10 truly sick positives!",
            isInsight: true,
            feedback: "Boom! Natural frequencies shatter the illusion instantly: ~10 true positives vs ~50 false positives means ~16% actual risk, not 95%.",
          },
          {
            text: "About 5 people, because the false-positive rate is only 5%.",
            isInsight: false,
            feedback: "Look closely: 5% of 100 is 5, so 5% of 990 healthy people is nearly 50 false alarms!",
          },
        ],
      },
    ],
    transferQuestion: {
      prompt: "Transfer Check: An airport AI anomaly scanner flags 99% of real threats, has a 1% false alarm rate, and only 1 in 10,000 travelers is an actual threat. If the alarm rings, what is true?",
      options: [
        {
          label: "Roughly 99% of alarms are STILL false positives (~100 false alarms per 1 real threat).",
          isCorrect: true,
          explanation: "Mastered! Out of 10,000 travelers, ~1 is a true positive while 1% × 9,999 ≈ 100 are false alarms -> P(Threat | Alarm) ≈ 1%.",
        },
        {
          label: "There is a 99% chance the flagged traveler is a real threat.",
          isCorrect: false,
          explanation: "That swaps P(Alarm | Threat) with P(Threat | Alarm) and ignores the 1-in-10,000 base rate.",
        },
      ],
    },
  },
  "prosecutor-fallacy": {
    id: "prosecutor-fallacy",
    labId: "bayes",
    name: "Inverse Conditional Over-Under Calibration",
    shortLabel: "Prior Miscalibration",
    literatureRef: "Eddy (1982); Gigerenzer (2002) Calculated Risks",
    symptom: "Misweighting the balance between disease prevalence, sensitivity, and false-positive rate when updating posterior belief.",
    whyBrainsBelieveIt: "Multiplying ratios in percentage space is unintuitive; converting to natural headcounts out of 1,000 makes Bayesian updating visually transparent.",
    counterExamplePrompt: "Drag the Prevalence and False-Positive sliders to watch how the ratio of emerald-to-vermilion squares shifts dynamically.",
    socraticSteps: [
      {
        question: "If you cut the False-Positive Rate in half (from 5% to 2.5%) while keeping 1% prevalence, what happens to P(Disease | Positive)?",
        choices: [
          {
            text: "It rises noticeably (nearly doubles) because false alarms drop from ~50 to ~25.",
            isInsight: true,
            feedback: "Exactly! For rare conditions, reducing false positives improves posterior precision far more than nudging sensitivity from 95% to 99%.",
          },
          {
            text: "Barely changes, because sensitivity is still 95%.",
            isInsight: false,
            feedback: "Test it with the False-Positive slider! False positives dominate the denominator when prevalence is low.",
          },
        ],
      },
    ],
    transferQuestion: {
      prompt: "Transfer Check: You have budget to upgrade ONE spec of a rare-disease (0.5% prevalence) screening test currently at 95% sensitivity and 4% false-positive rate. Which upgrade raises positive predictive value MORE?",
      options: [
        {
          label: "Cutting the false-positive rate from 4% down to 1%.",
          isCorrect: true,
          explanation: "Correct! Reducing false alarms by 4× slashes the denominator dramatically, jumping PPV from ~11% to ~32%.",
        },
        {
          label: "Raising sensitivity from 95% up to 99%.",
          isCorrect: false,
          explanation: "That only adds ~0.2 true positives per 1,000 people while leaving ~40 false positives untouched.",
        },
      ],
    },
  },
  "shared-var-overwrite": {
    id: "shared-var-overwrite",
    labId: "recursion",
    name: "Shared-Variable Frame Overwrite Fallacy",
    shortLabel: "Stack Overwrite",
    literatureRef: "Götschi, Sanders & Galpin (2003), Mental Models of Recursion (SIGCSE)",
    symptom: "Thinking that when `compute(n-1)` runs, it overwrites the caller's local `n` (treating recursion like a loop with one global variable).",
    whyBrainsBelieveIt: "Novice programmers transfer their mental model of `for`/`while` loops (where `n` is mutated in a single memory slot) directly onto recursive calls.",
    counterExamplePrompt: "Step through the Call-Stack Frame Tower: watch Frame #1 hold `n = 4` frozen in memory while Frame #2 creates a brand-new `n = 3`!",
    socraticSteps: [
      {
        question: "When `calc(4)` calls `calc(3)` and `calc(3)` eventually hits `n = 1`, what value is stored in `calc(4)`'s local variable `n` when control returns to it?",
        choices: [
          {
            text: "Still `n = 4` — each call owns an isolated stack frame in memory.",
            isInsight: true,
            feedback: "Yes! That is why `n + calc(n-1)` adds 4 + 3 + 2 + 1 = 10 during unwinding instead of adding 1 + 1 + 1 + 1.",
          },
          {
            text: "`n` was overwritten to `1` by the deeper recursive calls.",
            isInsight: false,
            feedback: "Look at the Call-Stack Tower in the lab: Frame #1's box keeps `n = 4` completely untouched while frames stack above it.",
          },
        ],
      },
    ],
    transferQuestion: {
      prompt: "Transfer Check: Consider `f(n)`: if `n == 0` return `0`; else print `n`, call `f(n - 1)`, then print `n` again. What does `f(2)` print?",
      options: [
        {
          label: "2, 1, 1, 2 (descending on entry, ascending as isolated frames unwind).",
          isCorrect: true,
          explanation: "Nailed it! Each suspended frame remembers its own local `n` after `f(n - 1)` returns.",
        },
        {
          label: "2, 1, 0, 0 (because `n` became 0 at the base case).",
          isCorrect: false,
          explanation: "That assumes a single shared variable `n` rather than separate stack frames.",
        },
      ],
    },
  },
  "base-case-shortcircuit": {
    id: "base-case-shortcircuit",
    labId: "recursion",
    name: "Base-Case Immediate-Exit Fallacy",
    shortLabel: "No-Unwind Fallacy",
    literatureRef: "Kahney (1983), What Do Novice Programmers Know About Recursion?",
    symptom: "Believing that hitting `return 1` in the base case immediately terminates the entire function and outputs `1` as the final answer.",
    whyBrainsBelieveIt: "Students confuse `return` inside a nested frame with `exit()` for the whole program, forgetting the deferred operations waiting in every caller frame below.",
    counterExamplePrompt: "Scrub backward and forward through steps 5–8 in the Call-Stack Time Machine to watch each suspended `+` operation resolve on the way down.",
    socraticSteps: [
      {
        question: "When the top frame `sum(1)` executes `return 1`, where does that value `1` go?",
        choices: [
          {
            text: "Only one floor down to its immediate caller `sum(2)`, which finishes `2 + 1 = 3`.",
            isInsight: true,
            feedback: "Crystal clear! Every `return` pops just ONE stack frame and hands its result to the waiting expression directly underneath.",
          },
          {
            text: "Directly to the user as the final output of `sum(4)`.",
            isInsight: false,
            feedback: "Watch the unwinding phase in the visualization: `sum(2)`, `sum(3)`, and `sum(4)` are still paused mid-expression waiting for their return values!",
          },
        ],
      },
    ],
    transferQuestion: {
      prompt: "Transfer Check: In `mystery(n) = 1 if n <= 1 else 2 * mystery(n - 1)`, what is returned by `mystery(4)`?",
      options: [
        {
          label: "8 — three pending multiplications by 2 execute as frames unwind (1 → 2 → 4 → 8).",
          isCorrect: true,
          explanation: "Exact! Frame 1 returns 1, Frame 2 returns 2, Frame 3 returns 4, Frame 4 returns 8.",
        },
        {
          label: "1 — because the base case hits `return 1` and exits.",
          isCorrect: false,
          explanation: "The base case only returns to `mystery(2)`, triggering the full cascade of pending multiplications.",
        },
      ],
    },
  },
  "bigger-lr-faster": {
    id: "bigger-lr-faster",
    labId: "gradient",
    name: "Bigger Step = Faster Convergence Fallacy",
    shortLabel: "LR Overshoot",
    literatureRef: "Goodfellow, Bengio & Courville (2016); Distill.pub Why Momentum Really Works",
    symptom: "Assuming a larger learning rate always reaches the valley bottom faster rather than ping-ponging across steep walls and diverging.",
    whyBrainsBelieveIt: "In flat 1D walking, bigger strides cover distance faster — but in steep quadratic valleys where gradient scales with distance, step size > 2/L amplifies error exponentially.",
    counterExamplePrompt: "Watch the vermilion trajectory ricochet higher up the valley walls when learning rate exceeds the stability threshold!",
    socraticSteps: [
      {
        question: "Why does an oversized learning rate make the loss INCREASE even though every step moves downhill?",
        choices: [
          {
            text: "Each step jumps completely across the valley floor onto a steeper point on the opposite wall.",
            isInsight: true,
            feedback: "Exactly! Local gradient only guarantees descent for infinitesimally small steps — overshooting lands where curvature is even steeper.",
          },
          {
            text: "Because the gradient sign flips randomly when learning rate is high.",
            isInsight: false,
            feedback: "The gradient is still mathematically exact; the step simply flies past the minimum onto a higher opposite slope.",
          },
        ],
      },
    ],
    transferQuestion: {
      prompt: "Transfer Check: Your training loss explodes to `NaN` within 5 iterations even though your dataset and loss formula are bug-free. What is the #1 mathematical suspect?",
      options: [
        {
          label: "Learning rate exceeds `2 / curvature`, causing unstable oscillation amplification.",
          isCorrect: true,
          explanation: "Spot on! Lowering learning rate (or adding warmup / gradient clipping) restores contraction stability.",
        },
        {
          label: "The optimizer got trapped in a flat local minimum.",
          isCorrect: false,
          explanation: "A flat minimum causes stagnation (loss stops moving), never explosive divergence to NaN.",
        },
      ],
    },
  },
  "zero-grad-optimum": {
    id: "zero-grad-optimum",
    labId: "gradient",
    name: "Zero-Gradient = Global Minimum Fallacy",
    shortLabel: "Saddle Blindness",
    literatureRef: "Dauphin et al. (2014), Identifying and Attacking the Saddle Point Problem in High-Dimensional Non-Convex Optimization",
    symptom: "Assuming that whenever slope ≈ 0 and gradient descent stalls, the model must have reached the lowest possible loss.",
    whyBrainsBelieveIt: "High-school calculus emphasizes setting f'(x) = 0 to find minima on simple parabolas, hiding how non-convex landscapes are dominated by flat plateaus and saddle ridges.",
    counterExamplePrompt: "Compare vanilla gradient descent stalling on the plateau vs Momentum carrying velocity straight through into the deeper global basin!",
    socraticSteps: [
      {
        question: "At a flat saddle plateau where the slope is nearly zero, why does Momentum escape while vanilla Gradient Descent freezes?",
        choices: [
          {
            text: "Momentum retains velocity accumulated from earlier downward slopes, rolling past the zero-gradient shelf.",
            isInsight: true,
            feedback: "You connected Newtonian inertia directly to Deep Learning optimization! (Watch the Knowledge Graph link light up!)",
          },
          {
            text: "Momentum recomputes the global minimum analytically.",
            isInsight: false,
            feedback: "Momentum only uses local past gradients (exponentially weighted velocity), just like physical inertia rolling over a flat ledge.",
          },
        ],
      },
    ],
    transferQuestion: {
      prompt: "Transfer Check: You notice training loss flattens out early while gradient norms drop close to zero, yet a different random seed reaches a much lower loss. What likely happened?",
      options: [
        {
          label: "Vanilla gradient descent stalled near a flat saddle plateau or suboptimal local basin; momentum / Adam helps carry trajectories through.",
          isCorrect: true,
          explanation: "Exactly! Zero gradient is only a necessary condition for a stationary point — never a guarantee of global optimality.",
        },
        {
          label: "The learning rate was too large and caused divergence.",
          isCorrect: false,
          explanation: "Oversized LR oscillates/diverges rather than freezing with near-zero gradients.",
        },
      ],
    },
  },
};
