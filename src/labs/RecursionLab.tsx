import React, { useState } from "react";
import { ChevronLeft, ChevronRight, Play } from "lucide-react";

interface Props {
  onPredictCommit: (predictedCorrectly: boolean, confidence: number, misconceptionId: string | null) => void;
  hasCommitted: boolean;
}

interface StackSnapshot {
  step: number;
  line: number;
  caption: string;
  frames: { call: string; localN: number; pending: string; status: "active" | "paused" | "returning" }[];
  outputSoFar: string;
}

const TRACE: StackSnapshot[] = [
  {
    step: 1,
    line: 1,
    caption: "Caller invokes sumUp(4). Frame #1 allocates its own private local binding n = 4.",
    frames: [{ call: "sumUp(4)", localN: 4, pending: "needs sumUp(3)", status: "active" }],
    outputSoFar: "—",
  },
  {
    step: 2,
    line: 4,
    caption: "Frame #1 pauses at `4 + sumUp(3)`. Frame #2 pushes on top with its OWN separate n = 3.",
    frames: [
      { call: "sumUp(4)", localN: 4, pending: "4 + [waiting...]", status: "paused" },
      { call: "sumUp(3)", localN: 3, pending: "needs sumUp(2)", status: "active" },
    ],
    outputSoFar: "—",
  },
  {
    step: 3,
    line: 4,
    caption: "Frame #2 pauses at `3 + sumUp(2)`. Notice Frame #1 STILL holds n = 4 untouched in memory!",
    frames: [
      { call: "sumUp(4)", localN: 4, pending: "4 + [waiting...]", status: "paused" },
      { call: "sumUp(3)", localN: 3, pending: "3 + [waiting...]", status: "paused" },
      { call: "sumUp(2)", localN: 2, pending: "needs sumUp(1)", status: "active" },
    ],
    outputSoFar: "—",
  },
  {
    step: 4,
    line: 2,
    caption: "Base case reached in Frame #4 (`n == 1`)! Peak stack depth = 4 isolated frames.",
    frames: [
      { call: "sumUp(4)", localN: 4, pending: "4 + [waiting...]", status: "paused" },
      { call: "sumUp(3)", localN: 3, pending: "3 + [waiting...]", status: "paused" },
      { call: "sumUp(2)", localN: 2, pending: "2 + [waiting...]", status: "paused" },
      { call: "sumUp(1)", localN: 1, pending: "return 1 (base case)", status: "returning" },
    ],
    outputSoFar: "returning 1 → sumUp(2)",
  },
  {
    step: 5,
    line: 4,
    caption: "Unwind #1: sumUp(1) pops & hands `1` to Frame #3. Frame #3 resumes with its own n = 2 -> returns 2 + 1 = 3.",
    frames: [
      { call: "sumUp(4)", localN: 4, pending: "4 + [waiting...]", status: "paused" },
      { call: "sumUp(3)", localN: 3, pending: "3 + [waiting...]", status: "paused" },
      { call: "sumUp(2)", localN: 2, pending: "2 + 1 = 3 → return 3", status: "returning" },
    ],
    outputSoFar: "returning 3 → sumUp(3)",
  },
  {
    step: 6,
    line: 4,
    caption: "Unwind #2: Frame #2 resumes with its preserved local n = 3 -> returns 3 + 3 = 6.",
    frames: [
      { call: "sumUp(4)", localN: 4, pending: "4 + [waiting...]", status: "paused" },
      { call: "sumUp(3)", localN: 3, pending: "3 + 3 = 6 → return 6", status: "returning" },
    ],
    outputSoFar: "returning 6 → sumUp(4)",
  },
  {
    step: 7,
    line: 4,
    caption: "Unwind #3: Frame #1 finally resumes with its original n = 4 (never overwritten!) -> returns 4 + 6 = 10.",
    frames: [{ call: "sumUp(4)", localN: 4, pending: "4 + 6 = 10 → FINAL RETURN", status: "returning" }],
    outputSoFar: "Final Output = 10",
  },
];

type RecChoice = "correct_10" | "overwrite_4" | "shortcircuit_1";

export const RecursionLab: React.FC<Props> = ({ onPredictCommit, hasCommitted }) => {
  const [choice, setChoice] = useState<RecChoice | null>(null);
  const [confidence, setConfidence] = useState<number>(75);
  const [stepIdx, setStepIdx] = useState<number>(0);

  const snap = TRACE[stepIdx];

  const handleCommit = () => {
    if (!choice) return;
    setStepIdx(3); // Jump straight to peak stack frame moment so conflict is visceral!
    const correct = choice === "correct_10";
    const miscId =
      choice === "overwrite_4"
        ? "shared-var-overwrite"
        : choice === "shortcircuit_1"
          ? "base-case-shortcircuit"
          : null;
    onPredictCommit(correct, confidence, miscId);
  };

  const codeLines = [
    "function sumUp(n) {",
    "  if (n <= 1) return 1;",
    "  const sub = sumUp(n - 1);",
    "  return n + sub; // Which value of `n` is used here?",
    "}",
  ];

  return (
    <div>
      <div
        style={{
          background: "#141923",
          color: "#f8fafc",
          borderRadius: 12,
          padding: "14px 16px",
          fontFamily: "var(--font-mono)",
          fontSize: 13,
          marginBottom: 12,
        }}
      >
        {codeLines.map((line, i) => {
          const lineNo = i + 1;
          const highlighted = hasCommitted && snap.line === lineNo;
          return (
            <div
              key={lineNo}
              style={{
                padding: "2px 8px",
                borderRadius: 6,
                background: highlighted ? "rgba(59, 130, 246, 0.32)" : "transparent",
                borderLeft: highlighted ? "3px solid #60a5fa" : "3px solid transparent",
              }}
            >
              <span style={{ color: "#64748b", marginRight: 12 }}>{lineNo}</span>
              {line}
            </div>
          );
        })}
      </div>

      {hasCommitted ? (
        <div>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 8 }}>
            <strong style={{ fontSize: 13.5 }}>
              Call-Stack Time Machine — Step {snap.step} / {TRACE.length}
            </strong>
            <div style={{ display: "flex", gap: 6 }}>
              <button
                className="btn btn-secondary"
                style={{ padding: "6px 10px" }}
                disabled={stepIdx === 0}
                onClick={() => setStepIdx((s) => Math.max(0, s - 1))}
              >
                <ChevronLeft size={15} /> Prev
              </button>
              <button
                className="btn btn-cobalt"
                style={{ padding: "6px 10px" }}
                disabled={stepIdx === TRACE.length - 1}
                onClick={() => setStepIdx((s) => Math.min(TRACE.length - 1, s + 1))}
              >
                Next <ChevronRight size={15} />
              </button>
            </div>
          </div>

          <div className="stack-tower">
            {snap.frames.map((fr, idx) => (
              <div
                key={fr.call}
                className={`stack-frame ${
                  fr.status === "active"
                    ? "active-frame"
                    : fr.status === "returning"
                      ? "returning-frame"
                      : ""
                }`}
              >
                <div>
                  <span className="mono" style={{ fontWeight: 700, fontSize: 13.5 }}>
                    Frame #{idx + 1}: {fr.call}
                  </span>
                  <div style={{ fontSize: 12, color: "var(--ink-secondary)" }}>{fr.pending}</div>
                </div>
                <div
                  className="mono"
                  style={{
                    padding: "4px 10px",
                    borderRadius: 8,
                    background: "rgba(56, 189, 248, 0.16)",
                    border: "1px solid rgba(56, 189, 248, 0.35)",
                    color: "var(--cyan)",
                    fontWeight: 700,
                    fontSize: 13,
                  }}
                >
                  local n = {fr.localN}
                </div>
              </div>
            ))}
          </div>
          <div
            style={{
              marginTop: 10,
              padding: "11px 13px",
              borderRadius: 10,
              background: "rgba(56, 189, 248, 0.14)",
              border: "1px solid rgba(56, 189, 248, 0.3)",
              fontSize: 13,
              display: "flex",
              justifyContent: "space-between",
              gap: 10,
            }}
          >
            <span>{snap.caption}</span>
            <strong className="mono" style={{ whiteSpace: "nowrap", color: "var(--cyan)" }}>
              {snap.outputSoFar}
            </strong>
          </div>
        </div>
      ) : (
        <div style={{ padding: "20px 14px", background: "rgba(7, 11, 20, 0.65)", border: "1px solid var(--border)", borderRadius: 12, marginBottom: 12, fontSize: 13.5, color: "var(--ink-soft)" }}>
          Commit your mental model of `sumUp(4)` below to unlock the interactive Call-Stack Frame Time Machine.
        </div>
      )}

      <div style={{ marginTop: 14 }}>
        <strong style={{ fontSize: 14 }}>
          Predict what `sumUp(4)` returns AND what happens to Frame #1&apos;s local `n` after `sumUp(1)` finishes:
        </strong>
        <div className="choice-list">
          <button
            className={`choice-btn ${choice === "overwrite_4" ? "selected" : ""}`}
            onClick={() => setChoice("overwrite_4")}
          >
            <strong>A. Returns 4</strong> — Deeper calls decrement the shared variable `n` down to `1`, so every addition adds `1 + 1 + 1 + 1`.
          </button>
          <button
            className={`choice-btn ${choice === "shortcircuit_1" ? "selected" : ""}`}
            onClick={() => setChoice("shortcircuit_1")}
          >
            <strong>B. Returns 1</strong> — Once `n &lt;= 1` triggers `return 1`, the whole function immediately exits with `1`.
          </button>
          <button
            className={`choice-btn ${choice === "correct_10" ? "selected" : ""}`}
            onClick={() => setChoice("correct_10")}
          >
            <strong>C. Returns 10</strong> — Four separate stack frames preserve `n = 4, 3, 2, 1` independently and unwind `1 → 3 → 6 → 10`.
          </button>
        </div>

        <div className="slider-block">
          <div className="slider-row">
            <span>Confidence Calibration</span>
            <span className="mono">{confidence}%</span>
          </div>
          <input type="range" min={10} max={100} step={5} value={confidence} onChange={(e) => setConfidence(Number(e.target.value))} />
        </div>

        <button className="btn btn-primary" disabled={!choice} onClick={handleCommit}>
          <Play size={16} /> {hasCommitted ? "Re-run Prediction" : "Launch Call-Stack Time Machine"}
        </button>
      </div>
    </div>
  );
};
