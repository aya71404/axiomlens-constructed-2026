import React, { useState } from "react";
import { ArrowRight, Check, CheckCircle2, Sparkles } from "lucide-react";
import { LabAttempt, LabId, MISCONCEPTIONS, MisconceptionDef } from "../data/curriculum";
import { soundEngine } from "../utils/soundEngine";

interface Props {
  labId: LabId;
  attempt: LabAttempt | undefined;
  defaultMisconceptionId: string;
  confidence: number;
  onConfidenceChange: (value: number) => void;
  onTransferPass: () => void;
}

const FRAMING_BY_LAB: Record<
  LabId,
  { question: string; cue: string }
> = {
  impetus: {
    question: "When the tether snaps at the release gate, what path does the bob actually follow?",
    cue: "Drag the brass dial to position the release gate anywhere around 360°, sketch your predicted path on the parchment, calibrate confidence above, then click Release & Compare.",
  },
  bayes: {
    question: "When a rare condition tests positive, how likely is it a true case versus a false alarm?",
    cue: "Set your posterior estimate below the 1,000-person census grid, calibrate confidence above, then partition the cohort.",
  },
  recursion: {
    question: "When recursion hits its base case, are earlier frames' local variables preserved or overwritten?",
    cue: "Inspect the code, select your prediction for fact(4) below the machine, and step through the live stack frames.",
  },
  gradient: {
    question: "When an optimizer stalls at zero slope, has it found the global minimum—or a local trap?",
    cue: "Pick your prediction below the contour map, calibrate confidence above, and drop SGD, Momentum, and Adam together.",
  },
};

export const DiagnosisSocraticPanel: React.FC<Props> = ({
  labId,
  attempt,
  defaultMisconceptionId,
  confidence,
  onConfidenceChange,
  onTransferPass,
}) => {
  const [activeStepIdx, setActiveStepIdx] = useState<number>(0);
  const [socraticAnswers, setSocraticAnswers] = useState<Record<number, number>>({});
  const [transferSelected, setTransferSelected] = useState<number | null>(null);

  const framing = FRAMING_BY_LAB[labId];

  if (!attempt) {
    return (
      <aside className="rail-card" aria-label="Prediction protocol">
        <div className="rail-eyebrow">
          <span>Inquiry Protocol</span>
          <span>Step 1 of 3</span>
        </div>

        {/* Calm 3-Step Visual Cue */}
        <div className="protocol-steps" aria-label="Steps">
          <span className="protocol-step active">
            <span className="step-num">1</span>
            Commit
          </span>
          <span className="step-sep" aria-hidden="true" />
          <span className="protocol-step">
            <span className="step-num">2</span>
            Run
          </span>
          <span className="step-sep" aria-hidden="true" />
          <span className="protocol-step">
            <span className="step-num">3</span>
            Transfer
          </span>
        </div>

        {/* Single-Sentence Framing Question */}
        <h2 className="framing-question">{framing.question}</h2>

        {/* Interactive Confidence Calibration */}
        <div className="confidence-dock">
          <div className="confidence-head">
            <span className="confidence-label">Confidence before observing</span>
            <span className="confidence-val">{confidence}%</span>
          </div>
          <input
            type="range"
            min={10}
            max={100}
            step={5}
            value={confidence}
            aria-label="Prediction confidence percentage"
            onChange={(e) => {
              soundEngine.playDetent();
              onConfidenceChange(Number(e.target.value));
            }}
          />
          <div className="confidence-scale">
            <span>Guessing</span>
            <span>Unsure</span>
            <span>Certain</span>
          </div>
        </div>

        <div className="rail-cue">{framing.cue}</div>
      </aside>
    );
  }

  const activeMisc: MisconceptionDef =
    MISCONCEPTIONS[attempt.diagnosedMisconceptionId || defaultMisconceptionId] ||
    MISCONCEPTIONS[defaultMisconceptionId];

  const steps = activeMisc.socraticSteps;
  const safeIdx = Math.min(activeStepIdx, steps.length - 1);
  const currentStep = steps[safeIdx];
  const picked = socraticAnswers[safeIdx];

  const handleSocraticPick = (sIdx: number, cIdx: number, isInsight: boolean) => {
    setSocraticAnswers((prev) => ({ ...prev, [sIdx]: cIdx }));
    if (isInsight) soundEngine.playPluck(6, true);
    else soundEngine.playDetent(true);
  };

  const handleTransferClick = (idx: number, isCorrect: boolean) => {
    setTransferSelected(idx);
    if (isCorrect) {
      soundEngine.playChime();
      onTransferPass();
    } else {
      soundEngine.playConflict();
    }
  };

  return (
    <aside className="rail-card" aria-label="Diagnostic verdict and transfer check">
      {/* Calm 3-Step Visual Progress */}
      <div className="protocol-steps" style={{ paddingBottom: 12, marginBottom: 14 }}>
        <span className="protocol-step done">
          <span className="step-num">
            <Check size={11} strokeWidth={3} />
          </span>
          Commit
        </span>
        <span className="step-sep" aria-hidden="true" />
        <span className={`protocol-step ${attempt.transferPassed ? "done" : "active"}`}>
          <span className="step-num">
            {attempt.transferPassed ? <Check size={11} strokeWidth={3} /> : "2"}
          </span>
          Diagnose
        </span>
        <span className="step-sep" aria-hidden="true" />
        <span className={`protocol-step ${attempt.transferPassed ? "done" : ""}`}>
          <span className="step-num">
            {attempt.transferPassed ? <Check size={11} strokeWidth={3} /> : "3"}
          </span>
          Transfer
        </span>
      </div>

      {/* Bold Typographic Verdict + 1-Line Empirical Citation */}
      <div className={`verdict-block ${attempt.predictedCorrectly ? "aligned" : ""}`}>
        <div className="verdict-kicker">
          {attempt.predictedCorrectly
            ? `Model Aligned · ${attempt.confidence}% Confidence`
            : attempt.confidence >= 70
              ? `High-Confidence Conflict · ${attempt.confidence}%`
              : `Cognitive Conflict · ${attempt.confidence}%`}
        </div>
        <h2 className="verdict-title">
          {attempt.predictedCorrectly ? `Avoided ${activeMisc.shortLabel}` : activeMisc.name}
        </h2>
        <div className="verdict-citation">{activeMisc.shortCitation}</div>
        <p className="verdict-body">
          {attempt.predictedCorrectly
            ? "Your prediction matched ground truth. Prove deep structural transfer on the novel scenario below."
            : activeMisc.whyBrainsBelieveIt}
        </p>
        {attempt.empirical && <div className="empirical-pill">{attempt.empirical.summary}</div>}
      </div>

      {/* Single-Question Socratic Step Card */}
      <div className="rail-section">
        <div className="rail-section-head">
          <span className="rail-section-title">
            <Sparkles size={13} color="var(--cobalt)" /> Socratic Probe
          </span>
          {steps.length > 1 && (
            <div className="step-dots" role="tablist" aria-label="Socratic steps">
              {steps.map((_, idx) => {
                const ans = socraticAnswers[idx];
                const isDone = ans !== undefined && steps[idx].choices[ans]?.isInsight;
                return (
                  <button
                    key={idx}
                    className={`step-dot-btn ${safeIdx === idx ? "active" : isDone ? "done" : ""}`}
                    onClick={() => {
                      soundEngine.playDetent();
                      setActiveStepIdx(idx);
                    }}
                  >
                    Q{idx + 1}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <p className="probe-q">{currentStep.question}</p>
        <div className="choice-list">
          {currentStep.choices.map((ch, cIdx) => {
            const isPicked = picked === cIdx;
            return (
              <button
                key={cIdx}
                className={`choice-btn ${isPicked ? (ch.isInsight ? "correct-pick" : "selected") : ""}`}
                onClick={() => handleSocraticPick(safeIdx, cIdx, ch.isInsight)}
              >
                {ch.text}
              </button>
            );
          })}
        </div>

        {picked !== undefined && (
          <div className={`feedback-note ${currentStep.choices[picked].isInsight ? "good" : "nudge"}`}>
            {currentStep.choices[picked].feedback}
            {currentStep.choices[picked].isInsight && safeIdx < steps.length - 1 && (
              <div style={{ marginTop: 6 }}>
                <button
                  className="btn btn-sm btn-secondary"
                  onClick={() => {
                    soundEngine.playDetent();
                    setActiveStepIdx(safeIdx + 1);
                  }}
                >
                  Next probe <ArrowRight size={12} />
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Crisp Novel-Context Transfer Check */}
      <div className="rail-section">
        <div className="rail-section-head">
          <span className="rail-section-title">
            <CheckCircle2 size={13} color="var(--emerald)" /> Transfer Check
          </span>
          {attempt.transferPassed && <span className="status-dot mastered">Mastered</span>}
        </div>
        <p className="probe-q" style={{ fontWeight: 500, color: "var(--ink-secondary)" }}>
          {activeMisc.transferQuestion.prompt}
        </p>
        <div className="choice-list">
          {activeMisc.transferQuestion.options.map((opt, oIdx) => {
            const isPicked = transferSelected === oIdx;
            return (
              <button
                key={oIdx}
                className={`choice-btn ${isPicked ? (opt.isCorrect ? "correct-pick" : "selected") : ""}`}
                onClick={() => handleTransferClick(oIdx, opt.isCorrect)}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
        {transferSelected !== null && (
          <div
            className={`feedback-note ${
              activeMisc.transferQuestion.options[transferSelected].isCorrect ? "good" : "nudge"
            }`}
          >
            {activeMisc.transferQuestion.options[transferSelected].explanation}
          </div>
        )}
      </div>
    </aside>
  );
};
