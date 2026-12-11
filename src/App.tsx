import React, { useEffect, useState } from "react";
import { Award, Moon, Network, Sun, Volume2, VolumeX } from "lucide-react";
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

const PLATES: {
  id: LabId;
  roman: string;
  label: string;
  defaultMisc: string;
}[] = [
  { id: "impetus", roman: "I.", label: "Orbit", defaultMisc: "curvilinear-impetus" },
  { id: "bayes", roman: "II.", label: "Bayes", defaultMisc: "base-rate-neglect" },
  { id: "recursion", roman: "III.", label: "Stack", defaultMisc: "shared-var-overwrite" },
  { id: "gradient", roman: "IV.", label: "Contour", defaultMisc: "zero-grad-optimum" },
];

export default function App() {
  const [view, setView] = useState<ViewMode>("labs");
  const [activeLab, setActiveLab] = useState<LabId>("impetus");
  const [theme, setTheme] = useState<ThemeMode>("paper");
  const [muted, setMuted] = useState<boolean>(() => soundEngine.isMuted());
  const [confidenceByLab, setConfidenceByLab] = useState<Record<LabId, number>>({
    impetus: 80,
    bayes: 80,
    recursion: 75,
    gradient: 75,
  });
  const [attempts, setAttempts] = useState<Record<LabId, LabAttempt | undefined>>({
    impetus: undefined,
    bayes: undefined,
    recursion: undefined,
    gradient: undefined,
  });

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
  }, [theme]);

  const currentPlate = PLATES.find((p) => p.id === activeLab)!;
  const currentAttempt = attempts[activeLab];
  const currentConfidence = confidenceByLab[activeLab];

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

  const masteredCount = Object.values(attempts).filter((a) => a?.transferPassed).length;

  return (
    <div className="app-shell">
      {/* Ultra-Crisp Minimalist 54px Single-Row Header Bar */}
      <header className="topbar">
        <button
          className="brand-inline"
          onClick={() => {
            soundEngine.playDetent();
            setView("labs");
          }}
          aria-label="AxiomLens home"
        >
          <span className="brand-hairline" aria-hidden="true" />
          <h1 className="brand-wordmark">AxiomLens</h1>
        </button>

        <nav className="plate-segmented" aria-label="Interactive Plates">
          {PLATES.map((plate) => {
            const att = attempts[plate.id];
            const isActive = view === "labs" && activeLab === plate.id;
            return (
              <button
                key={plate.id}
                className={`plate-seg-btn ${isActive ? "active" : ""}`}
                onClick={() => {
                  soundEngine.playDetent();
                  setActiveLab(plate.id);
                  setView("labs");
                }}
              >
                <span className="plate-roman">{plate.roman}</span>
                <span>{plate.label}</span>
                {att?.transferPassed ? (
                  <span className="seg-dot mastered" title="Mastered" />
                ) : att && !att.predictedCorrectly ? (
                  <span className="seg-dot conflict" title="Conflict active" />
                ) : null}
              </button>
            );
          })}
        </nav>

        <div className="header-utils">
          <button
            className={`util-btn ${view === "graph" ? "active" : ""}`}
            onClick={() => {
              soundEngine.playDetent();
              setView((v) => (v === "graph" ? "labs" : "graph"));
            }}
          >
            <Network size={14} />
            <span>Atlas</span>
          </button>

          <button
            className={`util-btn ${view === "telemetry" ? "active" : ""}`}
            onClick={() => {
              soundEngine.playDetent();
              setView((v) => (v === "telemetry" ? "labs" : "telemetry"));
            }}
          >
            <Award size={14} />
            <span>Certificate</span>
            {masteredCount > 0 && <span className="util-badge">{masteredCount}/4</span>}
          </button>

          <span className="utility-divider" aria-hidden="true" />

          <button
            className={`util-btn ${!muted ? "sound-on" : ""}`}
            onClick={handleToggleMute}
            title={muted ? "Unmute tactile sound" : "Mute tactile sound"}
            aria-label={muted ? "Unmute sound" : "Mute sound"}
          >
            {muted ? <VolumeX size={14} /> : <Volume2 size={14} />}
            <span>Sound</span>
          </button>

          <button
            className="util-btn"
            onClick={handleToggleTheme}
            title="Toggle Ink / Paper theme"
            aria-label="Toggle theme"
          >
            {theme === "paper" ? <Moon size={14} /> : <Sun size={14} />}
            <span>{theme === "paper" ? "Ink" : "Paper"}</span>
          </button>
        </div>
      </header>

      {/* Immediate Full-Viewport Interactive Instrument Stage */}
      {view === "labs" && (
        <main className="lab-stage">
          <section className="bench-card" aria-label={`Plate ${currentPlate.roman} ${currentPlate.label}`}>
            {activeLab === "impetus" && (
              <ImpetusLab
                onPredictCommit={handlePredictCommit}
                hasCommitted={Boolean(currentAttempt)}
                confidence={currentConfidence}
                theme={theme}
              />
            )}
            {activeLab === "bayes" && (
              <BayesLab
                onPredictCommit={handlePredictCommit}
                hasCommitted={Boolean(currentAttempt)}
                confidence={currentConfidence}
                theme={theme}
              />
            )}
            {activeLab === "recursion" && (
              <RecursionLab
                onPredictCommit={handlePredictCommit}
                hasCommitted={Boolean(currentAttempt)}
                confidence={currentConfidence}
                theme={theme}
              />
            )}
            {activeLab === "gradient" && (
              <GradientLab
                onPredictCommit={handlePredictCommit}
                hasCommitted={Boolean(currentAttempt)}
                confidence={currentConfidence}
                theme={theme}
              />
            )}
          </section>

          <DiagnosisSocraticPanel
            key={activeLab}
            labId={activeLab}
            attempt={currentAttempt}
            defaultMisconceptionId={currentPlate.defaultMisc}
            confidence={currentConfidence}
            onConfidenceChange={(val) =>
              setConfidenceByLab((prev) => ({ ...prev, [activeLab]: val }))
            }
            onTransferPass={handleTransferPass}
          />
        </main>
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

      <footer className="colophon">
        <span>AxiomLens · Deterministic Interactive STEM Monograph</span>
        <span>100% Client-Side · Zero API Keys · Zero Tracking</span>
      </footer>
    </div>
  );
}
