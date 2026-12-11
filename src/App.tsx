import React, { useEffect, useState } from "react";
import {
  Activity,
  BookOpen,
  Compass,
  FlaskConical,
  Moon,
  Network,
  Sun,
  Volume2,
  VolumeX,
} from "lucide-react";
import { EmpiricalMetrics, LabAttempt, LabId } from "./data/curriculum";
import { ImpetusLab } from "./labs/ImpetusLab";
import { BayesLab } from "./labs/BayesLab";
import { RecursionLab } from "./labs/RecursionLab";
import { GradientLab } from "./labs/GradientLab";
import { DiagnosisSocraticPanel } from "./components/DiagnosisSocraticPanel";
import { KnowledgeGraphView } from "./components/KnowledgeGraphView";
import { TelemetryView } from "./components/TelemetryView";
import { soundEngine } from "./utils/soundEngine";
import { ThemeMode } from "./utils/theme";

type ViewMode = "labs" | "graph" | "telemetry";

const LAB_META: {
  id: LabId;
  plate: string;
  domain: string;
  title: string;
  subtitle: string;
  defaultMisc: string;
}[] = [
  {
    id: "impetus",
    plate: "Plate I",
    domain: "Physics",
    title: "Orbital Release Bench",
    subtitle: "Draw-to-predict RK4 vs. FCI impetus",
    defaultMisc: "curvilinear-impetus",
  },
  {
    id: "bayes",
    plate: "Plate II",
    domain: "Probability",
    title: "Base-Rate Matrix Lab",
    subtitle: "Eddy (1982) & custom natural frequencies",
    defaultMisc: "base-rate-neglect",
  },
  {
    id: "recursion",
    plate: "Plate III",
    domain: "Computer Science",
    title: "Call-Tree & Stack Machine",
    subtitle: "Frames, Fib memoization & binary search",
    defaultMisc: "shared-var-overwrite",
  },
  {
    id: "gradient",
    plate: "Plate IV",
    domain: "Optimization & ML",
    title: "Contour & Momentum Lab",
    subtitle: "Custom f(x,y) AST & SGD/Mom/Adam race",
    defaultMisc: "zero-grad-optimum",
  },
];

export default function App() {
  const [view, setView] = useState<ViewMode>("labs");
  const [activeLab, setActiveLab] = useState<LabId>("impetus");
  const [theme, setTheme] = useState<ThemeMode>("paper");
  const [muted, setMuted] = useState<boolean>(() => soundEngine.isMuted());
  const [attempts, setAttempts] = useState<Record<LabId, LabAttempt | undefined>>({
    impetus: undefined,
    bayes: undefined,
    recursion: undefined,
    gradient: undefined,
  });

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
  }, [theme]);

  const currentMeta = LAB_META.find((l) => l.id === activeLab)!;
  const currentAttempt = attempts[activeLab];

  const handlePredictCommit = (
    predictedCorrectly: boolean,
    confidence: number,
    misconceptionId: string | null,
    empirical?: EmpiricalMetrics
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
        empirical,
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

  const handleToggleTheme = () => {
    soundEngine.playDetent(true);
    setTheme((prev) => (prev === "paper" ? "observatory" : "paper"));
  };

  const handleToggleMute = () => {
    const nextMuted = soundEngine.toggleMute();
    setMuted(nextMuted);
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
            <p className="brand-sub">Explorable STEM Misconception Monograph · ConstructEd 2026</p>
          </div>
        </div>

        <div className="topbar-controls">
          <nav className="nav-pills" aria-label="Primary sections">
            <button
              className={`nav-pill ${view === "labs" ? "active" : ""}`}
              onClick={() => {
                soundEngine.playDetent();
                setView("labs");
              }}
            >
              <FlaskConical size={14} /> Instrument Labs
            </button>
            <button
              className={`nav-pill ${view === "graph" ? "active" : ""}`}
              onClick={() => {
                soundEngine.playDetent();
                setView("graph");
              }}
            >
              <Network size={14} /> Concept Atlas
            </button>
            <button
              className={`nav-pill ${view === "telemetry" ? "active" : ""}`}
              onClick={() => {
                soundEngine.playDetent();
                setView("telemetry");
              }}
            >
              <Activity size={14} /> Evidence &amp; Certificate
            </button>
          </nav>

          <span className="utility-divider" aria-hidden="true" />

          <button
            className={`icon-toggle ${!muted ? "active-accent" : ""}`}
            onClick={handleToggleMute}
            title={muted ? "Unmute acoustic physics feedback" : "Mute acoustic physics feedback"}
            aria-label={muted ? "Unmute audio" : "Mute audio"}
          >
            {muted ? <VolumeX size={14} /> : <Volume2 size={14} />}
            <span>{muted ? "Muted" : "Audio"}</span>
          </button>

          <button
            className="icon-toggle"
            onClick={handleToggleTheme}
            title="Switch between Paper Monograph and Observatory Ink dark mode"
            aria-label="Toggle theme"
          >
            {theme === "paper" ? <Moon size={14} /> : <Sun size={14} />}
            <span>{theme === "paper" ? "Observatory Ink" : "Paper Monograph"}</span>
          </button>
        </div>
      </header>

      <section className="hero-strip">
        <div>
          <span className="hero-eyebrow">
            <Compass size={12} /> Predict · Observe Conflict · Diagnose · Transfer
          </span>
          <h2>Shatter hidden STEM misconceptions before memorizing formulas.</h2>
          <p>
            Passive AI explanations reinforce an illusion of competence. AxiomLens asks you to{" "}
            <strong>sketch or commit your intuition first</strong>, overlays your mental model directly onto live
            RK4, Bayesian, Call-Stack, and custom <code className="mono">f(x,y)</code> instruments, classifies the
            exact fallacy from published education research, and verifies conceptual change through transfer checks.
          </p>
        </div>

        <div className="kpi-grid">
          <div className="kpi-box">
            <div className="kpi-label">Plates Explored</div>
            <div className="kpi-value">{attemptedList.length} / 4</div>
            <div className="kpi-hint">Zero API key · 100% client-side</div>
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
            <div className="kpi-hint">Published cognitive fallacies</div>
          </div>
          <div className="kpi-box">
            <div className="kpi-label">Research Grounding</div>
            <div className="kpi-value" style={{ fontSize: 14, paddingTop: 4, color: "var(--brass)" }}>
              <BookOpen size={13} style={{ verticalAlign: "-2px", marginRight: 4 }} />
              PER Verified
            </div>
            <div className="kpi-hint">Hestenes · Eddy · Sorva · Hake</div>
          </div>
        </div>
      </section>

      {view === "labs" && (
        <>
          <div className="lab-tabs">
            {LAB_META.map((lab) => {
              const att = attempts[lab.id];
              const status = !att ? "unexplored" : att.transferPassed ? "mastered" : "misconception";
              const statusLabel = !att ? "Unexplored" : att.transferPassed ? "Mastered" : "In Progress";
              return (
                <button
                  key={lab.id}
                  className={`lab-tab ${activeLab === lab.id ? "active" : ""}`}
                  onClick={() => {
                    soundEngine.playDetent();
                    setActiveLab(lab.id);
                  }}
                >
                  <div className="lab-tab-top">
                    <span className="domain-badge">
                      {lab.plate} · {lab.domain}
                    </span>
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
                  <h3 className="panel-title">
                    {currentMeta.plate} — {currentMeta.title}
                  </h3>
                  <div className="panel-subtitle">{currentMeta.subtitle}</div>
                </div>
                <div className="step-indicator">
                  <span className={`step-chip ${!currentAttempt ? "active" : "done"}`}>1. Predict</span>
                  <span
                    className={`step-chip ${
                      currentAttempt && !currentAttempt.transferPassed
                        ? "active"
                        : currentAttempt?.transferPassed
                          ? "done"
                          : ""
                    }`}
                  >
                    2. Observe
                  </span>
                  <span className={`step-chip ${currentAttempt?.transferPassed ? "done" : ""}`}>3. Transfer</span>
                </div>
              </div>

              {activeLab === "impetus" && (
                <ImpetusLab
                  onPredictCommit={handlePredictCommit}
                  hasCommitted={Boolean(currentAttempt)}
                  theme={theme}
                />
              )}
              {activeLab === "bayes" && (
                <BayesLab
                  onPredictCommit={handlePredictCommit}
                  hasCommitted={Boolean(currentAttempt)}
                  theme={theme}
                />
              )}
              {activeLab === "recursion" && (
                <RecursionLab
                  onPredictCommit={handlePredictCommit}
                  hasCommitted={Boolean(currentAttempt)}
                  theme={theme}
                />
              )}
              {activeLab === "gradient" && (
                <GradientLab
                  onPredictCommit={handlePredictCommit}
                  hasCommitted={Boolean(currentAttempt)}
                  theme={theme}
                />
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
          theme={theme}
          onSelectLab={(id) => {
            setActiveLab(id);
            setView("labs");
          }}
        />
      )}

      {view === "telemetry" && <TelemetryView attempts={attempts} theme={theme} />}

      <footer className="footer-note">
        <span>
          AxiomLens · Built for ConstructEd 2026 (Understand &amp; Diagnose · Explain &amp; Explore · Support &amp;
          Empower)
        </span>
        <span>Privacy-first: zero servers, zero tracking — all telemetry stays strictly in your browser.</span>
      </footer>
    </div>
  );
}
