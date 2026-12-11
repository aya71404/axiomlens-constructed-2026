import React, { useEffect, useRef, useState } from "react";
import { Play, RotateCcw } from "lucide-react";

interface Props {
  onPredictCommit: (predictedCorrectly: boolean, confidence: number, misconceptionId: string | null) => void;
  hasCommitted: boolean;
}

// Smooth 2D non-convex loss terrain with a flat saddle shelf on left + deep global basin on right!
function loss2D(x: number, y: number): number {
  const basinGlobal = -2.2 * Math.exp(-((x - 1.35) ** 2 + (y - 0.25) ** 2) / 0.85);
  const trapLocal = -0.85 * Math.exp(-((x + 1.05) ** 2 + (y + 0.35) ** 2) / 0.55);
  const ridge = 0.55 * Math.exp(-((x - 0.15) ** 2) / 0.18 - ((y + 0.1) ** 2) / 1.8);
  const bowl = 0.22 * (x * x + y * y) + 2.6;
  return bowl + basinGlobal + trapLocal + ridge;
}

function grad2D(x: number, y: number): [number, number] {
  const e = 1e-4;
  return [(loss2D(x + e, y) - loss2D(x - e, y)) / (2 * e), (loss2D(x, y + e) - loss2D(x, y - e)) / (2 * e)];
}

type GradChoice = "overshoot_faster" | "vanilla_global" | "momentum_escapes";

export const GradientLab: React.FC<Props> = ({ onPredictCommit, hasCommitted }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [choice, setChoice] = useState<GradChoice | null>(null);
  const [confidence, setConfidence] = useState<number>(75);
  const [lr, setLr] = useState<number>(0.18);
  const [beta, setBeta] = useState<number>(0.88);
  const [startPt, setStartPt] = useState<[number, number]>([-1.75, -0.45]);
  const [simTick, setSimTick] = useState<number>(0);

  const handleCanvasClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!hasCommitted) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const nx = ((e.clientX - rect.left) / rect.width) * 4.8 - 2.4;
    const ny = ((e.clientY - rect.top) / rect.height) * 3.0 - 1.5;
    setStartPt([nx, ny]);
    setSimTick((t) => t + 1);
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const W = 580;
    const H = 320;
    canvas.width = W * dpr;
    canvas.height = H * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const toPx = (x: number, y: number): [number, number] => [((x + 2.4) / 4.8) * W, ((y + 1.5) / 3.0) * H];

    // Pre-render rich 2D topographic contour heatmap into offscreen image once per param
    const bgCanvas = document.createElement("canvas");
    bgCanvas.width = W;
    bgCanvas.height = H;
    const bctx = bgCanvas.getContext("2d")!;
    const img = bctx.createImageData(W, H);
    for (let py = 0; py < H; py++) {
      const wy = (py / H) * 3.0 - 1.5;
      for (let px = 0; px < W; px++) {
        const wx = (px / W) * 4.8 - 2.4;
        const v = loss2D(wx, wy);
        // Normalized 0..1 height
        const t = Math.max(0, Math.min(1, (v - 0.7) / 3.4));
        // Iso-contour rings!
        const contour = Math.abs((v * 5.2) % 1.0 - 0.5) < 0.04 ? 1 : 0;
        const idx = (py * W + px) * 4;
        // Deep oceanic indigo -> teal -> luminous amber peaks
        const r = Math.round(8 + t * 54 + contour * 26);
        const g = Math.round(16 + (1 - Math.abs(t - 0.45)) * 42 + contour * 34);
        const b = Math.round(36 + (1 - t) * 58 + contour * 42);
        img.data[idx] = Math.min(255, r);
        img.data[idx + 1] = Math.min(255, g);
        img.data[idx + 2] = Math.min(255, b);
        img.data[idx + 3] = 255;
      }
    }
    bctx.putImageData(img, 0, 0);

    // Precompute Vanilla SGD vs Momentum SGD trajectories
    const steps = 60;
    const van: [number, number][] = [[startPt[0], startPt[1]]];
    const mom: [number, number][] = [[startPt[0], startPt[1]]];
    let vx = startPt[0], vy = startPt[1];
    let mx = startPt[0], my = startPt[1];
    let mvx = 0, mvy = 0;

    for (let i = 0; i < steps; i++) {
      const [gvx, gvy] = grad2D(vx, vy);
      vx = Math.max(-2.35, Math.min(2.35, vx - lr * gvx));
      vy = Math.max(-1.45, Math.min(1.45, vy - lr * gvy));
      van.push([vx, vy]);

      const [gmx, gmy] = grad2D(mx, my);
      mvx = beta * mvx - lr * gmx;
      mvy = beta * mvy - lr * gmy;
      mx = Math.max(-2.35, Math.min(2.35, mx + mvx));
      my = Math.max(-1.45, Math.min(1.45, my + mvy));
      mom.push([mx, my]);
    }

    let k = hasCommitted ? 1 : 0;
    let animId = 0;

    const draw = () => {
      ctx.drawImage(bgCanvas, 0, 0, W, H);

      // Annotate landscape topology
      const [lx, ly] = toPx(-1.05, -0.35);
      const [gx, gy] = toPx(1.35, 0.25);
      const [sx, sy] = toPx(startPt[0], startPt[1]);

      ctx.font = "700 10.5px 'JetBrains Mono', monospace";
      ctx.fillStyle = "rgba(251, 191, 36, 0.9)";
      ctx.fillText("LOCAL TRAP", lx - 32, ly + 26);
      ctx.fillStyle = "#34d399";
      ctx.fillText("GLOBAL BASIN ★", gx - 42, gy + 26);

      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.arc(sx, sy, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillText("DROP", sx - 14, sy - 10);

      if (!hasCommitted) return;

      const idx = Math.min(steps, k);

      // Vanilla SGD glowing coral path
      ctx.save();
      ctx.shadowColor = "#fb7185";
      ctx.shadowBlur = 10;
      ctx.strokeStyle = "#fb7185";
      ctx.lineWidth = 2.4;
      ctx.setLineDash([5, 4]);
      ctx.beginPath();
      for (let i = 0; i <= idx; i++) {
        const [px, py] = toPx(van[i][0], van[i][1]);
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();
      ctx.restore();

      // Momentum SGD glowing cyan path
      ctx.save();
      ctx.shadowColor = "#38bdf8";
      ctx.shadowBlur = 14;
      ctx.strokeStyle = "#38bdf8";
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      for (let i = 0; i <= idx; i++) {
        const [px, py] = toPx(mom[i][0], mom[i][1]);
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();
      ctx.restore();

      // Current orbs
      const [vpx, vpy] = toPx(van[idx][0], van[idx][1]);
      ctx.fillStyle = "#fb7185";
      ctx.beginPath();
      ctx.arc(vpx, vpy, 7, 0, Math.PI * 2);
      ctx.fill();

      const [mpx, mpy] = toPx(mom[idx][0], mom[idx][1]);
      ctx.save();
      ctx.shadowColor = "#38bdf8";
      ctx.shadowBlur = 18;
      ctx.fillStyle = "#e0f2fe";
      ctx.beginPath();
      ctx.arc(mpx, mpy, 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // Top HUD loss bar
      ctx.fillStyle = "rgba(7, 11, 20, 0.82)";
      ctx.fillRect(10, 10, 390, 26);
      ctx.fillStyle = "#e2e8f0";
      ctx.font = "600 11px 'JetBrains Mono', monospace";
      ctx.fillText(
        `Step ${idx}/${steps} | Vanilla L=${loss2D(van[idx][0], van[idx][1]).toFixed(2)} | Momentum L=${loss2D(mom[idx][0], mom[idx][1]).toFixed(2)}`,
        18,
        27
      );

      if (k < steps) {
        k += 1;
        animId = requestAnimationFrame(draw);
      }
    };

    draw();
    return () => cancelAnimationFrame(animId);
  }, [hasCommitted, lr, beta, startPt, simTick]);

  const handleCommit = () => {
    if (!choice) return;
    setSimTick((t) => t + 1);
    const correct = choice === "momentum_escapes";
    const miscId =
      choice === "overshoot_faster" ? "bigger-lr-faster" : choice === "vanilla_global" ? "zero-grad-optimum" : null;
    onPredictCommit(correct, confidence, miscId);
  };

  return (
    <div>
      <div className="canvas-frame" style={{ cursor: hasCommitted ? "crosshair" : "default" }}>
        {hasCommitted && <span className="canvas-hud-pill" style={{ top: "auto", bottom: 10 }}>CLICK ANYWHERE ON 2D TERRAIN TO DROP OPTIMIZERS</span>}
        <canvas ref={canvasRef} onClick={handleCanvasClick} style={{ aspectRatio: "580 / 320" }} />
      </div>

      <div className="legend-bar">
        <span className="legend-item">
          <span className="swatch" style={{ background: "#fb7185", boxShadow: "0 0 8px #fb7185" }} /> Vanilla SGD
        </span>
        <span className="legend-item">
          <span className="swatch" style={{ background: "#38bdf8", boxShadow: "0 0 8px #38bdf8" }} /> Momentum SGD (β = {beta})
        </span>
      </div>

      {hasCommitted && (
        <div className="slider-block" style={{ borderColor: "rgba(56, 189, 248, 0.35)" }}>
          <div style={{ fontWeight: 700, fontSize: 12, fontFamily: "var(--font-mono)", marginBottom: 8, color: "var(--cyan)" }}>
            LIVE OPTIMIZER CONTROLS (CRANK η &gt; 0.85 TO TRIGGER EXPLOSIVE OSCILLATION!):
          </div>
          <div className="slider-row">
            <span>Learning Rate (η)</span>
            <span className="mono">{lr.toFixed(2)}</span>
          </div>
          <input type="range" min={0.04} max={1.15} step={0.02} value={lr} onChange={(e) => { setLr(Number(e.target.value)); setSimTick((t) => t + 1); }} />
          <div className="slider-row" style={{ marginTop: 8 }}>
            <span>Momentum (β)</span>
            <span className="mono">{beta.toFixed(2)}</span>
          </div>
          <input type="range" min={0.0} max={0.96} step={0.02} value={beta} onChange={(e) => { setBeta(Number(e.target.value)); setSimTick((t) => t + 1); }} />
        </div>
      )}

      <div style={{ marginTop: 14 }}>
        <div className="choice-list">
          <button className={`choice-btn ${choice === "vanilla_global" ? "selected" : ""}`} onClick={() => setChoice("vanilla_global")}>
            <strong>A. Both find the Global Basin</strong> — Once gradient hits zero, gradient descent has found the global minimum.
          </button>
          <button className={`choice-btn ${choice === "overshoot_faster" ? "selected" : ""}`} onClick={() => setChoice("overshoot_faster")}>
            <strong>B. Higher learning rate always converges faster</strong> — Huge step size beats momentum without instability.
          </button>
          <button className={`choice-btn ${choice === "momentum_escapes" ? "selected" : ""}`} onClick={() => setChoice("momentum_escapes")}>
            <strong>C. Vanilla stalls inside the Local Trap; Momentum surfs over the ridge into the Global Basin</strong>.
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
            <Play size={16} /> {hasCommitted ? "Re-run Prediction" : "Drop Both Optimizers"}
          </button>
          {hasCommitted && (
            <button className="btn btn-secondary" onClick={() => setSimTick((t) => t + 1)}>
              <RotateCcw size={15} /> Replay Race
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
