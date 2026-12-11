import React, { useEffect, useMemo, useRef, useState } from "react";
import { Play } from "lucide-react";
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
  confidence: number;
  theme: ThemeMode;
}

interface BayesPreset {
  id: string;
  label: string;
  conditionName: string;
  prevalencePct: number;
  sensitivityPct: number;
  falsePosPct: number;
}

const PRESETS: BayesPreset[] = [
  {
    id: "eddy1982",
    label: "Eddy 1982 Mammography",
    conditionName: "Mammography Screen",
    prevalencePct: 1.0,
    sensitivityPct: 79.2,
    falsePosPct: 9.6,
  },
  {
    id: "airportAI",
    label: "Airport Threat",
    conditionName: "Airport Threat Scanner",
    prevalencePct: 0.1,
    sensitivityPct: 99.0,
    falsePosPct: 2.0,
  },
  {
    id: "rareGene",
    label: "Rare Gene",
    conditionName: "Rare Genetic Marker",
    prevalencePct: 1.0,
    sensitivityPct: 95.0,
    falsePosPct: 5.0,
  },
];

const W = 780;
const H = 430;

export const BayesLab: React.FC<Props> = ({ onPredictCommit, hasCommitted, confidence, theme }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [presetId, setPresetId] = useState<string>("eddy1982");
  const [conditionName, setConditionName] = useState<string>(PRESETS[0].conditionName);
  const [prevalencePct, setPrevalencePct] = useState<number>(PRESETS[0].prevalencePct);
  const [sensitivityPct, setSensitivityPct] = useState<number>(PRESETS[0].sensitivityPct);
  const [falsePosPct, setFalsePosPct] = useState<number>(PRESETS[0].falsePosPct);

  const [predPosterior, setPredPosterior] = useState<number>(75);
  const [revealed, setRevealed] = useState<boolean>(hasCommitted);

  const applyPreset = (p: BayesPreset) => {
    soundEngine.playDetent(true);
    setPresetId(p.id);
    setConditionName(p.conditionName);
    setPrevalencePct(p.prevalencePct);
    setSensitivityPct(p.sensitivityPct);
    setFalsePosPct(p.falsePosPct);
  };

  const stats = useMemo(() => {
    const prev = Math.max(0.0001, Math.min(0.5, prevalencePct / 100));
    const sens = Math.max(0.01, Math.min(0.999, sensitivityPct / 100));
    const fpr = Math.max(0.0005, Math.min(0.5, falsePosPct / 100));

    const exactTpRate = prev * sens;
    const exactFpRate = (1 - prev) * fpr;
    const exactPpv = (exactTpRate / (exactTpRate + exactFpRate)) * 100;

    const cohortN = prevalencePct < 0.3 ? 10000 : 1000;
    const exactTpCohort = exactTpRate * cohortN;
    const exactFpCohort = exactFpRate * cohortN;

    const N = 1000;
    const tp = Math.min(N, Math.max(exactTpRate > 0 ? 1 : 0, Math.round(exactTpRate * N)));
    const fp = Math.min(N - tp, Math.max(exactFpRate > 0 ? 1 : 0, Math.round(exactFpRate * N)));
    const fn = Math.min(N - tp - fp, Math.round(prev * (1 - sens) * N));
    const tn = Math.max(0, N - tp - fp - fn);

    return { N, tp, fp, fn, tn, ppv: exactPpv, cohortN, exactTpCohort, exactFpCohort };
  }, [prevalencePct, sensitivityPct, falsePosPct]);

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
    const padX = 32;
    const padTop = 64;
    const padBot = 46;
    const cellW = (W - padX * 2) / cols;
    const cellH = (H - padTop - padBot) / rows;

    const particles = Array.from({ length: 1000 }, (_, i) => {
      const gx = padX + (i % cols) * cellW + cellW * 0.5;
      const gy = padTop + Math.floor(i / cols) * cellH + cellH * 0.5;
      const cls: "tp" | "fp" | "fn" | "tn" =
        i < stats.tp
          ? "tp"
          : i < stats.tp + stats.fp
            ? "fp"
            : i < stats.tp + stats.fp + stats.fn
              ? "fn"
              : "tn";
      const sx = revealed ? padX + (((i * 73 + 19) % 997) / 997) * (W - padX * 2) : gx;
      const sy = revealed ? padTop + (((i * 191 + 41) % 991) / 991) * (H - padTop - padBot) : gy;
      return { x: sx, y: sy, tx: gx, ty: gy, cls };
    });

    let frame = 0;
    let animId = 0;

    const draw = () => {
      ctx.fillStyle = pal.bg;
      ctx.fillRect(0, 0, W, H);

      // Subtle ledger grid
      ctx.strokeStyle = pal.gridMinor;
      ctx.lineWidth = 1;
      for (let x = 28; x < W; x += 28) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, H);
        ctx.stroke();
      }
      for (let y = 28; y < H; y += 28) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(W, y);
        ctx.stroke();
      }

      // Clean Top Scenario Telemetry Strip
      ctx.font = "700 11px 'IBM Plex Mono', monospace";
      ctx.fillStyle = revealed ? pal.cobalt : pal.inkSoft;
      ctx.fillText(
        revealed
          ? `${stats.tp} TRUE POSITIVES vs ${stats.fp} FALSE ALARMS OUT OF 1,000 PEOPLE`
          : `1,000-PERSON CENSUS · BASE RATE ${prevalencePct.toFixed(2)}% · SENS ${sensitivityPct.toFixed(1)}% · FPR ${falsePosPct.toFixed(1)}%`,
        padX,
        28
      );

      ctx.font = "500 13.5px 'Newsreader', Georgia, serif";
      ctx.fillStyle = pal.inkMuted;
      ctx.fillText(
        revealed
          ? `${conditionName} · ${stats.exactTpCohort.toFixed(1)} TP / ${(stats.exactTpCohort + stats.exactFpCohort).toFixed(1)} Pos per ${stats.cohortN.toLocaleString()}`
          : `${conditionName} — someone tests POSITIVE. Estimate P(Condition | +) below, then partition.`,
        padX,
        47
      );

      let moving = false;
      for (const p of particles) {
        p.x += (p.tx - p.x) * 0.18;
        p.y += (p.ty - p.y) * 0.18;
        if (Math.abs(p.tx - p.x) > 0.25 || Math.abs(p.ty - p.y) > 0.25) moving = true;

        if (!revealed) {
          ctx.fillStyle = pal.uncommittedDot;
          ctx.beginPath();
          ctx.arc(p.x, p.y, 2.7, 0, Math.PI * 2);
          ctx.fill();
          continue;
        }

        if (p.cls === "tp") {
          ctx.fillStyle = pal.emeraldSoft;
          ctx.beginPath();
          ctx.arc(p.x, p.y, 6.2, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = pal.emerald;
          ctx.beginPath();
          ctx.arc(p.x, p.y, 4.1, 0, Math.PI * 2);
          ctx.fill();
        } else if (p.cls === "fp") {
          ctx.fillStyle = pal.vermilion;
          ctx.beginPath();
          ctx.arc(p.x, p.y, 3.8, 0, Math.PI * 2);
          ctx.fill();
        } else if (p.cls === "fn") {
          ctx.fillStyle = pal.brass;
          ctx.fillRect(p.x - 2.8, p.y - 2.8, 5.6, 5.6);
        } else {
          ctx.fillStyle = pal.tnDot;
          ctx.beginPath();
          ctx.arc(p.x, p.y, 2.2, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // Crisp Positive-Test Blueprint Bracket
      if (revealed && frame > 10) {
        const posRows = Math.max(1, Math.ceil((stats.tp + stats.fp) / cols));
        ctx.save();
        ctx.strokeStyle = pal.cobalt;
        ctx.lineWidth = 1.6;
        ctx.setLineDash([6, 4]);
        ctx.strokeRect(padX - 6, padTop - 6, W - padX * 2 + 12, posRows * cellH + 12);
        ctx.setLineDash([]);

        const badgeY = Math.min(H - 46, padTop + posRows * cellH + 22);
        const label = `ALL POSITIVE TESTS (${stats.tp + stats.fp} / 1,000) ⇒ P(Condition | +) = ${stats.ppv.toFixed(1)}%`;
        ctx.font = "700 11px 'IBM Plex Mono', monospace";
        const tw = ctx.measureText(label).width;
        ctx.fillStyle = pal.hudBg;
        ctx.strokeStyle = pal.cobalt;
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.roundRect(padX - 6, badgeY - 14, tw + 16, 21, 5);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = pal.cobalt;
        ctx.fillText(label, padX + 2, badgeY);
        ctx.restore();
      }

      frame += 1;
      if (moving && frame < 44) {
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
      label: correct ? "Calibrated Posterior" : predPosterior >= 45 ? "Base-Rate Neglect" : "Prior Drift",
      summary: `Predicted ${predPosterior}% vs Exact ${stats.ppv.toFixed(1)}% (Δ ${diff.toFixed(1)} pts)`,
      divergencePct: Number(diff.toFixed(1)),
      predictedValue: `${predPosterior}%`,
      groundTruthValue: `${stats.ppv.toFixed(1)}%`,
    });
  };

  const diffPts = Math.abs(predPosterior - stats.ppv);
  const alignedNow = diffPts <= 11;

  return (
    <>
      {/* 1 Clean Horizontal Preset Bar */}
      <div className="bench-bar">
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
              setConditionName("Custom Screen");
            }}
          >
            Custom
          </button>
        </div>

        <span className="mono" style={{ fontSize: 11, color: "var(--ink-muted)" }}>
          Prev {prevalencePct.toFixed(2)}% · Sens {sensitivityPct.toFixed(1)}% · FPR {falsePosPct.toFixed(1)}%
        </span>
      </div>

      {/* Custom Inputs Appear Cleanly ONLY When Custom is Selected */}
      {presetId === "custom" && (
        <div
          className="bench-subdock"
          style={{
            borderTop: "none",
            borderBottom: "1px solid var(--border)",
            display: "grid",
            gridTemplateColumns: "1.2fr 1fr 1fr 1fr",
            gap: 12,
            alignItems: "center",
          }}
        >
          <input
            className="formula-input"
            style={{ fontFamily: "var(--font-sans)" }}
            value={conditionName}
            onChange={(e) => setConditionName(e.target.value)}
            placeholder="Scenario name..."
            aria-label="Custom condition name"
          />
          <label className="micro-slider" style={{ width: "100%" }}>
            <span>Base</span>
            <input
              type="range"
              min={0.05}
              max={35}
              step={prevalencePct < 1 ? 0.05 : 0.5}
              value={prevalencePct}
              style={{ flex: 1 }}
              onChange={(e) => {
                soundEngine.playDetent();
                setPrevalencePct(Number(e.target.value));
              }}
            />
            <strong>{prevalencePct.toFixed(2)}%</strong>
          </label>
          <label className="micro-slider" style={{ width: "100%" }}>
            <span>Sens</span>
            <input
              type="range"
              min={50}
              max={99.9}
              step={0.5}
              value={sensitivityPct}
              style={{ flex: 1 }}
              onChange={(e) => {
                soundEngine.playDetent();
                setSensitivityPct(Number(e.target.value));
              }}
            />
            <strong>{sensitivityPct.toFixed(1)}%</strong>
          </label>
          <label className="micro-slider" style={{ width: "100%" }}>
            <span>FPR</span>
            <input
              type="range"
              min={0.1}
              max={25}
              step={0.2}
              value={falsePosPct}
              style={{ flex: 1 }}
              onChange={(e) => {
                soundEngine.playDetent();
                setFalsePosPct(Number(e.target.value));
              }}
            />
            <strong>{falsePosPct.toFixed(1)}%</strong>
          </label>
        </div>
      )}

      {/* Commanding 1,000-Particle Spring-Physics Canvas */}
      <div className="canvas-stage">
        {revealed && (
          <div className={`rms-badge ${alignedNow ? "aligned" : ""}`}>
            <div className="rms-badge-label">Posterior Divergence</div>
            <div className="rms-badge-value">
              Est {predPosterior}% vs {stats.ppv.toFixed(1)}%
            </div>
            <div className="rms-badge-meta">Δ {diffPts.toFixed(1)} percentage pts</div>
          </div>
        )}

        <div className="hud-float bottom-left pointer-none" style={{ gap: 12 }}>
          <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
            <span className="swatch" style={{ background: "var(--emerald)" }} /> TP {stats.tp}
          </span>
          <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
            <span className="swatch" style={{ background: "var(--vermilion)" }} /> FP {stats.fp}
          </span>
          <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
            <span className="swatch" style={{ background: "var(--brass)" }} /> FN {stats.fn}
          </span>
          <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
            <span className="swatch" style={{ background: "var(--ink-muted)", opacity: 0.4 }} /> TN {stats.tn}
          </span>
        </div>

        <canvas ref={canvasRef} style={{ aspectRatio: `${W} / ${H}`, minHeight: 425 }} />
      </div>

      {/* Slim Precision Prediction Dock */}
      <div className="bench-dock">
        <div style={{ flex: 1, minWidth: 260, display: "flex", alignItems: "center", gap: 14 }}>
          <span style={{ fontSize: 12.5, fontWeight: 600, color: "var(--ink)", whiteSpace: "nowrap" }}>
            Your P(Condition | +):
          </span>
          <input
            type="range"
            min={1}
            max={99}
            value={predPosterior}
            aria-label="Predicted posterior probability"
            onChange={(e) => {
              soundEngine.playDetent();
              setPredPosterior(Number(e.target.value));
            }}
          />
          <strong className="mono" style={{ fontSize: 17, color: "var(--cobalt)", minWidth: 44, textAlign: "right" }}>
            {predPosterior}%
          </strong>
        </div>

        <button className="btn btn-primary" onClick={handleCommit}>
          <Play size={14} /> {revealed ? "Re-Partition Cohort" : "Partition 1,000 Cohort"}
        </button>
      </div>
    </>
  );
};
