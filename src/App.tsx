import React, { useCallback, useEffect, useRef, useState } from "react";
import { Award, Check, Moon, Network, Sun, Volume2, VolumeX } from "lucide-react";
import { EmpiricalMetrics, LabAttempt, LabId } from "./data/curriculum";
import { ImpetusLab } from "./labs/ImpetusLab";
import { BayesLab } from "./labs/BayesLab";
import { RecursionLab } from "./labs/RecursionLab";
import { GradientLab } from "./labs/GradientLab";
import { DiagnosisSocraticPanel } from "./components/DiagnosisSocraticPanel";
import { KnowledgeGraphView } from "./components/KnowledgeGraphView";
import { TelemetryView } from "./components/TelemetryView";
import {
  AllPlateConfigs,
  BayesShareConfig,
  buildShareUrl,
  clearSessionState,
  decodeShareHash,
  DEFAULT_PLATE_CONFIGS,
  encodeShareHash,
  GradientShareConfig,
  ImpetusShareConfig,
  loadSessionState,
  RecursionShareConfig,
  saveSessionState,
  SharePayload,
} from "./utils/shareCodec";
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

function computeInitialState() {
  const saved = loadSessionState();
  const hashPayload =
    typeof window !== "undefined" ? decodeShareHash(window.location.hash) : null;

  const configs: AllPlateConfigs = {
    impetus: {
      ...DEFAULT_PLATE_CONFIGS.impetus,
      ...(saved?.configs?.impetus ?? {}),
      ...(hashPayload?.impetus ?? {}),
    },
    bayes: {
      ...DEFAULT_PLATE_CONFIGS.bayes,
      ...(saved?.configs?.bayes ?? {}),
      ...(hashPayload?.bayes ?? {}),
    },
    recursion: {
      ...DEFAULT_PLATE_CONFIGS.recursion,
      ...(saved?.configs?.recursion ?? {}),
      ...(hashPayload?.recursion ?? {}),
    },
    gradient: {
      ...DEFAULT_PLATE_CONFIGS.gradient,
      ...(saved?.configs?.gradient ?? {}),
      ...(hashPayload?.gradient ?? {}),
    },
  };

  return {
    activeLab: hashPayload?.plate ?? saved?.activeLab ?? ("impetus" as LabId),
    theme: saved?.theme ?? ("paper" as ThemeMode),
    confidenceByLab: saved?.confidenceByLab ?? {
      impetus: 80,
      bayes: 80,
      recursion: 75,
      gradient: 75,
    },
    attempts: saved?.attempts ?? {
      impetus: undefined,
      bayes: undefined,
      recursion: undefined,
      gradient: undefined,
    },
    configs,
  };
}

export default function App() {
  const initialRef = useRef<ReturnType<typeof computeInitialState> | null>(null);
  if (!initialRef.current) {
    initialRef.current = computeInitialState();
  }
  const init = initialRef.current;

  const [view, setView] = useState<ViewMode>("labs");
  const [activeLab, setActiveLab] = useState<LabId>(init.activeLab);
  const [theme, setTheme] = useState<ThemeMode>(init.theme);
  const [muted, setMuted] = useState<boolean>(() => soundEngine.isMuted());
  const [confidenceByLab, setConfidenceByLab] = useState<Record<LabId, number>>(init.confidenceByLab);
  const [attempts, setAttempts] = useState<Record<LabId, LabAttempt | undefined>>(init.attempts);
  const [plateConfigs, setPlateConfigs] = useState<AllPlateConfigs>(init.configs);

  const [shareCopied, setShareCopied] = useState<boolean>(false);
  const [shareToastMsg, setShareToastMsg] = useState<string | null>(null);
  const [hotkeySignal, setHotkeySignal] = useState<{ kind: "run" | "reset"; seq: number } | null>(null);
  const shareTimerRef = useRef<number | null>(null);

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
  }, [theme]);

  // Persist session seamlessly across reloads
  useEffect(() => {
    saveSessionState({
      version: 2,
      activeLab,
      theme,
      confidenceByLab,
      attempts,
      configs: plateConfigs,
    });
  }, [activeLab, theme, confidenceByLab, attempts, plateConfigs]);

  // Live hashchange support for pasted/shared teacher links (#plate=...)
  useEffect(() => {
    const onHashChange = () => {
      const payload = decodeShareHash(window.location.hash);
      if (!payload) return;
      setActiveLab(payload.plate);
      setView("labs");
      setPlateConfigs((prev) => ({
        impetus: payload.impetus ? { ...prev.impetus, ...payload.impetus } : prev.impetus,
        bayes: payload.bayes ? { ...prev.bayes, ...payload.bayes } : prev.bayes,
        recursion: payload.recursion ? { ...prev.recursion, ...payload.recursion } : prev.recursion,
        gradient: payload.gradient ? { ...prev.gradient, ...payload.gradient } : prev.gradient,
      }));
    };
    window.addEventListener("hashchange", onHashChange);
    return () => window.removeEventListener("hashchange", onHashChange);
  }, []);

  const handleToggleMute = useCallback(() => {
    const nextMuted = soundEngine.toggleMute();
    setMuted(nextMuted);
  }, []);

  // Global keyboard shortcuts: Space = Release/Run, R = Reset, 1-4 = Switch Plates, M = Mute
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName ?? "";
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target?.isContentEditable) {
        return;
      }

      if (e.key === "1" || e.key === "2" || e.key === "3" || e.key === "4") {
        const idx = Number(e.key) - 1;
        const plate = PLATES[idx];
        if (plate) {
          e.preventDefault();
          soundEngine.playDetent();
          setActiveLab(plate.id);
          setView("labs");
        }
        return;
      }

      if (e.key === "m" || e.key === "M") {
        e.preventDefault();
        handleToggleMute();
        return;
      }

      if (view !== "labs") return;

      if (e.key === "r" || e.key === "R") {
        e.preventDefault();
        setHotkeySignal((prev) => ({ kind: "reset", seq: (prev?.seq ?? 0) + 1 }));
        return;
      }

      if (e.code === "Space" || e.key === " ") {
        // Let focused buttons receive normal Space activation
        if (tag === "BUTTON") return;
        e.preventDefault();
        setHotkeySignal((prev) => ({ kind: "run", seq: (prev?.seq ?? 0) + 1 }));
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [view, handleToggleMute]);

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

  const handleShareProblem = useCallback((payload: SharePayload) => {
    const hash = encodeShareHash(payload);
    const fullUrl = buildShareUrl(payload);
    try {
      window.history.replaceState(null, "", hash);
    } catch {
      // ignore
    }

    const notifyCopied = () => {
      soundEngine.playChime();
      setShareCopied(true);
      setShareToastMsg(`Problem link copied (${hash.slice(0, 34)}${hash.length > 34 ? "…" : ""})`);
      if (shareTimerRef.current !== null) window.clearTimeout(shareTimerRef.current);
      shareTimerRef.current = window.setTimeout(() => {
        setShareCopied(false);
        setShareToastMsg(null);
      }, 2600);
    };

    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard
        .writeText(fullUrl)
        .then(notifyCopied)
        .catch(() => {
          notifyCopied();
        });
    } else {
      notifyCopied();
    }
  }, []);

  const handleResetSession = useCallback(() => {
    soundEngine.playDetent(true);
    clearSessionState();
    setAttempts({
      impetus: undefined,
      bayes: undefined,
      recursion: undefined,
      gradient: undefined,
    });
    setConfidenceByLab({
      impetus: 80,
      bayes: 80,
      recursion: 75,
      gradient: 75,
    });
    setPlateConfigs(DEFAULT_PLATE_CONFIGS);
  }, []);

  const updateImpetusConfig = useCallback((cfg: ImpetusShareConfig) => {
    setPlateConfigs((prev) => ({ ...prev, impetus: cfg }));
  }, []);

  const updateBayesConfig = useCallback((cfg: BayesShareConfig) => {
    setPlateConfigs((prev) => ({ ...prev, bayes: cfg }));
  }, []);

  const updateRecursionConfig = useCallback((cfg: RecursionShareConfig) => {
    setPlateConfigs((prev) => ({ ...prev, recursion: cfg }));
  }, []);

  const updateGradientConfig = useCallback((cfg: GradientShareConfig) => {
    setPlateConfigs((prev) => ({ ...prev, gradient: cfg }));
  }, []);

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
          {PLATES.map((plate, idx) => {
            const att = attempts[plate.id];
            const isActive = view === "labs" && activeLab === plate.id;
            return (
              <button
                key={plate.id}
                className={`plate-seg-btn ${isActive ? "active" : ""}`}
                title={`Switch to Plate ${plate.roman} ${plate.label} (Shortcut: ${idx + 1})`}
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
            title={muted ? "Unmute tactile sound (M)" : "Mute tactile sound (M)"}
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
                initialConfig={plateConfigs.impetus}
                onConfigChange={updateImpetusConfig}
                onShareProblem={handleShareProblem}
                shareCopied={shareCopied}
                hotkeySignal={hotkeySignal}
              />
            )}
            {activeLab === "bayes" && (
              <BayesLab
                onPredictCommit={handlePredictCommit}
                hasCommitted={Boolean(currentAttempt)}
                confidence={currentConfidence}
                theme={theme}
                initialConfig={plateConfigs.bayes}
                onConfigChange={updateBayesConfig}
                onShareProblem={handleShareProblem}
                shareCopied={shareCopied}
                hotkeySignal={hotkeySignal}
              />
            )}
            {activeLab === "recursion" && (
              <RecursionLab
                onPredictCommit={handlePredictCommit}
                hasCommitted={Boolean(currentAttempt)}
                confidence={currentConfidence}
                theme={theme}
                initialConfig={plateConfigs.recursion}
                onConfigChange={updateRecursionConfig}
                onShareProblem={handleShareProblem}
                shareCopied={shareCopied}
                hotkeySignal={hotkeySignal}
              />
            )}
            {activeLab === "gradient" && (
              <GradientLab
                onPredictCommit={handlePredictCommit}
                hasCommitted={Boolean(currentAttempt)}
                confidence={currentConfidence}
                theme={theme}
                initialConfig={plateConfigs.gradient}
                onConfigChange={updateGradientConfig}
                onShareProblem={handleShareProblem}
                shareCopied={shareCopied}
                hotkeySignal={hotkeySignal}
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

      {view === "telemetry" && (
        <TelemetryView
          attempts={attempts}
          theme={theme}
          onResetSession={handleResetSession}
        />
      )}

      {shareToastMsg && (
        <div className="share-toast" role="status" aria-live="polite">
          <Check size={14} />
          <span>{shareToastMsg}</span>
        </div>
      )}

      <footer className="colophon">
        <span>AxiomLens · Deterministic Interactive STEM Monograph</span>
        <span>Space Run · R Reset · 1–4 Plates · M Mute · 100% Client-Side</span>
      </footer>
    </div>
  );
}
