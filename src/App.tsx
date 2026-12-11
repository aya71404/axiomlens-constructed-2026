import React, { useState } from "react";
import { Activity, Compass, FlaskConical, Network } from "lucide-react";
import { LabAttempt, LabId } from "./data/curriculum";
import { ImpetusLab } from "./labs/ImpetusLab";
import { BayesLab } from "./labs/BayesLab";
import { RecursionLab } from "./labs/RecursionLab";
import { GradientLab } from "./labs/GradientLab";
import { DiagnosisSocraticPanel } from "./components/DiagnosisSocraticPanel";
import { KnowledgeGraphView } from "./components/KnowledgeGraphView";
import { TelemetryView } from "./components/TelemetryView";

type ViewMode = "labs" | "graph" | "telemetry";

const LAB_META: {
  id: LabId;
  domain: string;
  title: string;
  subtitle: string;
  defaultMisc: string;
}[] = [
  {
    id: "impetus",
    domain: "Physics",
    title: "Orbital Release Lab",
    subtitle: "Newtonian inertia vs. curvilinear impetus",
    defaultMisc: "curvilinear-impetus",
  },
  {
    id: "bayes",
    domain: "Probability",
    title: "Base-Rate Matrix Lab",
    subtitle: "Natural frequencies vs. inverse fallacy",
    defaultMisc: "base-rate-neglect",
  },
  {
    id: "recursion",
    domain: "Computer Science",
    title: "Call-Stack Time Machine",
    subtitle: "Isolated frames vs. shared-var overwrite",
    defaultMisc: "shared-var-overwrite",
  },
  {
    id: "gradient",
    domain: "Optimization & ML",
    title: "Saddle & Momentum Lab",
    subtitle: "Non-convex dynamics vs. zero-grad myth",
    defaultMisc: "zero-grad-optimum",
  },
];

export default function App() {
  const [view, setView] = useState<ViewMode>("labs");
  const [activeLab, setActiveLab] = useState<LabId>("impetus");
  const [attempts, setAttempts] = useState<Record<LabId, LabAttempt | undefined>>({
    impetus: undefined,
    bayes: undefined,
    recursion: undefined,
    gradient: undefined,
  });

  const currentMeta = LAB_META.find((l) => l.id === activeLab)!;
  const currentAttempt = attempts[activeLab];

  const handlePredictCommit = (
    predictedCorrectly: boolean,
    confidence: number,
    misconceptionId: string | null
  ) => {
    setAttempts((prev) => ({
      ...prev,
      [activeLab]: {
        labId: activeLab,
        predictedCorrectly,
        confidence,
        diagnosedMisconceptionId: misconceptionId,
        transferPassed: prev[activeLab]?.transferPassed ?? false,
        timestamp: Date.now(),
      },
    }));
  };

  const handleTransferPass = () => {
    setAttempts((prev) => {
      const existing = prev[activeLab];
      if (!existing) return prev;
      return {
        ...prev,
        [activeLab]: { ...existing, transferPassed: true },
      };
    });
  };

  const attemptedList = Object.values(attempts).filter((a): a is LabAttempt => Boolean(a));
  const masteredCount = attemptedList.filter((a) => a.transferPassed).length;
  const conflictsFound = attemptedList.filter((a) => !a.predictedCorrectly).length;

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand">
          <div className="brand-mark">A</div>
          <div>
            <h1 className="brand-title">AxiomLens</h1>
            <p className="brand-sub">Counterfactual Misconception Laboratory · ConstructEd 2026</p>
          </div>
        </div>

        <nav className="nav-pills">
          <button className={`nav-pill ${view === "labs" ? "active" : ""}`} onClick={() => setView("labs")}>
            <FlaskConical size={15} /> Interactive Labs
          </button>
          <button className={`nav-pill ${view === "graph" ? "active" : ""}`} onClick={() => setView("graph")}>
            <Network size={15} /> Knowledge Graph
          </button>
          <button className={`nav-pill ${view === "telemetry" ? "active" : ""}`} onClick={() => setView("telemetry")}>
            <Activity size={15} /> Learning Telemetry
          </button>
        </nav>
      </header>

      <section className="hero-strip">
        <div>
          <span className="hero-eyebrow">
            <Compass size={13} /> Predict · Observe Conflict · Diagnose · Transfer
          </span>
          <h2>Shatter hidden STEM misconceptions before memorizing formulas.</h2>
          <p>
            Generic AI tutors give answers that create an illusion of competence. AxiomLens forces you to commit a prediction with confidence calibration, overlays your ghost mental model directly onto live simulations, classifies the exact cognitive fallacy from education research, and verifies conceptual change through Socratic transfer checks.
          </p>
        </div>

        <div className="kpi-grid">
          <div className="kpi-box">
            <div className="kpi-label">Labs Explored</div>
            <div className="kpi-value">{attemptedList.length} / 4</div>
            <div className="kpi-hint">Zero API key required</div>
          </div>
          <div className="kpi-box">
            <div className="kpi-label">Concepts Mastered</div>
            <div className="kpi-value" style={{ color: "var(--emerald)" }}>
              {masteredCount} / 4
            </div>
            <div className="kpi-hint">Verified via novel transfer</div>
          </div>
          <div className="kpi-box">
            <div className="kpi-label">Conflicts Surfaced</div>
            <div className="kpi-value" style={{ color: "var(--vermilion)" }}>
              {conflictsFound}
            </div>
            <div className="kpi-hint">Named cognitive fallacies</div>
          </div>
          <div className="kpi-box">
            <div className="kpi-label">AI Tutor Mode</div>
            <div className="kpi-value" style={{ fontSize: 16, paddingTop: 4 }}>
              Hybrid Local
            </div>
            <div className="kpi-hint">Deterministic + optional BYOK</div>
          </div>
        </div>
      </section>

      {view === "labs" && (
        <>
          <div className="lab-tabs">
            {LAB_META.map((lab) => {
              const att = attempts[lab.id];
              const status = !att ? "unexplored" : att.transferPassed ? "mastered" : "misconception";
              const statusLabel = !att ? "New" : att.transferPassed ? "Mastered" : "In Progress";
              return (
                <button
                  key={lab.id}
                  className={`lab-tab ${activeLab === lab.id ? "active" : ""}`}
                  onClick={() => setActiveLab(lab.id)}
                >
                  <div className="lab-tab-top">
                    <span className="domain-badge">{lab.domain}</span>
                    <span className={`status-dot ${status}`}>{statusLabel}</span>
                  </div>
                  <h3 className="lab-tab-title">{lab.title}</h3>
                  <p className="lab-tab-sub">{lab.subtitle}</p>
                </button>
              );
            })}
          </div>

          <main className="lab-stage">
            <div className="panel">
              <div className="panel-header">
                <div>
                  <h3 className="panel-title">{currentMeta.title}</h3>
                  <div style={{ fontSize: 12.5, color: "var(--ink-secondary)" }}>{currentMeta.subtitle}</div>
                </div>
                <div className="step-indicator">
                  <span className={`step-chip ${!currentAttempt ? "active" : "done"}`}>1. Predict</span>
                  <span className={`step-chip ${currentAttempt && !currentAttempt.transferPassed ? "active" : currentAttempt?.transferPassed ? "done" : ""}`}>
                    2. Observe
                  </span>
                  <span className={`step-chip ${currentAttempt?.transferPassed ? "done" : ""}`}>3. Transfer</span>
                </div>
              </div>

              {activeLab === "impetus" && (
                <ImpetusLab onPredictCommit={handlePredictCommit} hasCommitted={Boolean(currentAttempt)} />
              )}
              {activeLab === "bayes" && (
                <BayesLab onPredictCommit={handlePredictCommit} hasCommitted={Boolean(currentAttempt)} />
              )}
              {activeLab === "recursion" && (
                <RecursionLab onPredictCommit={handlePredictCommit} hasCommitted={Boolean(currentAttempt)} />
              )}
              {activeLab === "gradient" && (
                <GradientLab onPredictCommit={handlePredictCommit} hasCommitted={Boolean(currentAttempt)} />
              )}
            </div>

            <DiagnosisSocraticPanel
              key={activeLab}
              attempt={currentAttempt}
              defaultMisconceptionId={currentMeta.defaultMisc}
              onTransferPass={handleTransferPass}
            />
          </main>
        </>
      )}

      {view === "graph" && (
        <KnowledgeGraphView
          attempts={attempts}
          onSelectLab={(id) => {
            setActiveLab(id);
            setView("labs");
          }}
        />
      )}

      {view === "telemetry" && <TelemetryView attempts={attempts} />}

      <footer className="footer-note">
        <span>AxiomLens · Built for ConstructEd 2026 (Understand &amp; Diagnose · Explain &amp; Explore · Support &amp; Empower)</span>
        <span>Privacy-first: all learning telemetry stays locally in your browser.</span>
      </footer>
    </div>
  );
}
