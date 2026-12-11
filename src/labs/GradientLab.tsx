import React, { useEffect, useRef, useState } from "react";
import { Play, RotateCcw } from "lucide-react";

interface Props {
  onPredictCommit: (predictedCorrectly: boolean, confidence: number, misconceptionId: string | null) => void;
  hasCommitted: boolean;
}

// Smooth non-convex 1D loss surface with a flat saddle shelf around w = -0.6 and deep global basin at w = 1.65
function lossFn(w: number): number {
  return 0.14 * Math.pow(w, 4) - 0.16 * Math.pow(w, 3) - 0.72 * Math.pow(w, 2) - 0.35 * w + 2.15 + 0.25 * Math.sin(2.4 * w);
}

function gradFn(w: number): number {
  const eps = 1e-4;
  return (lossFn(w + eps) - lossFn(w - eps)) / (2 * eps);
}

type GradChoice = "overshoot_faster" | "vanilla_global" | "momentum_escapes";

export const GradientLab: React.FC<Props> = ({ onPredictCommit, hasCommitted }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [choice, setChoice] = useState<GradChoice | null>(null);
  const [confidence, setConfidence] = useState<number>(75);
  const [lr, setLr] = useState<number>(0.12);
  const [beta, setBeta] = useState<number>(0.88);
  const [simTick, setSimTick] = useState<number>(0);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const W = canvas.width;
    const H = canvas.height;
    const wMin = -2.4;
    const wMax = 2.6;
    const yMin = 0.0;
    const yMax = 4.2;

    const toX = (w: number) => ((w - wMin) / (wMax - wMin)) * (W - 56) + 28;
    const toY = (l: number) => H - 30 - ((Math.min(yMax, Math.max(yMin, l)) - yMin) / (yMax - yMin)) * (H - 56);

    // Precompute Vanilla SGD vs Momentum SGD trajectories from w0 = -1.95
    const steps = 42;
    const vanPath: number[] = [-1.95];
    const momPath: number[] = [-1.95];

    let wv = -1.95;
    let wm = -1.95;
    let vel = 0;

    for (let i = 0; i < steps; i++) {
      const gv = gradFn(wv);
      wv = Math.max(wMin, Math.min(wMax, wv - lr * gv));
      vanPath.push(wv);

      const gm = gradFn(wm);
      vel = beta * vel - lr * gm;
      wm = Math.max(wMin, Math.min(wMax, wm + vel));
      momPath.push(wm);
    }

    let frame = hasCommitted ? 1 : 0;
    let animId = 0;

    const draw = (k: number) => {
      ctx.clearRect(0, 0, W, H);

      // Grid
      ctx.strokeStyle = "rgba(20,25,35,0.05)";
      ctx.lineWidth = 1;
      for (let x = 28; x < W; x += 40) {
        ctx.beginPath();
        ctx.moveTo(x, 12);
        ctx.lineTo(x, H - 28);
        ctx.stroke();
      }

      // Draw loss landscape
      ctx.strokeStyle = "#141923";
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      for (let i = 0; i <= 200; i++) {
        const w = wMin + (i / 200) * (wMax - wMin);
        const x = toX(w);
        const y = toY(lossFn(w));
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();

      // Label regions
      ctx.font = "600 11px 'JetBrains Mono', monospace";
      ctx.fillStyle = "#64748b";
      ctx.fillText("LOCAL TRAP / SADDLE", toX(-1.35), toY(lossFn(-0.85)) - 14);
      ctx.fillStyle = "#059669";
      ctx.fillText("GLOBAL BASIN", toX(1.2), toY(lossFn(1.68)) + 20);

      // Start marker
      ctx.fillStyle = "#475569";
      ctx.beginPath();
      ctx.arc(toX(-1.95), toY(lossFn(-1.95)), 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillText("START", toX(-2.15), toY(lossFn(-1.95)) - 12);

      if (!hasCommitted) return;

      const idx = Math.min(steps, k);

      // Vanilla SGD trail (vermilion)
      ctx.strokeStyle = "rgba(225, 29, 72, 0.7)";
      ctx.lineWidth = 2;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      for (let i = 0; i <= idx; i++) {
        const x = toX(vanPath[i]);
        const y = toY(lossFn(vanPath[i]));
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
      ctx.setLineDash([]);

      // Momentum trail (cobalt)
      ctx.strokeStyle = "#1d4ed8";
      ctx.lineWidth = 3;
      ctx.beginPath();
      for (let i = 0; i <= idx; i++) {
        const x = toX(momPath[i]);
        const y = toY(lossFn(momPath[i]));
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();

      // Current balls
      const vx = toX(vanPath[idx]);
      const vy = toY(lossFn(vanPath[idx]));
      ctx.fillStyle = "#e11d48";
      ctx.beginPath();
      ctx.arc(vx, vy, 7.5, 0, Math.PI * 2);
      ctx.fill();

      const mx = toX(momPath[idx]);
      const my = toY(lossFn(momPath[idx]));
      ctx.fillStyle = "#1d4ed8";
      ctx.beginPath();
      ctx.arc(mx, my, 8.5, 0, Math.PI * 2);
      ctx.fill();

      // Live readout box
      ctx.fillStyle = "#141923";
      ctx.font = "600 11.5px 'JetBrains Mono', monospace";
      ctx.fillText(`Step ${idx}/${steps} | Vanilla Loss=${lossFn(vanPath[idx]).toFixed(2)} | Momentum Loss=${lossFn(momPath[idx]).toFixed(2)}`, 28, 22);
    };

    const loop = () => {
      draw(frame);
      if (hasCommitted && frame < steps) {
        frame += 1;
        animId = requestAnimationFrame(loop);
      }
    };

    loop();
    return () => cancelAnimationFrame(animId);
  }, [hasCommitted, lr, beta, simTick]);

  const handleCommit = () => {
    if (!choice) return;
    setSimTick((t) => t + 1);
    const correct = choice === "momentum_escapes";
    const miscId =
      choice === "overshoot_faster"
        ? "bigger-lr-faster"
        : choice === "vanilla_global"
          ? "zero-grad-optimum"
          : null;
    onPredictCommit(correct, confidence, miscId);
  };

  return (
    <div>
      <div className="canvas-frame">
        <canvas ref={canvasRef} width={540} height={290} />
      </div>

      <div className="legend-bar">
        <span className="legend-item">
          <span className="swatch" style={{ background: "#e11d48" }} /> Vanilla Gradient Descent
        </span>
        <span className="legend-item">
          <span className="swatch" style={{ background: "#1d4ed8" }} /> Momentum SGD (β = {beta})
        </span>
      </div>

      {hasCommitted && (
        <div className="slider-block" style={{ background: "#fff" }}>
          <div style={{ fontWeight: 700, fontSize: 13, marginBottom: 8, color: "var(--cobalt)" }}>
            Counterfactual Optimizer Controls (Try cranking LR &gt; 0.70 to see divergence!):
          </div>
          <div className="slider-row">
            <span>Learning Rate (η)</span>
            <span className="mono">{lr.toFixed(2)}</span>
          </div>
          <input type="range" min={0.02} max={0.95} step={0.02} value={lr} onChange={(e) => { setLr(Number(e.target.value)); setSimTick((t) => t + 1); }} />

          <div className="slider-row" style={{ marginTop: 8 }}>
            <span>Momentum (β)</span>
            <span className="mono">{beta.toFixed(2)}</span>
          </div>
          <input type="range" min={0.0} max={0.96} step={0.02} value={beta} onChange={(e) => { setBeta(Number(e.target.value)); setSimTick((t) => t + 1); }} />
        </div>
      )}

      <div style={{ marginTop: 14 }}>
        <strong style={{ fontSize: 14 }}>
          Predict what happens when we release Vanilla Gradient Descent vs Momentum SGD on this non-convex landscape from START (η = 0.12):
        </strong>
        <div className="choice-list">
          <button
            className={`choice-btn ${choice === "vanilla_global" ? "selected" : ""}`}
            onClick={() => setChoice("vanilla_global")}
          >
            <strong>A. Both reach the global basin</strong> — Whenever gradient reaches zero, gradient descent has found the global minimum.
          </button>
          <button
            className={`choice-btn ${choice === "overshoot_faster" ? "selected" : ""}`}
            onClick={() => setChoice("overshoot_faster")}
          >
            <strong>B. Just cranking learning rate higher always converges faster</strong> — Momentum isn&apos;t needed if step size is huge.
          </button>
          <button
            className={`choice-btn ${choice === "momentum_escapes" ? "selected" : ""}`}
            onClick={() => setChoice("momentum_escapes")}
          >
            <strong>C. Vanilla stalls in the local trap; Momentum carries inertia over the ridge into the global basin</strong>.
          </button>
        </div>

        <div className="slider-block">
          <div className="slider-row">
            <span>Confidence Calibration</span>
            <span className="mono">{confidence}%</span>
          </div>
          <input type="range" min={10} max={100} step={5} value={confidence} onChange={(e) => setConfidence(Number(e.target.value))} />
        </div>

        <div style={{ display: "flex", gap: 10 }}>
          <button className="btn btn-primary" disabled={!choice} onClick={handleCommit}>
            <Play size={16} /> {hasCommitted ? "Re-run Prediction" : "Release Optimizers"}
          </button>
          {hasCommitted && (
            <button className="btn btn-secondary" onClick={() => setSimTick((t) => t + 1)}>
              <RotateCcw size={15} /> Replay
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
