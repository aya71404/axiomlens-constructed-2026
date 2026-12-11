import React, { useEffect, useMemo, useRef, useState } from "react";
import { Play } from "lucide-react";

interface Props {
  onPredictCommit: (predictedCorrectly: boolean, confidence: number, misconceptionId: string | null) => void;
  hasCommitted: boolean;
}

export const BayesLab: React.FC<Props> = ({ onPredictCommit, hasCommitted }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [predPosterior, setPredPosterior] = useState<number>(85);
  const [confidence, setConfidence] = useState<number>(80);

  const [prevalencePct, setPrevalencePct] = useState<number>(1.0);
  const [sensitivityPct, setSensitivityPct] = useState<number>(95.0);
  const [falsePosPct, setFalsePosPct] = useState<number>(5.0);

  const stats = useMemo(() => {
    const N = 1000;
    const sick = Math.max(1, Math.round((prevalencePct / 100) * N));
    const healthy = N - sick;
    const tp = Math.round((sensitivityPct / 100) * sick);
    const fn = sick - tp;
    const fp = Math.round((falsePosPct / 100) * healthy);
    const tn = healthy - fp;
    const ppv = tp + fp > 0 ? (tp / (tp + fp)) * 100 : 0;
    return { N, sick, healthy, tp, fn, fp, tn, ppv };
  }, [prevalencePct, sensitivityPct, falsePosPct]);

  // Animated 1,000-particle spring-physics Bayesian Canvas!
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const W = 580;
    const H = 310;
    canvas.width = W * dpr;
    canvas.height = H * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const cols = 40;
    const rows = 25;
    const padX = 28;
    const padY = 48;
    const cellW = (W - padX * 2) / cols;
    const cellH = (H - padY - 26) / rows;

    // Initialize 1,000 people with spring animation targets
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
      // Start scrambled on reveal, then spring smoothly into exact Bayesian clusters!
      const sx = hasCommitted ? padX + ((i * 73) % 997) / 997 * (W - padX * 2) : gx;
      const sy = hasCommitted ? padY + ((i * 191) % 991) / 991 * (H - padY - 26) : gy;
      return { x: sx, y: sy, tx: gx, ty: gy, cls };
    });

    let frame = 0;
    let animId = 0;

    const colorOf = (cls: "tp" | "fp" | "fn" | "tn") => {
      if (!hasCommitted) return "rgba(148, 163, 184, 0.28)";
      if (cls === "tp") return "#34d399";
      if (cls === "fp") return "#fb7185";
      if (cls === "fn") return "#fbbf24";
      return "rgba(100, 116, 139, 0.22)";
    };

    const draw = () => {
      ctx.fillStyle = "#050912";
      ctx.fillRect(0, 0, W, H);

      // Header bar
      ctx.font = "700 11px 'JetBrains Mono', monospace";
      ctx.fillStyle = hasCommitted ? "#38bdf8" : "#94a3b8";
      ctx.fillText(
        hasCommitted
          ? `POSITIVE TEST COHORT: ${stats.tp} TRUE POS (EMERALD) vs ${stats.fp} FALSE ALARMS (CORAL)`
          : "1,000-PERSON POPULATION CLOUD · COMMIT YOUR ESTIMATE TO PARTITION",
        24,
        28
      );

      let moving = false;
      for (const p of particles) {
        p.x += (p.tx - p.x) * 0.16;
        p.y += (p.ty - p.y) * 0.16;
        if (Math.abs(p.tx - p.x) > 0.3 || Math.abs(p.ty - p.y) > 0.3) moving = true;

        const isHighlight = hasCommitted && (p.cls === "tp" || p.cls === "fp");
        ctx.fillStyle = colorOf(p.cls);
        if (isHighlight) {
          ctx.save();
          ctx.shadowColor = p.cls === "tp" ? "#34d399" : "#fb7185";
          ctx.shadowBlur = 7;
          ctx.beginPath();
          ctx.arc(p.x, p.y, 3.6, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        } else {
          ctx.fillRect(p.x - 2.3, p.y - 2.3, 4.6, 4.6);
        }
      }

      // Draw visual bracket around ALL Positive Tests (TP + FP)
      if (hasCommitted && frame > 14) {
        const posRows = Math.ceil((stats.tp + stats.fp) / cols);
        ctx.strokeStyle = "rgba(56, 189, 248, 0.55)";
        ctx.lineWidth = 1.5;
        ctx.setLineDash([4, 4]);
        ctx.strokeRect(padX - 4, padY - 4, W - padX * 2 + 8, posRows * cellH + 8);
        ctx.setLineDash([]);
      }

      frame += 1;
      if (moving && frame < 48) {
        animId = requestAnimationFrame(draw);
      }
    };

    draw();
    return () => cancelAnimationFrame(animId);
  }, [stats, hasCommitted]);

  const handleCommit = () => {
    const diff = Math.abs(predPosterior - stats.ppv);
    const correct = diff <= 12;
    const miscId = !correct ? (predPosterior >= 50 ? "base-rate-neglect" : "prosecutor-fallacy") : null;
    onPredictCommit(correct, confidence, miscId);
  };

  return (
    <div>
      <div className="canvas-frame">
        <canvas ref={canvasRef} style={{ aspectRatio: "580 / 310" }} />
      </div>

      {hasCommitted && (
        <div
          style={{
            marginTop: 12,
            display: "grid",
            gridTemplateColumns: "1fr 1fr",
            gap: 10,
          }}
        >
          <div className="kpi-box" style={{ borderColor: "rgba(251, 113, 133, 0.45)" }}>
            <div className="kpi-label">Your Intuitive Estimate</div>
            <div className="kpi-value" style={{ color: "var(--coral)" }}>
              {predPosterior}%
            </div>
            <div className="kpi-hint">Δ Error: {Math.abs(predPosterior - stats.ppv).toFixed(1)} pts</div>
          </div>
          <div className="kpi-box" style={{ borderColor: "rgba(56, 189, 248, 0.45)" }}>
            <div className="kpi-label">Exact Bayesian Posterior P(Sick | +)</div>
            <div className="kpi-value" style={{ color: "var(--cyan)" }}>
              {stats.ppv.toFixed(1)}%
            </div>
            <div className="kpi-hint mono">
              {stats.tp} / ({stats.tp} + {stats.fp}) positive tests are truly sick
            </div>
          </div>
        </div>
      )}

      <div style={{ marginTop: 14, fontSize: 13.5, color: "var(--ink)" }}>
        <strong>Scenario:</strong> A rare condition affects <span className="mono" style={{ color: "var(--cyan)" }}>1%</span> of people. A rapid screen detects <span className="mono" style={{ color: "var(--emerald)" }}>95%</span> of sick people, but falsely flags <span className="mono" style={{ color: "var(--coral)" }}>5%</span> of healthy people. You test <strong>POSITIVE</strong>. What is your true chance of having it?
      </div>

      <div className="slider-block">
        <div className="slider-row">
          <span>Your Estimate: P(Disease | Positive Test)</span>
          <span className="mono" style={{ color: "var(--cyan)", fontSize: 16 }}>{predPosterior}%</span>
        </div>
        <input type="range" min={1} max={99} value={predPosterior} onChange={(e) => setPredPosterior(Number(e.target.value))} />
      </div>

      <div className="slider-block">
        <div className="slider-row">
          <span>Confidence Calibration</span>
          <span className="mono">{confidence}%</span>
        </div>
        <input type="range" min={10} max={100} step={5} value={confidence} onChange={(e) => setConfidence(Number(e.target.value))} />
      </div>

      <button className="btn btn-primary" onClick={handleCommit}>
        <Play size={16} /> {hasCommitted ? "Re-check Estimate" : "Partition 1,000-Person Population"}
      </button>

      {hasCommitted && (
        <div className="slider-block" style={{ marginTop: 14, borderColor: "rgba(56, 189, 248, 0.35)" }}>
          <div style={{ fontWeight: 700, fontSize: 12.5, fontFamily: "var(--font-mono)", marginBottom: 8, color: "var(--cyan)" }}>
            COUNTERFACTUAL WORLD SANDBOX — DRAG LIVE PRIORS:
          </div>
          <div className="slider-row">
            <span>Base Prevalence</span>
            <span className="mono">{prevalencePct.toFixed(1)}%</span>
          </div>
          <input type="range" min={0.2} max={25} step={0.2} value={prevalencePct} onChange={(e) => setPrevalencePct(Number(e.target.value))} />

          <div className="slider-row" style={{ marginTop: 8 }}>
            <span>False-Positive Rate</span>
            <span className="mono">{falsePosPct.toFixed(1)}%</span>
          </div>
          <input type="range" min={0.5} max={15} step={0.5} value={falsePosPct} onChange={(e) => setFalsePosPct(Number(e.target.value))} />

          <div className="slider-row" style={{ marginTop: 8 }}>
            <span>Test Sensitivity</span>
            <span className="mono">{sensitivityPct.toFixed(1)}%</span>
          </div>
          <input type="range" min={70} max={99.5} step={0.5} value={sensitivityPct} onChange={(e) => setSensitivityPct(Number(e.target.value))} />
        </div>
      )}
    </div>
  );
};
