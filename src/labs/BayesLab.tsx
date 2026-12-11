import React, { useEffect, useMemo, useRef, useState } from "react";
import { Play, Sliders } from "lucide-react";
import { EmpiricalMetrics } from "../data/curriculum";
import { soundEngine } from "../utils/soundEngine";
import { CANVAS_PALETTES, ThemeMode } from "../utils/theme";

interface Props {
  onPredictCommit: (
    predictedCorrectly: boolean,
    confidence: number,
    misconceptionId: string | null,
    empirical?: EmpiricalMetrics
  ) => void;
  hasCommitted: boolean;
  theme: ThemeMode;
}

interface BayesPreset {
  id: string;
  label: string;
  conditionName: string;
  prevalencePct: number;
  sensitivityPct: number;
  falsePosPct: number;
  citation: string;
  note: string;
}

const PRESETS: BayesPreset[] = [
  {
    id: "eddy1982",
    label: "Eddy (1982) Mammography",
    conditionName: "Breast Cancer (Mammography Screen)",
    prevalencePct: 1.0,
    sensitivityPct: 79.2,
    falsePosPct: 9.6,
    citation: "Eddy, D. M. (1982), Harvard Medical School Study in Judgment Under Uncertainty",
    note: "In Eddy's classic study, 95 out of 100 physicians estimated P(Cancer | Positive) near 70–80%, when the true Bayesian posterior is only 7.7%.",
  },
  {
    id: "rapidScreen",
    label: "Rare Biomarker (1% / 95% / 5%)",
    conditionName: "Rare Biomarker Condition",
    prevalencePct: 1.0,
    sensitivityPct: 95.0,
    falsePosPct: 5.0,
    citation: "Gigerenzer & Hoffrage (1995), Psychological Review 102(4):684–704",
    note: "Natural-frequency representations out of 1,000 people make the 10-to-50 false-alarm ratio immediately visible.",
  },
  {
    id: "airportAI",
    label: "Airport Threat Scanner (0.1%)",
    conditionName: "Airport Security Threat",
    prevalencePct: 0.1,
    sensitivityPct: 99.0,
    falsePosPct: 2.0,
    citation: "Base-Rate Fallacy under Ultra-Rare Priors (1 in 1,000)",
    note: "Even a 99% sensitive scanner with a 2% false-alarm rate generates ~20 false alarms for every 1 genuine threat.",
  },
];

const W = 600;
const H = 320;

export const BayesLab: React.FC<Props> = ({ onPredictCommit, hasCommitted, theme }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [presetId, setPresetId] = useState<string>("eddy1982");
  const [conditionName, setConditionName] = useState<string>(PRESETS[0].conditionName);
  const [prevalencePct, setPrevalencePct] = useState<number>(PRESETS[0].prevalencePct);
  const [sensitivityPct, setSensitivityPct] = useState<number>(PRESETS[0].sensitivityPct);
  const [falsePosPct, setFalsePosPct] = useState<number>(PRESETS[0].falsePosPct);

  const [predPosterior, setPredPosterior] = useState<number>(75);
  const [confidence, setConfidence] = useState<number>(80);
  const [revealed, setRevealed] = useState<boolean>(hasCommitted);

  const activePreset = PRESETS.find((p) => p.id === presetId);

  const applyPreset = (p: BayesPreset) => {
    soundEngine.playDetent(true);
    setPresetId(p.id);
    setConditionName(p.conditionName);
    setPrevalencePct(p.prevalencePct);
    setSensitivityPct(p.sensitivityPct);
    setFalsePosPct(p.falsePosPct);
  };

  // Exact continuous Bayesian posterior + 1,000-particle natural-frequency allocation
  const stats = useMemo(() => {
    const prev = Math.max(0.0001, Math.min(0.5, prevalencePct / 100));
    const sens = Math.max(0.01, Math.min(0.999, sensitivityPct / 100));
    const fpr = Math.max(0.0005, Math.min(0.5, falsePosPct / 100));

    const exactTpRate = prev * sens;
    const exactFpRate = (1 - prev) * fpr;
    const exactPpv = (exactTpRate / (exactTpRate + exactFpRate)) * 100;

    // Display scale: use 10,000 cohort labels if prevalence < 0.3% so exact numbers never round to 0
    const cohortN = prevalencePct < 0.3 ? 10000 : 1000;
    const exactTpCohort = exactTpRate * cohortN;
    const exactFpCohort = exactFpRate * cohortN;
    const exactFnCohort = prev * (1 - sens) * cohortN;

    // Allocate 1,000 visible spring particles cleanly
    const N = 1000;
    const tp = Math.min(N, Math.max(exactTpRate > 0 ? 1 : 0, Math.round(exactTpRate * N)));
    const fp = Math.min(N - tp, Math.max(exactFpRate > 0 ? 1 : 0, Math.round(exactFpRate * N)));
    const fn = Math.min(N - tp - fp, Math.round(prev * (1 - sens) * N));
    const tn = Math.max(0, N - tp - fp - fn);

    return {
      N,
      tp,
      fp,
      fn,
      tn,
      ppv: exactPpv,
      cohortN,
      exactTpCohort,
      exactFpCohort,
      exactFnCohort,
    };
  }, [prevalencePct, sensitivityPct, falsePosPct]);

  // 2x Retina 1,000-particle spring-physics Bayesian Canvas
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const pal = CANVAS_PALETTES[theme];
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = W * dpr;
    canvas.height = H * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const cols = 40;
    const rows = 25;
    const padX = 24;
    const padY = 50;
    const cellW = (W - padX * 2) / cols;
    const cellH = (H - padY - 22) / rows;

    const particles = Array.from({ length: 1000 }, (_, i) => {
      const gx = padX + (i % cols) * cellW + cellW * 0.5;
      const gy = padY + Math.floor(i / cols) * cellH + cellH * 0.5;
      const cls: "tp" | "fp" | "fn" | "tn" =
        i < stats.tp
          ? "tp"
          : i < stats.tp + stats.fp
            ? "fp"
            : i < stats.tp + stats.fp + stats.fn
              ? "fn"
              : "tn";
      // Deterministic pseudo-scrambled origin for satisfying spring sorting into clusters!
      const sx = revealed ? padX + (((i * 73 + 19) % 997) / 997) * (W - padX * 2) : gx;
      const sy = revealed ? padY + (((i * 191 + 41) % 991) / 991) * (H - padY - 22) : gy;
      return { x: sx, y: sy, tx: gx, ty: gy, cls };
    });

    let frame = 0;
    let animId = 0;

    const draw = () => {
      ctx.fillStyle = pal.bg;
      ctx.fillRect(0, 0, W, H);

      // Subtle ledger grid background
      ctx.strokeStyle = pal.gridMinor;
      ctx.lineWidth = 1;
      for (let x = 25; x < W; x += 25) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, H);
        ctx.stroke();
      }
      for (let y = 25; y < H; y += 25) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(W, y);
        ctx.stroke();
      }

      // Header annotation bar
      ctx.font = "700 10.5px 'IBM Plex Mono', monospace";
      ctx.fillStyle = revealed ? pal.cobalt : pal.inkSoft;
      ctx.fillText(
        revealed
          ? `POSITIVE COHORT: ${stats.tp} TRUE POS (EMERALD) vs ${stats.fp} FALSE ALARMS (VERMILION) / 1,000`
          : `1,000-PERSON NATURAL-FREQUENCY BENCH · COMMIT ESTIMATE TO PARTITION`,
        22,
        24
      );
      ctx.font = "500 10px 'IBM Plex Mono', monospace";
      ctx.fillStyle = pal.inkMuted;
      ctx.fillText(
        `${conditionName.slice(0, 38)} · Prev ${prevalencePct.toFixed(2)}% · Sens ${sensitivityPct.toFixed(1)}% · FPR ${falsePosPct.toFixed(1)}%`,
        22,
        39
      );

      let moving = false;
      for (const p of particles) {
        p.x += (p.tx - p.x) * 0.17;
        p.y += (p.ty - p.y) * 0.17;
        if (Math.abs(p.tx - p.x) > 0.25 || Math.abs(p.ty - p.y) > 0.25) moving = true;

        if (!revealed) {
          ctx.fillStyle = pal.uncommittedDot;
          ctx.beginPath();
          ctx.arc(p.x, p.y, 2.5, 0, Math.PI * 2);
          ctx.fill();
          continue;
        }

        if (p.cls === "tp") {
          ctx.fillStyle = pal.emerald;
          ctx.beginPath();
          ctx.arc(p.x, p.y, 3.8, 0, Math.PI * 2);
          ctx.fill();
        } else if (p.cls === "fp") {
          ctx.fillStyle = pal.vermilion;
          ctx.beginPath();
          ctx.arc(p.x, p.y, 3.5, 0, Math.PI * 2);
          ctx.fill();
        } else if (p.cls === "fn") {
          ctx.fillStyle = pal.brass;
          ctx.fillRect(p.x - 2.6, p.y - 2.6, 5.2, 5.2);
        } else {
          ctx.fillStyle = pal.tnDot;
          ctx.beginPath();
          ctx.arc(p.x, p.y, 2.0, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // Crisp blueprint bracket around ALL Positive Tests (TP + FP)
      if (revealed && frame > 12) {
        const posRows = Math.max(1, Math.ceil((stats.tp + stats.fp) / cols));
        ctx.save();
        ctx.strokeStyle = pal.cobalt;
        ctx.lineWidth = 1.6;
        ctx.setLineDash([5, 4]);
        ctx.strokeRect(padX - 5, padY - 5, W - padX * 2 + 10, posRows * cellH + 10);
        ctx.setLineDash([]);

        // Label right below positive bracket
        const badgeY = Math.min(H - 12, padY + posRows * cellH + 17);
        ctx.fillStyle = pal.cobalt;
        ctx.font = "700 10px 'IBM Plex Mono', monospace";
        ctx.fillText(
          `▲ ALL POSITIVE TESTS (${stats.tp + stats.fp} / 1,000) ⇒ P(Condition | +) = ${stats.ppv.toFixed(1)}%`,
          padX,
          badgeY
        );
        ctx.restore();
      }

      frame += 1;
      if (moving && frame < 46) {
        animId = requestAnimationFrame(draw);
      }
    };

    draw();
    return () => cancelAnimationFrame(animId);
  }, [stats, revealed, conditionName, prevalencePct, sensitivityPct, falsePosPct, theme]);

  const handleCommit = () => {
    setRevealed(true);
    const diff = Math.abs(predPosterior - stats.ppv);
    const correct = diff <= 11;
    const miscId = !correct ? (predPosterior >= 45 ? "base-rate-neglect" : "prosecutor-fallacy") : null;

    if (correct) soundEngine.playChime();
    else soundEngine.playConflict();

    onPredictCommit(correct, confidence, miscId, {
      label: correct ? "Calibrated Bayesian Posterior" : predPosterior >= 45 ? "Base-Rate Neglect" : "Prior Calibration Drift",
      summary: `Predicted ${predPosterior}% vs. Exact ${stats.ppv.toFixed(1)}% (Δ ${diff.toFixed(1)} pts) on "${conditionName}"`,
      divergencePct: Number(diff.toFixed(1)),
      predictedValue: `${predPosterior}%`,
      groundTruthValue: `${stats.ppv.toFixed(1)}%`,
    });
  };

  return (
    <div>
      {/* Historical Presets Bar */}
      <div className="preset-strip">
        {PRESETS.map((p) => (
          <button
            key={p.id}
            className={`preset-btn ${presetId === p.id ? "active" : ""}`}
            onClick={() => applyPreset(p)}
          >
            {p.label}
          </button>
        ))}
        <button
          className={`preset-btn ${presetId === "custom" ? "active" : ""}`}
          onClick={() => {
            soundEngine.playDetent(true);
            setPresetId("custom");
            setConditionName("Custom Medical / Security Screen");
          }}
        >
          + Custom Scenario
        </button>
      </div>

      {/* 1,000-Particle Spring-Physics Canvas */}
      <div className="canvas-frame">
        <canvas ref={canvasRef} style={{ aspectRatio: `${W} / ${H}` }} />
      </div>

      <div className="legend-bar">
        <span className="legend-item">
          <span className="swatch" style={{ background: "var(--emerald)" }} /> True Positive ({stats.tp})
        </span>
        <span className="legend-item">
          <span className="swatch" style={{ background: "var(--vermilion)" }} /> False Positive ({stats.fp})
        </span>
        <span className="legend-item">
          <span className="swatch" style={{ background: "var(--brass)" }} /> False Negative ({stats.fn})
        </span>
        <span className="legend-item">
          <span className="swatch" style={{ background: "var(--ink-muted)", opacity: 0.4 }} /> True Negative ({stats.tn})
        </span>
      </div>

      {/* Revealed Empirical Comparison */}
      {revealed && (
        <div style={{ marginTop: 10 }}>
          <div className="kpi-grid" style={{ gridTemplateColumns: "1fr 1fr" }}>
            <div className="kpi-box" style={{ borderColor: "var(--vermilion-border)" }}>
              <div className="kpi-label">Your Intuitive Estimate</div>
              <div className="kpi-value" style={{ color: "var(--vermilion)" }}>
                {predPosterior}%
              </div>
              <div className="kpi-hint mono">
                Δ Error: {Math.abs(predPosterior - stats.ppv).toFixed(1)} percentage pts
              </div>
            </div>
            <div className="kpi-box" style={{ borderColor: "var(--cobalt-border)" }}>
              <div className="kpi-label">Exact Bayesian Posterior P(Cond | +)</div>
              <div className="kpi-value" style={{ color: "var(--cobalt)" }}>
                {stats.ppv.toFixed(1)}%
              </div>
              <div className="kpi-hint mono">
                Per {stats.cohortN.toLocaleString()}: {stats.exactTpCohort.toFixed(1)} TP / (
                {stats.exactTpCohort.toFixed(1)} + {stats.exactFpCohort.toFixed(1)})
              </div>
            </div>
          </div>

          {activePreset && (
            <div className="per-benchmark">
              <strong>Published Research Benchmark ({activePreset.citation}):</strong> {activePreset.note}
            </div>
          )}
        </div>
      )}

      {/* Active Scenario Prompt */}
      <div
        style={{
          marginTop: 12,
          padding: "10px 13px",
          borderRadius: 8,
          background: "var(--bg-subtle)",
          border: "1px solid var(--border)",
          fontSize: 13,
          color: "var(--ink)",
        }}
      >
        <strong>Scenario ({conditionName}):</strong> Base rate is{" "}
        <span className="mono" style={{ color: "var(--cobalt)", fontWeight: 700 }}>
          {prevalencePct.toFixed(2)}%
        </span>
        . The test correctly flags{" "}
        <span className="mono" style={{ color: "var(--emerald)", fontWeight: 700 }}>
          {sensitivityPct.toFixed(1)}%
        </span>{" "}
        of true cases (sensitivity), while falsely flagging{" "}
        <span className="mono" style={{ color: "var(--vermilion)", fontWeight: 700 }}>
          {falsePosPct.toFixed(1)}%
        </span>{" "}
        of negative cases. Someone tests <strong>POSITIVE</strong>. What is{" "}
        <span className="mono">P(Condition | +)</span>?
      </div>

      {/* Prediction + Confidence Calibration */}
      <div className="slider-block">
        <div className="slider-row">
          <span>Your Estimate: P({conditionName.split(" ")[0]} | Positive)</span>
          <span className="mono" style={{ color: "var(--cobalt)", fontSize: 15 }}>
            {predPosterior}%
          </span>
        </div>
        <input
          type="range"
          min={1}
          max={99}
          value={predPosterior}
          onChange={(e) => {
            soundEngine.playDetent();
            setPredPosterior(Number(e.target.value));
          }}
        />
      </div>

      <div className="slider-block">
        <div className="slider-row">
          <span>Confidence Calibration (Brier Telemetry)</span>
          <span className="mono">{confidence}%</span>
        </div>
        <input
          type="range"
          min={10}
          max={100}
          step={5}
          value={confidence}
          onChange={(e) => {
            soundEngine.playDetent();
            setConfidence(Number(e.target.value));
          }}
        />
      </div>

      <button className="btn btn-primary" onClick={handleCommit}>
        <Play size={15} /> {revealed ? "Re-test Bayesian Estimate" : "Partition 1,000-Person Cohort"}
      </button>

      {/* Build Your Own Counterexample — Live Custom Medical/Security Sandbox */}
      <div className="sandbox-box">
        <div className="sandbox-title">
          <span>
            <Sliders size={12} style={{ verticalAlign: "-1px", marginRight: 5 }} />
            Build Your Own Counterexample — Live Custom Bayesian Sandbox
          </span>
          <span className="mono">0.01% – 50% Base Rate</span>
        </div>

        <input
          className="input-field"
          value={conditionName}
          onChange={(e) => {
            setPresetId("custom");
            setConditionName(e.target.value);
          }}
          placeholder="Type any custom medical or security scenario (e.g., AI Plagiarism Detector)"
          aria-label="Custom condition name"
        />

        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 12, marginTop: 4 }}>
          <div>
            <div className="slider-row">
              <span>Base Rate</span>
              <input
                type="number"
                min={0.01}
                max={50}
                step={0.01}
                value={prevalencePct}
                onChange={(e) => {
                  const v = Math.max(0.01, Math.min(50, Number(e.target.value) || 0.01));
                  setPresetId("custom");
                  setPrevalencePct(v);
                }}
                style={{
                  width: 64,
                  fontFamily: "var(--font-mono)",
                  fontSize: 11.5,
                  padding: "2px 5px",
                  border: "1px solid var(--border-strong)",
                  borderRadius: 4,
                  background: "var(--bg-card)",
                  color: "var(--ink)",
                }}
              />
            </div>
            <input
              type="range"
              min={0.01}
              max={50}
              step={prevalencePct < 1 ? 0.05 : 0.5}
              value={prevalencePct}
              onChange={(e) => {
                soundEngine.playDetent();
                setPresetId("custom");
                setPrevalencePct(Number(e.target.value));
              }}
            />
          </div>

          <div>
            <div className="slider-row">
              <span>Sensitivity</span>
              <span className="mono">{sensitivityPct.toFixed(1)}%</span>
            </div>
            <input
              type="range"
              min={50}
              max={99.9}
              step={0.5}
              value={sensitivityPct}
              onChange={(e) => {
                soundEngine.playDetent();
                setPresetId("custom");
                setSensitivityPct(Number(e.target.value));
              }}
            />
          </div>

          <div>
            <div className="slider-row">
              <span>False-Pos Rate</span>
              <span className="mono">{falsePosPct.toFixed(1)}%</span>
            </div>
            <input
              type="range"
              min={0.1}
              max={30}
              step={0.2}
              value={falsePosPct}
              onChange={(e) => {
                soundEngine.playDetent();
                setPresetId("custom");
                setFalsePosPct(Number(e.target.value));
              }}
            />
          </div>
        </div>
      </div>
    </div>
  );
};
