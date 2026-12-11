import React, { useEffect, useMemo, useRef, useState } from "react";
import { Check, Play, RotateCcw } from "lucide-react";
import { EmpiricalMetrics } from "../data/curriculum";
import { parseMathExpression } from "../utils/mathParser";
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

interface LossPreset {
  id: string;
  label: string;
  formula: string;
  defaultDrop: [number, number];
  defaultLr: number;
}

const LOSS_PRESETS: LossPreset[] = [
  {
    id: "twin-minima",
    label: "Twin Minima",
    formula:
      "0.22*(x^2 + y^2) - 2.2*exp(-((x - 1.35)^2 + (y - 0.25)^2)/0.85) - 0.85*exp(-((x + 1.05)^2 + (y + 0.35)^2)/0.55) + 0.55*exp(-((x - 0.15)^2)/0.18 - ((y + 0.1)^2)/1.8) + 2.6",
    defaultDrop: [-1.72, -0.45],
    defaultLr: 0.18,
  },
  {
    id: "saddle-trap",
    label: "Saddle Trap",
    formula: "0.42*(x^2 - y^2) + 0.09*(x^4 + y^4) + 1.8",
    defaultDrop: [-1.45, 0.06],
    defaultLr: 0.14,
  },
  {
    id: "rosenbrock",
    label: "Rosenbrock",
    formula: "0.08*(1 - x)^2 + 0.55*(y - 0.45*x^2)^2 + 0.3",
    defaultDrop: [-1.55, 1.05],
    defaultLr: 0.16,
  },
  {
    id: "egg-crate",
    label: "Egg-Crate",
    formula: "0.18*(x^2 + y^2) + 0.46*(sin(2.6*x) + cos(2.6*y)) + 1.5",
    defaultDrop: [-1.65, -0.85],
    defaultLr: 0.12,
  },
];

type GradChoice = "overshoot_faster" | "vanilla_global" | "momentum_escapes";

const W = 780;
const H = 430;

export const GradientLab: React.FC<Props> = ({ onPredictCommit, hasCommitted, confidence, theme }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [presetId, setPresetId] = useState<string>("twin-minima");
  const [formulaInput, setFormulaInput] = useState<string>(LOSS_PRESETS[0].formula);
  const [activeFormula, setActiveFormula] = useState<string>(LOSS_PRESETS[0].formula);

  const [choice, setChoice] = useState<GradChoice | null>(null);
  const [lr, setLr] = useState<number>(0.18);
  const [beta, setBeta] = useState<number>(0.88);
  const [startPt, setStartPt] = useState<[number, number]>(LOSS_PRESETS[0].defaultDrop);
  const [simTick, setSimTick] = useState<number>(0);
  const [revealed, setRevealed] = useState<boolean>(hasCommitted);

  const inputCheck = useMemo(() => parseMathExpression(formulaInput), [formulaInput]);

  const activeSurface = useMemo(() => {
    const res = parseMathExpression(activeFormula);
    if (res.ok) return res;
    const fallback = parseMathExpression(LOSS_PRESETS[0].formula);
    if (fallback.ok) return fallback;
    throw new Error("Default preset failed to parse");
  }, [activeFormula]);

  const applyPreset = (p: LossPreset) => {
    soundEngine.playDetent(true);
    setPresetId(p.id);
    setFormulaInput(p.formula);
    setActiveFormula(p.formula);
    setStartPt(p.defaultDrop);
    setLr(p.defaultLr);
    setSimTick((t) => t + 1);
  };

  const applyCustomFormula = () => {
    if (!inputCheck.ok) {
      soundEngine.playConflict();
      return;
    }
    soundEngine.playPluck(5, false);
    setPresetId("custom");
    setActiveFormula(formulaInput);
    setRevealed(true);
    setSimTick((t) => t + 1);
  };

  const handleCanvasClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const nx = ((e.clientX - rect.left) / rect.width) * 4.8 - 2.4;
    const ny = ((e.clientY - rect.top) / rect.height) * 3.0 - 1.5;
    setStartPt([nx, ny]);
    setRevealed(true);
    setSimTick((t) => t + 1);
    soundEngine.playPluck(4, false);
  };

  const contourBitmap = useMemo(() => {
    const off = document.createElement("canvas");
    off.width = W;
    off.height = H;
    const bctx = off.getContext("2d");
    if (!bctx) return off;

    const vals = new Float32Array(W * H);
    let minV = Infinity;
    let maxV = -Infinity;

    for (let py = 0; py < H; py++) {
      const wy = (py / H) * 3.0 - 1.5;
      for (let px = 0; px < W; px++) {
        const wx = (px / W) * 4.8 - 2.4;
        const v = activeSurface.evaluate(wx, wy);
        vals[py * W + px] = v;
        if (v < minV) minV = v;
        if (v > maxV) maxV = v;
      }
    }

    const span = Math.max(0.05, maxV - minV);
    const img = bctx.createImageData(W, H);

    for (let i = 0; i < W * H; i++) {
      const norm = Math.max(0, Math.min(1, (vals[i] - minV) / span));
      const isoPhase = (norm * 16.0) % 1.0;
      const isContour = isoPhase < 0.055 || isoPhase > 0.945;
      const idx = i * 4;

      if (theme === "paper") {
        let r = Math.round(218 + norm * 32 - (1 - norm) * 24);
        let g = Math.round(234 - norm * 40);
        let b = Math.round(236 - norm * 84);
        if (isContour) {
          r = Math.round(r * 0.85);
          g = Math.round(g * 0.85);
          b = Math.round(b * 0.85);
        }
        img.data[idx] = Math.max(0, Math.min(255, r));
        img.data[idx + 1] = Math.max(0, Math.min(255, g));
        img.data[idx + 2] = Math.max(0, Math.min(255, b));
        img.data[idx + 3] = 255;
      } else {
        let r = Math.round(12 + norm * 78);
        let g = Math.round(20 + (1 - Math.abs(norm - 0.5)) * 46 + norm * 24);
        let b = Math.round(44 + (1 - norm) * 56);
        if (isContour) {
          r += 22;
          g += 24;
          b += 26;
        }
        img.data[idx] = Math.min(255, r);
        img.data[idx + 1] = Math.min(255, g);
        img.data[idx + 2] = Math.min(255, b);
        img.data[idx + 3] = 255;
      }
    }

    bctx.putImageData(img, 0, 0);
    return off;
  }, [activeSurface, theme]);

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

    const toPx = (x: number, y: number): [number, number] => [((x + 2.4) / 4.8) * W, ((y + 1.5) / 3.0) * H];

    const steps = 70;
    const van: [number, number][] = [[startPt[0], startPt[1]]];
    const mom: [number, number][] = [[startPt[0], startPt[1]]];
    const adam: [number, number][] = [[startPt[0], startPt[1]]];

    let vx = startPt[0],
      vy = startPt[1];
    let mx = startPt[0],
      my = startPt[1],
      mvx = 0,
      mvy = 0;
    let ax = startPt[0],
      ay = startPt[1],
      amx = 0,
      amy = 0,
      avx = 0,
      avy = 0;
    const b1 = 0.9;
    const b2 = 0.999;
    const eps = 1e-8;
    const adamLr = Math.min(0.28, lr * 0.85);

    const clampX = (x: number) => Math.max(-2.36, Math.min(2.36, x));
    const clampY = (y: number) => Math.max(-1.46, Math.min(1.46, y));

    for (let i = 1; i <= steps; i++) {
      const [gvx, gvy] = activeSurface.gradient(vx, vy);
      vx = clampX(vx - lr * gvx);
      vy = clampY(vy - lr * gvy);
      van.push([vx, vy]);

      const [gmx, gmy] = activeSurface.gradient(mx, my);
      mvx = beta * mvx - lr * gmx;
      mvy = beta * mvy - lr * gmy;
      mx = clampX(mx + mvx);
      my = clampY(my + mvy);
      mom.push([mx, my]);

      const [gax, gay] = activeSurface.gradient(ax, ay);
      amx = b1 * amx + (1 - b1) * gax;
      amy = b1 * amy + (1 - b1) * gay;
      avx = b2 * avx + (1 - b2) * gax * gax;
      avy = b2 * avy + (1 - b2) * gay * gay;
      const mhx = amx / (1 - Math.pow(b1, i));
      const mhy = amy / (1 - Math.pow(b1, i));
      const vhx = avx / (1 - Math.pow(b2, i));
      const vhy = avy / (1 - Math.pow(b2, i));
      ax = clampX(ax - (adamLr * mhx) / (Math.sqrt(vhx) + eps));
      ay = clampY(ay - (adamLr * mhy) / (Math.sqrt(vhy) + eps));
      adam.push([ax, ay]);
    }

    let k = revealed ? 1 : 0;
    let animId = 0;

    const drawPin = (text: string, x: number, y: number, color: string) => {
      ctx.save();
      ctx.font = "700 10px 'IBM Plex Mono', monospace";
      const tw = ctx.measureText(text).width;
      ctx.fillStyle = pal.hudBg;
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.roundRect(x - tw / 2 - 7, y - 10, tw + 14, 19, 5);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = color;
      ctx.textAlign = "center";
      ctx.fillText(text, x, y + 3);
      ctx.restore();
    };

    const draw = () => {
      ctx.drawImage(contourBitmap, 0, 0, W, H);

      // Subtle origin crosshairs
      const [ox, oy] = toPx(0, 0);
      ctx.save();
      ctx.strokeStyle = pal.inkMuted;
      ctx.globalAlpha = 0.24;
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 4]);
      ctx.beginPath();
      ctx.moveTo(ox, 0);
      ctx.lineTo(ox, H);
      ctx.moveTo(0, oy);
      ctx.lineTo(W, oy);
      ctx.stroke();
      ctx.restore();

      if (presetId === "twin-minima") {
        const [lx, ly] = toPx(-1.05, -0.35);
        const [gx, gy] = toPx(1.35, 0.25);
        drawPin("LOCAL TRAP", lx, ly + 26, pal.vermilion);
        drawPin("GLOBAL BASIN ★", gx, gy + 26, pal.emerald);
      } else if (presetId === "saddle-trap") {
        drawPin("SADDLE (0,0) · ∇f = 0", ox, oy - 22, pal.brass);
      }

      // Drop marker
      const [sx, sy] = toPx(startPt[0], startPt[1]);
      ctx.fillStyle = pal.ink;
      ctx.beginPath();
      ctx.arc(sx, sy, 5.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = pal.bg;
      ctx.lineWidth = 1.8;
      ctx.stroke();
      drawPin("DROP", sx, sy - 18, pal.ink);

      if (!revealed) return;

      const idx = Math.min(steps, k);

      const drawTrace = (pts: [number, number][], color: string, width: number, dashed: boolean) => {
        ctx.save();
        ctx.strokeStyle = color;
        ctx.lineWidth = width;
        ctx.lineCap = "round";
        if (dashed) ctx.setLineDash([6, 4]);
        ctx.beginPath();
        for (let i = 0; i <= idx; i++) {
          const [px, py] = toPx(pts[i][0], pts[i][1]);
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.stroke();
        ctx.restore();
      };

      drawTrace(van, pal.vermilion, 2.5, true);
      drawTrace(adam, pal.emerald, 2.8, false);
      drawTrace(mom, pal.cobalt, 3.2, false);

      const drawBall = (pt: [number, number], color: string, r: number) => {
        const [bx, by] = toPx(pt[0], pt[1]);
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(bx, by, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = pal.bg;
        ctx.lineWidth = 2;
        ctx.stroke();
      };

      drawBall(van[idx], pal.vermilion, 6.8);
      drawBall(adam[idx], pal.emerald, 7.2);
      drawBall(mom[idx], pal.cobalt, 7.8);

      const lossVan = activeSurface.evaluate(van[idx][0], van[idx][1]);
      const lossMom = activeSurface.evaluate(mom[idx][0], mom[idx][1]);
      const lossAdam = activeSurface.evaluate(adam[idx][0], adam[idx][1]);

      ctx.fillStyle = pal.hudBg;
      ctx.strokeStyle = pal.hudBorder;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect(12, 12, 412, 28, 7);
      ctx.fill();
      ctx.stroke();

      ctx.font = "600 11px 'IBM Plex Mono', monospace";
      ctx.fillStyle = pal.ink;
      ctx.fillText(`t=${idx}/${steps}`, 22, 30);
      ctx.fillStyle = pal.vermilion;
      ctx.fillText(`SGD ${lossVan.toFixed(2)}`, 86, 30);
      ctx.fillStyle = pal.cobalt;
      ctx.fillText(`Mom ${lossMom.toFixed(2)}`, 192, 30);
      ctx.fillStyle = pal.emerald;
      ctx.fillText(`Adam ${lossAdam.toFixed(2)}`, 300, 30);

      if (k < steps) {
        k += 1;
        animId = requestAnimationFrame(draw);
      }
    };

    draw();
    return () => cancelAnimationFrame(animId);
  }, [contourBitmap, activeSurface, revealed, lr, beta, startPt, simTick, presetId, theme]);

  const handleCommit = () => {
    if (!choice) return;
    setRevealed(true);
    setSimTick((t) => t + 1);
    const correct = choice === "momentum_escapes";
    const miscId =
      choice === "overshoot_faster"
        ? "bigger-lr-faster"
        : choice === "vanilla_global"
          ? "zero-grad-optimum"
          : null;

    if (correct) soundEngine.playChime();
    else soundEngine.playConflict();

    onPredictCommit(correct, confidence, miscId, {
      label: correct
        ? "Non-Convex Momentum Intuition"
        : choice === "overshoot_faster"
          ? "LR Overshoot Fallacy"
          : "Zero-Gradient Optimum Fallacy",
      summary: `Raced SGD vs Momentum (β=${beta.toFixed(2)}) & Adam at η=${lr.toFixed(2)}`,
      predictedValue:
        choice === "momentum_escapes"
          ? "Momentum/Adam escape"
          : choice === "vanilla_global"
            ? "Vanilla finds global"
            : "Larger η faster",
      groundTruthValue: "Vanilla stalls; Momentum & Adam escape",
    });
  };

  return (
    <>
      {/* 1-Click Preset Pills + AST Validation Pill */}
      <div className="bench-bar">
        <div className="preset-strip">
          {LOSS_PRESETS.map((p) => (
            <button
              key={p.id}
              className={`preset-btn ${presetId === p.id ? "active" : ""}`}
              onClick={() => applyPreset(p)}
            >
              {p.label}
            </button>
          ))}
        </div>
        <span className={`ast-pill ${inputCheck.ok ? "ok" : "err"}`}>
          {inputCheck.ok ? "AST VALID" : "SYNTAX ERROR"}
        </span>
      </div>

      {/* Sleek 1-Line Live f(x, y) AST Formula Bar Directly Above Canvas */}
      <div className="formula-bar-inline">
        <span className="formula-prefix">f(x, y) =</span>
        <input
          className="formula-input"
          value={formulaInput}
          onChange={(e) => setFormulaInput(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && applyCustomFormula()}
          placeholder="0.2*(x^2 + y^2) + sin(2*x)*cos(2*y)"
          aria-label="Custom 2D loss function f(x, y)"
        />
        <button className="btn btn-sm btn-secondary" disabled={!inputCheck.ok} onClick={applyCustomFormula}>
          <Check size={13} /> Plot
        </button>
      </div>

      {!inputCheck.ok && <div className="error-note">{inputCheck.error}</div>}

      {/* Commanding 2x Retina Topographic Contour Canvas */}
      <div className="canvas-stage" style={{ cursor: "crosshair" }}>
        <div className="hud-float bottom-left pointer-none" style={{ gap: 12 }}>
          <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
            <span className="swatch" style={{ background: "var(--vermilion)" }} /> SGD
          </span>
          <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
            <span className="swatch" style={{ background: "var(--cobalt)" }} /> Momentum
          </span>
          <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
            <span className="swatch" style={{ background: "var(--emerald)" }} /> Adam
          </span>
        </div>

        <div className="hud-float bottom-right pointer-none">Click contour to drop</div>

        <canvas ref={canvasRef} onClick={handleCanvasClick} style={{ aspectRatio: `${W} / ${H}`, minHeight: 420 }} />
      </div>

      {/* Precision Controls Dock */}
      <div className="bench-dock">
        <div className="inline-controls">
          <label className="micro-slider">
            <span>η</span>
            <input
              type="range"
              min={0.04}
              max={1.15}
              step={0.02}
              value={lr}
              onChange={(e) => {
                soundEngine.playDetent();
                setLr(Number(e.target.value));
                setSimTick((t) => t + 1);
              }}
            />
            <strong>{lr.toFixed(2)}</strong>
          </label>

          <label className="micro-slider">
            <span>β</span>
            <input
              type="range"
              min={0.0}
              max={0.96}
              step={0.02}
              value={beta}
              onChange={(e) => {
                soundEngine.playDetent();
                setBeta(Number(e.target.value));
                setSimTick((t) => t + 1);
              }}
            />
            <strong>{beta.toFixed(2)}</strong>
          </label>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          {revealed && (
            <button
              className="btn btn-sm btn-ghost"
              onClick={() => {
                soundEngine.playPluck(4, false);
                setSimTick((t) => t + 1);
              }}
            >
              <RotateCcw size={13} /> Replay
            </button>
          )}
          <button className="btn btn-primary" disabled={!choice} onClick={handleCommit}>
            <Play size={14} /> {revealed ? "Re-run Race" : "Drop Optimizers"}
          </button>
        </div>
      </div>

      {/* Compact 3-Option Prediction Strip */}
      <div className="bench-subdock">
        <div className="predict-row">
          <button
            className={`predict-card ${choice === "vanilla_global" ? "selected" : ""}`}
            onClick={() => {
              soundEngine.playDetent();
              setChoice("vanilla_global");
            }}
          >
            <strong>A. Vanilla SGD finds Global</strong>
            Zero gradient <code className="mono">∇f = 0</code> guarantees global minimum.
          </button>
          <button
            className={`predict-card ${choice === "overshoot_faster" ? "selected" : ""}`}
            onClick={() => {
              soundEngine.playDetent();
              setChoice("overshoot_faster");
            }}
          >
            <strong>B. Larger η converges faster</strong>
            Bigger step size beats momentum cleanly.
          </button>
          <button
            className={`predict-card ${choice === "momentum_escapes" ? "selected" : ""}`}
            onClick={() => {
              soundEngine.playDetent();
              setChoice("momentum_escapes");
            }}
          >
            <strong>C. Momentum &amp; Adam escape</strong>
            Vanilla stalls in local trap; velocity clears ridge.
          </button>
        </div>
      </div>
    </>
  );
};
