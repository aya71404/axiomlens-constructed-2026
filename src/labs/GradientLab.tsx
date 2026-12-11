import React, { useEffect, useMemo, useRef, useState } from "react";
import { Check, Play, RotateCcw, Sliders } from "lucide-react";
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
  theme: ThemeMode;
}

interface LossPreset {
  id: string;
  label: string;
  formula: string;
  defaultDrop: [number, number];
  defaultLr: number;
  note: string;
}

const LOSS_PRESETS: LossPreset[] = [
  {
    id: "twin-minima",
    label: "Twin Local Minima",
    formula:
      "0.22*(x^2 + y^2) - 2.2*exp(-((x - 1.35)^2 + (y - 0.25)^2)/0.85) - 0.85*exp(-((x + 1.05)^2 + (y + 0.35)^2)/0.55) + 0.55*exp(-((x - 0.15)^2)/0.18 - ((y + 0.1)^2)/1.8) + 2.6",
    defaultDrop: [-1.72, -0.45],
    defaultLr: 0.18,
    note: "Vanilla SGD gets captured inside the shallow left basin; Momentum & Adam surf over the ridge into the deep right basin.",
  },
  {
    id: "saddle-trap",
    label: "Saddle Trap",
    formula: "0.42*(x^2 - y^2) + 0.09*(x^4 + y^4) + 1.8",
    defaultDrop: [-1.45, 0.06],
    defaultLr: 0.14,
    note: "At (0, 0), ∇f = 0 yet it is a hyperbolic saddle — never a minimum! Watch trajectories peel downhill along ±y.",
  },
  {
    id: "rosenbrock",
    label: "Narrow Rosenbrock Valley",
    formula: "0.08*(1 - x)^2 + 0.55*(y - 0.45*x^2)^2 + 0.3",
    defaultDrop: [-1.55, 1.05],
    defaultLr: 0.16,
    note: "Ill-conditioned banana canyon: crank η > 0.7 to watch Vanilla SGD violently bounce off the canyon walls while Adam glides smoothly.",
  },
  {
    id: "egg-crate",
    label: "Egg-Crate Oscillations",
    formula: "0.18*(x^2 + y^2) + 0.46*(sin(2.6*x) + cos(2.6*y)) + 1.5",
    defaultDrop: [-1.65, -0.85],
    defaultLr: 0.12,
    note: "High-frequency periodic traps freeze Vanilla SGD in the nearest dimple while Momentum jumps across ripples toward the center.",
  },
];

type GradChoice = "overshoot_faster" | "vanilla_global" | "momentum_escapes";

const W = 600;
const H = 330;

export const GradientLab: React.FC<Props> = ({ onPredictCommit, hasCommitted, theme }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [presetId, setPresetId] = useState<string>("twin-minima");
  const [formulaInput, setFormulaInput] = useState<string>(LOSS_PRESETS[0].formula);
  const [activeFormula, setActiveFormula] = useState<string>(LOSS_PRESETS[0].formula);

  const [choice, setChoice] = useState<GradChoice | null>(null);
  const [confidence, setConfidence] = useState<number>(75);
  const [lr, setLr] = useState<number>(0.18);
  const [beta, setBeta] = useState<number>(0.88);
  const [startPt, setStartPt] = useState<[number, number]>(LOSS_PRESETS[0].defaultDrop);
  const [simTick, setSimTick] = useState<number>(0);
  const [revealed, setRevealed] = useState<boolean>(hasCommitted);

  // Live safe zero-eval validation of input text
  const inputCheck = useMemo(() => parseMathExpression(formulaInput), [formulaInput]);
  // Compiled active loss surface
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

  // Pre-render high-craft topographic contour bitmap whenever active surface or theme changes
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
      // 14 crisp iso-contour rings across normalized elevation
      const isoPhase = (norm * 14.0) % 1.0;
      const isContour = isoPhase < 0.065 || isoPhase > 0.935;
      const idx = i * 4;

      if (theme === "paper") {
        // Swiss archival relief map: pale cool mineral low basin -> warm vellum -> ochre brass peaks
        let r = Math.round(218 + norm * 32 - (1 - norm) * 24);
        let g = Math.round(234 - norm * 42);
        let b = Math.round(236 - norm * 88);
        if (isContour) {
          r = Math.round(r * 0.84);
          g = Math.round(g * 0.84);
          b = Math.round(b * 0.84);
        }
        img.data[idx] = Math.max(0, Math.min(255, r));
        img.data[idx + 1] = Math.max(0, Math.min(255, g));
        img.data[idx + 2] = Math.max(0, Math.min(255, b));
        img.data[idx + 3] = 255;
      } else {
        // Observatory Ink relief map: deep indigo basin -> teal slate -> warm antique brass ridge
        let r = Math.round(12 + norm * 78);
        let g = Math.round(20 + (1 - Math.abs(norm - 0.5)) * 46 + norm * 24);
        let b = Math.round(44 + (1 - norm) * 56);
        if (isContour) {
          r += 24;
          g += 26;
          b += 28;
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

    // Precompute 3 simultaneous optimizers: Vanilla SGD, Momentum SGD, and Adam!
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
      // 1. Vanilla SGD
      const [gvx, gvy] = activeSurface.gradient(vx, vy);
      vx = clampX(vx - lr * gvx);
      vy = clampY(vy - lr * gvy);
      van.push([vx, vy]);

      // 2. Momentum SGD
      const [gmx, gmy] = activeSurface.gradient(mx, my);
      mvx = beta * mvx - lr * gmx;
      mvy = beta * mvy - lr * gmy;
      mx = clampX(mx + mvx);
      my = clampY(my + mvy);
      mom.push([mx, my]);

      // 3. Adam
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

    const draw = () => {
      ctx.drawImage(contourBitmap, 0, 0, W, H);

      // Subtle coordinate crosshairs at origin (0, 0)
      const [ox, oy] = toPx(0, 0);
      ctx.save();
      ctx.strokeStyle = pal.inkMuted;
      ctx.globalAlpha = 0.25;
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 4]);
      ctx.beginPath();
      ctx.moveTo(ox, 0);
      ctx.lineTo(ox, H);
      ctx.moveTo(0, oy);
      ctx.lineTo(W, oy);
      ctx.stroke();
      ctx.restore();

      // Annotate Twin-Minima landmarks cleanly when on default preset
      if (presetId === "twin-minima") {
        const [lx, ly] = toPx(-1.05, -0.35);
        const [gx, gy] = toPx(1.35, 0.25);
        ctx.font = "700 10px 'IBM Plex Mono', monospace";
        ctx.fillStyle = pal.vermilion;
        ctx.fillText("LOCAL TRAP", lx - 32, ly + 24);
        ctx.fillStyle = pal.emerald;
        ctx.fillText("GLOBAL BASIN ★", gx - 44, gy + 24);
      } else if (presetId === "saddle-trap") {
        ctx.font = "700 10px 'IBM Plex Mono', monospace";
        ctx.fillStyle = pal.brass;
        ctx.fillText("SADDLE (0,0) ∇f=0", ox + 8, oy - 8);
      }

      // Drop marker
      const [sx, sy] = toPx(startPt[0], startPt[1]);
      ctx.fillStyle = pal.ink;
      ctx.beginPath();
      ctx.arc(sx, sy, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = pal.bg;
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.font = "700 10px 'IBM Plex Mono', monospace";
      ctx.fillStyle = pal.ink;
      ctx.fillText("DROP", sx - 14, sy - 9);

      if (!revealed) return;

      const idx = Math.min(steps, k);

      const drawTrace = (pts: [number, number][], color: string, width: number, dashed: boolean) => {
        ctx.save();
        ctx.strokeStyle = color;
        ctx.lineWidth = width;
        if (dashed) ctx.setLineDash([5, 4]);
        ctx.beginPath();
        for (let i = 0; i <= idx; i++) {
          const [px, py] = toPx(pts[i][0], pts[i][1]);
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.stroke();
        ctx.restore();
      };

      drawTrace(van, pal.vermilion, 2.3, true);
      drawTrace(adam, pal.emerald, 2.5, false);
      drawTrace(mom, pal.cobalt, 3.0, false);

      // Optimizer marbles
      const drawBall = (pt: [number, number], color: string, r: number) => {
        const [bx, by] = toPx(pt[0], pt[1]);
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(bx, by, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = pal.bg;
        ctx.lineWidth = 1.8;
        ctx.stroke();
      };

      drawBall(van[idx], pal.vermilion, 6.2);
      drawBall(adam[idx], pal.emerald, 6.5);
      drawBall(mom[idx], pal.cobalt, 7.2);

      // Crisp Top Loss Telemetry Bar
      const lossVan = activeSurface.evaluate(van[idx][0], van[idx][1]);
      const lossMom = activeSurface.evaluate(mom[idx][0], mom[idx][1]);
      const lossAdam = activeSurface.evaluate(adam[idx][0], adam[idx][1]);

      ctx.fillStyle = pal.hudBg;
      ctx.strokeStyle = pal.hudBorder;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect(10, 10, 448, 25, 5);
      ctx.fill();
      ctx.stroke();

      ctx.font = "600 10.5px 'IBM Plex Mono', monospace";
      ctx.fillStyle = pal.ink;
      ctx.fillText(`t=${idx}/${steps}`, 18, 26);
      ctx.fillStyle = pal.vermilion;
      ctx.fillText(`SGD:${lossVan.toFixed(2)}`, 78, 26);
      ctx.fillStyle = pal.cobalt;
      ctx.fillText(`Mom:${lossMom.toFixed(2)}`, 180, 26);
      ctx.fillStyle = pal.emerald;
      ctx.fillText(`Adam:${lossAdam.toFixed(2)}`, 288, 26);
      ctx.fillStyle = pal.inkMuted;
      ctx.fillText(`η=${lr.toFixed(2)}`, 396, 26);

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
          ? "Oversized LR Convergence Fallacy"
          : "Zero-Gradient Optimum Fallacy",
      summary: `Evaluated SGD vs. Momentum (β=${beta.toFixed(2)}) & Adam at η=${lr.toFixed(2)}`,
      predictedValue:
        choice === "momentum_escapes"
          ? "Momentum/Adam escape ridge"
          : choice === "vanilla_global"
            ? "Vanilla finds global min"
            : "Huge η converges fastest",
      groundTruthValue: "Vanilla stalls; Momentum/Adam reach global basin",
    });
  };

  const activePresetObj = LOSS_PRESETS.find((p) => p.id === presetId);

  return (
    <div>
      {/* Landscape Preset Strip */}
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

      {/* 2x Retina Topographic Contour Bench */}
      <div className="canvas-frame" style={{ cursor: "crosshair" }}>
        <span className="canvas-hud-pill" style={{ top: "auto", bottom: 10 }}>
          CLICK ANYWHERE ON CONTOUR MAP TO DROP SGD · MOMENTUM · ADAM
        </span>
        <canvas ref={canvasRef} onClick={handleCanvasClick} style={{ aspectRatio: `${W} / ${H}` }} />
      </div>

      <div className="legend-bar">
        <span className="legend-item">
          <span className="swatch" style={{ background: "var(--vermilion)" }} /> Vanilla SGD
        </span>
        <span className="legend-item">
          <span className="swatch" style={{ background: "var(--cobalt)" }} /> Momentum SGD (β={beta.toFixed(2)})
        </span>
        <span className="legend-item">
          <span className="swatch" style={{ background: "var(--emerald)" }} /> Adam (Adaptive)
        </span>
      </div>

      {activePresetObj && (
        <div className="per-benchmark" style={{ marginTop: 8 }}>
          <strong>Landscape Topology:</strong> {activePresetObj.note}
        </div>
      )}

      {/* Build Your Own Counterexample — Safe Zero-eval Custom f(x,y) Sandbox */}
      <div className="sandbox-box">
        <div className="sandbox-title">
          <span>
            <Sliders size={12} style={{ verticalAlign: "-1px", marginRight: 5 }} />
            Custom 2D Loss Function Sandbox (Zero-eval Recursive-Descent AST)
          </span>
          <span className="mono" style={{ color: inputCheck.ok ? "var(--emerald)" : "var(--vermilion)" }}>
            {inputCheck.ok ? "AST VALID" : "SYNTAX ERROR"}
          </span>
        </div>

        <div className="formula-bar">
          <span className="formula-prefix">f(x, y) =</span>
          <input
            className="input-field mono"
            style={{ marginBottom: 0, fontSize: 12 }}
            value={formulaInput}
            onChange={(e) => setFormulaInput(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && applyCustomFormula()}
            placeholder="e.g. 0.2*(x^2 + y^2) + sin(2*x)*cos(2*y)"
            aria-label="Custom 2D loss function f(x, y)"
          />
          <button
            className="btn btn-cobalt"
            style={{ padding: "7px 12px", whiteSpace: "nowrap" }}
            disabled={!inputCheck.ok}
            onClick={applyCustomFormula}
          >
            <Check size={14} /> Plot Surface
          </button>
        </div>

        {!inputCheck.ok && <div className="error-note">{inputCheck.error}</div>}

        <div style={{ fontSize: 11, fontFamily: "var(--font-mono)", color: "var(--ink-muted)", marginBottom: 8 }}>
          Supported: x, y, pi, e, +, -, *, /, ^, sin, cos, tan, exp, abs, sqrt, ln, log, tanh
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14 }}>
          <div>
            <div className="slider-row">
              <span>Learning Rate (η)</span>
              <span className="mono">{lr.toFixed(2)}</span>
            </div>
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
          </div>
          <div>
            <div className="slider-row">
              <span>Momentum (β)</span>
              <span className="mono">{beta.toFixed(2)}</span>
            </div>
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
          </div>
        </div>
      </div>

      {/* Diagnostic Prediction Choices */}
      <div style={{ marginTop: 12 }}>
        <div className="choice-list">
          <button
            className={`choice-btn ${choice === "vanilla_global" ? "selected" : ""}`}
            onClick={() => {
              soundEngine.playDetent();
              setChoice("vanilla_global");
            }}
          >
            <strong>A. Vanilla SGD finds the Global Basin</strong> — Once ∇f(x, y) hits zero, gradient descent has
            guaranteed the global minimum.
          </button>
          <button
            className={`choice-btn ${choice === "overshoot_faster" ? "selected" : ""}`}
            onClick={() => {
              soundEngine.playDetent();
              setChoice("overshoot_faster");
            }}
          >
            <strong>B. Higher learning rate always converges faster</strong> — Huge step size beats momentum without
            oscillation instability.
          </button>
          <button
            className={`choice-btn ${choice === "momentum_escapes" ? "selected" : ""}`}
            onClick={() => {
              soundEngine.playDetent();
              setChoice("momentum_escapes");
            }}
          >
            <strong>C. Vanilla stalls in the Local Trap; Momentum &amp; Adam surf past the ridge into the Global Basin</strong>.
          </button>
        </div>

        <div className="slider-block">
          <div className="slider-row">
            <span>Confidence Calibration (Brier Telemetry)</span>
            <span className="mono" style={{ color: "var(--cobalt)" }}>
              {confidence}%
            </span>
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

        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button className="btn btn-primary" disabled={!choice} onClick={handleCommit}>
            <Play size={15} /> {revealed ? "Re-test Optimizer Prediction" : "Drop All 3 Optimizers"}
          </button>
          {revealed && (
            <button
              className="btn btn-secondary"
              onClick={() => {
                soundEngine.playPluck(4, false);
                setSimTick((t) => t + 1);
              }}
            >
              <RotateCcw size={14} /> Replay Race
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
