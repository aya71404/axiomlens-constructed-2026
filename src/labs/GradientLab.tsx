import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Check, Link2, Play, RotateCcw, Trash2 } from "lucide-react";
import { EmpiricalMetrics } from "../data/curriculum";
import { analyzeCurvature, CurvatureClass } from "../utils/mathCurvature";
import { parseMathExpression } from "../utils/mathParser";
import { GradientShareConfig, SharePayload } from "../utils/shareCodec";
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
  initialConfig?: Partial<GradientShareConfig>;
  onConfigChange?: (cfg: GradientShareConfig) => void;
  onShareProblem?: (payload: SharePayload) => void;
  shareCopied?: boolean;
  hotkeySignal?: { kind: "run" | "reset"; seq: number } | null;
}

interface LossPreset {
  id: string;
  label: string;
  formula: string;
  defaultDrop: [number, number];
  defaultLr: number;
}

interface DropTrajectories {
  start: [number, number];
  van: [number, number][];
  mom: [number, number][];
  adam: [number, number][];
  lossVan: number[];
  lossMom: number[];
  lossAdam: number[];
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
const STEPS = 70;
const MAX_DROPS = 4;

function toPx(x: number, y: number): [number, number] {
  return [((x + 2.4) / 4.8) * W, ((y + 1.5) / 3.0) * H];
}

function clampX(x: number) {
  return Math.max(-2.36, Math.min(2.36, x));
}

function clampY(y: number) {
  return Math.max(-1.46, Math.min(1.46, y));
}

function simulateDrop(
  start: [number, number],
  evaluate: (x: number, y: number) => number,
  gradient: (x: number, y: number) => [number, number],
  lr: number,
  beta: number
): DropTrajectories {
  const van: [number, number][] = [[start[0], start[1]]];
  const mom: [number, number][] = [[start[0], start[1]]];
  const adam: [number, number][] = [[start[0], start[1]]];
  const startLoss = evaluate(start[0], start[1]);
  const lossVan: number[] = [startLoss];
  const lossMom: number[] = [startLoss];
  const lossAdam: number[] = [startLoss];

  let vx = start[0],
    vy = start[1];
  let mx = start[0],
    my = start[1],
    mvx = 0,
    mvy = 0;
  let ax = start[0],
    ay = start[1],
    amx = 0,
    amy = 0,
    avx = 0,
    avy = 0;
  const b1 = 0.9;
  const b2 = 0.999;
  const eps = 1e-8;
  const adamLr = Math.min(0.28, lr * 0.85);

  for (let i = 1; i <= STEPS; i++) {
    const [gvx, gvy] = gradient(vx, vy);
    vx = clampX(vx - lr * gvx);
    vy = clampY(vy - lr * gvy);
    van.push([vx, vy]);
    lossVan.push(evaluate(vx, vy));

    const [gmx, gmy] = gradient(mx, my);
    mvx = beta * mvx - lr * gmx;
    mvy = beta * mvy - lr * gmy;
    mx = clampX(mx + mvx);
    my = clampY(my + mvy);
    mom.push([mx, my]);
    lossMom.push(evaluate(mx, my));

    const [gax, gay] = gradient(ax, ay);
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
    lossAdam.push(evaluate(ax, ay));
  }

  return { start, van, mom, adam, lossVan, lossMom, lossAdam };
}

function classColorVar(c: CurvatureClass): string {
  switch (c) {
    case "Convex Bowl":
      return "var(--emerald)";
    case "Saddle Point":
      return "var(--brass)";
    case "Concave Peak":
      return "var(--vermilion)";
    case "Flat":
      return "var(--ink-muted)";
  }
}

function formatKappa(k: number): string {
  if (!Number.isFinite(k)) return "∞";
  if (k > 999) return ">999";
  return k >= 10 ? k.toFixed(1) : k.toFixed(2);
}

export const GradientLab: React.FC<Props> = ({
  onPredictCommit,
  hasCommitted,
  confidence,
  theme,
  initialConfig,
  onConfigChange,
  onShareProblem,
  shareCopied,
  hotkeySignal,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [presetId, setPresetId] = useState<string>(() => initialConfig?.presetId ?? "twin-minima");
  const [formulaInput, setFormulaInput] = useState<string>(
    () => initialConfig?.formula ?? LOSS_PRESETS[0].formula
  );
  const [activeFormula, setActiveFormula] = useState<string>(
    () => initialConfig?.formula ?? LOSS_PRESETS[0].formula
  );

  const [choice, setChoice] = useState<GradChoice | null>(null);
  const [lr, setLr] = useState<number>(() => initialConfig?.lr ?? 0.18);
  const [beta, setBeta] = useState<number>(() => initialConfig?.beta ?? 0.88);
  const [drops, setDrops] = useState<[number, number][]>(() => [
    initialConfig?.drop ?? LOSS_PRESETS[0].defaultDrop,
  ]);
  const [hoverPt, setHoverPt] = useState<[number, number] | null>(null);
  const [simTick, setSimTick] = useState<number>(0);
  const [displayStep, setDisplayStep] = useState<number>(hasCommitted ? STEPS : 0);
  const [revealed, setRevealed] = useState<boolean>(hasCommitted);
  const lastEmittedDropRef = useRef<[number, number]>(
    initialConfig?.drop ?? LOSS_PRESETS[0].defaultDrop
  );

  // Sync external share/session config changes (skip local drop echoes so multi-drop comparison persists!)
  useEffect(() => {
    if (!initialConfig) return;
    if (initialConfig.presetId !== undefined) setPresetId(initialConfig.presetId);
    if (initialConfig.formula !== undefined) {
      setFormulaInput(initialConfig.formula);
      setActiveFormula(initialConfig.formula);
    }
    if (initialConfig.lr !== undefined) setLr(initialConfig.lr);
    if (initialConfig.beta !== undefined) setBeta(initialConfig.beta);
    if (initialConfig.drop !== undefined) {
      const [ix, iy] = initialConfig.drop;
      const [lx, ly] = lastEmittedDropRef.current;
      if (Math.abs(ix - lx) > 1e-6 || Math.abs(iy - ly) > 1e-6) {
        lastEmittedDropRef.current = [ix, iy];
        setDrops([[ix, iy]]);
      }
    }
  }, [
    initialConfig?.presetId,
    initialConfig?.formula,
    initialConfig?.lr,
    initialConfig?.beta,
    initialConfig?.drop?.[0],
    initialConfig?.drop?.[1],
  ]);

  const primaryDrop = drops[drops.length - 1] ?? LOSS_PRESETS[0].defaultDrop;

  useEffect(() => {
    lastEmittedDropRef.current = primaryDrop;
    onConfigChange?.({
      presetId,
      formula: activeFormula,
      lr,
      beta,
      drop: primaryDrop,
    });
  }, [presetId, activeFormula, lr, beta, primaryDrop, onConfigChange]);

  const inputCheck = useMemo(() => parseMathExpression(formulaInput), [formulaInput]);

  const activeSurface = useMemo(() => {
    const res = parseMathExpression(activeFormula);
    if (res.ok) return res;
    const fallback = parseMathExpression(LOSS_PRESETS[0].formula);
    if (fallback.ok) return fallback;
    throw new Error("Default preset failed to parse");
  }, [activeFormula]);

  // Live analytical 2x2 Hessian & Curvature analysis at hovered cursor (or primary drop)
  const probeCoords = hoverPt ?? primaryDrop;
  const curvature = useMemo(
    () => analyzeCurvature(activeSurface.evaluate, probeCoords[0], probeCoords[1]),
    [activeSurface, probeCoords[0], probeCoords[1]]
  );

  // Precompute trajectories & loss curves for all active drops (supports multi-drop comparison!)
  const allTrajectories = useMemo(
    () => drops.map((pt) => simulateDrop(pt, activeSurface.evaluate, activeSurface.gradient, lr, beta)),
    [drops, activeSurface, lr, beta]
  );

  const activeTraj = allTrajectories[allTrajectories.length - 1];

  const applyPreset = (p: LossPreset) => {
    soundEngine.playDetent(true);
    setPresetId(p.id);
    setFormulaInput(p.formula);
    setActiveFormula(p.formula);
    setDrops([p.defaultDrop]);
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
    const nx = clampX(((e.clientX - rect.left) / rect.width) * 4.8 - 2.4);
    const ny = clampY(((e.clientY - rect.top) / rect.height) * 3.0 - 1.5);

    if (!revealed) {
      setDrops([[nx, ny]]);
      setRevealed(true);
    } else {
      setDrops((prev) => {
        const next = [...prev, [nx, ny] as [number, number]];
        return next.length > MAX_DROPS ? next.slice(next.length - MAX_DROPS) : next;
      });
    }
    setSimTick((t) => t + 1);
    soundEngine.playPluck(4, false);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const nx = clampX(((e.clientX - rect.left) / rect.width) * 4.8 - 2.4);
    const ny = clampY(((e.clientY - rect.top) / rect.height) * 3.0 - 1.5);
    setHoverPt([nx, ny]);
  };

  const handleResetDrops = useCallback(() => {
    soundEngine.playDetent(true);
    const preset = LOSS_PRESETS.find((p) => p.id === presetId) ?? LOSS_PRESETS[0];
    setDrops([preset.defaultDrop]);
    setSimTick((t) => t + 1);
  }, [presetId]);

  const handleCommit = useCallback(() => {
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
  }, [choice, beta, lr, confidence, onPredictCommit]);

  const lastHotkeySeqRef = useRef<number>(0);
  useEffect(() => {
    if (!hotkeySignal || hotkeySignal.seq === lastHotkeySeqRef.current) return;
    lastHotkeySeqRef.current = hotkeySignal.seq;
    if (hotkeySignal.kind === "reset") {
      handleResetDrops();
    } else if (hotkeySignal.kind === "run") {
      if (choice) handleCommit();
      else if (revealed) setSimTick((t) => t + 1);
    }
  }, [hotkeySignal, choice, revealed, handleCommit, handleResetDrops]);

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

  // Ref for hover curvature so hovering doesn't restart the optimizer animation!
  const hoverStateRef = useRef<{ pt: [number, number] | null; curv: ReturnType<typeof analyzeCurvature> | null }>({
    pt: hoverPt,
    curv: hoverPt ? curvature : null,
  });
  hoverStateRef.current = { pt: hoverPt, curv: hoverPt ? curvature : null };

  const currentStepRef = useRef<number>(revealed ? 1 : 0);
  const lastStepTimeRef = useRef<number>(0);

  // Core animation loop (restarts only when simTick, trajectories, or reveal changes)
  useEffect(() => {
    currentStepRef.current = revealed ? 1 : 0;
    lastStepTimeRef.current = performance.now();
    setDisplayStep(revealed ? 1 : 0);
  }, [simTick, revealed, allTrajectories]);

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

    let animId = 0;

    const drawPin = (text: string, x: number, y: number, color: string) => {
      ctx.save();
      ctx.font = "700 9.5px 'IBM Plex Mono', monospace";
      const tw = ctx.measureText(text).width;
      const cx = Math.max(tw / 2 + 10, Math.min(W - tw / 2 - 10, x));
      const cy = Math.max(18, Math.min(H - 12, y));
      ctx.fillStyle = pal.hudBg;
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.roundRect(cx - tw / 2 - 6, cy - 9.5, tw + 12, 18, 5);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = color;
      ctx.textAlign = "center";
      ctx.fillText(text, cx, cy + 3);
      ctx.restore();
    };

    const drawCometTrail = (
      pts: [number, number][],
      idx: number,
      color: string,
      width: number,
      dashed: boolean,
      isPrimary: boolean
    ) => {
      // Base historical trace
      ctx.save();
      ctx.strokeStyle = color;
      ctx.globalAlpha = isPrimary ? 0.55 : 0.34;
      ctx.lineWidth = isPrimary ? width * 0.85 : width * 0.65;
      ctx.lineCap = "round";
      if (dashed) ctx.setLineDash([5, 4]);
      ctx.beginPath();
      for (let i = 0; i <= idx; i++) {
        const [px, py] = toPx(pts[i][0], pts[i][1]);
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();
      ctx.setLineDash([]);

      // Luminous tapered comet tail for the primary drop
      if (isPrimary && idx >= 1) {
        const tailLen = Math.min(idx, 18);
        const startIdx = idx - tailLen;
        ctx.shadowColor = color;
        ctx.shadowBlur = 9;
        for (let i = startIdx; i < idx; i++) {
          const frac = (i - startIdx + 1) / tailLen;
          const [x1, y1] = toPx(pts[i][0], pts[i][1]);
          const [x2, y2] = toPx(pts[i + 1][0], pts[i + 1][1]);
          ctx.strokeStyle = color;
          ctx.globalAlpha = 0.2 + 0.8 * frac * frac;
          ctx.lineWidth = 1.2 + width * 1.15 * frac;
          ctx.beginPath();
          ctx.moveTo(x1, y1);
          ctx.lineTo(x2, y2);
          ctx.stroke();
        }
      }
      ctx.restore();
    };

    const drawCometBall = (pt: [number, number], color: string, r: number, isPrimary: boolean) => {
      const [bx, by] = toPx(pt[0], pt[1]);
      ctx.save();
      if (isPrimary) {
        const aura = ctx.createRadialGradient(bx, by, r * 0.4, bx, by, r * 2.5);
        aura.addColorStop(0, color);
        aura.addColorStop(1, "rgba(0,0,0,0)");
        ctx.globalAlpha = 0.34;
        ctx.fillStyle = aura;
        ctx.beginPath();
        ctx.arc(bx, by, r * 2.5, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = isPrimary ? 1 : 0.62;
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(bx, by, isPrimary ? r : r * 0.72, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = pal.bg;
      ctx.lineWidth = isPrimary ? 2 : 1.3;
      ctx.stroke();
      if (isPrimary) {
        ctx.fillStyle = "rgba(255,255,255,0.72)";
        ctx.beginPath();
        ctx.arc(bx - r * 0.28, by - r * 0.28, r * 0.28, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    };

    const drawHoverProbe = () => {
      const h = hoverStateRef.current;
      if (!h.pt || !h.curv) return;
      const [hx, hy] = toPx(h.pt[0], h.pt[1]);
      const c = h.curv;

      ctx.save();
      // Principal curvature axes v1 & v2 (emerald = positive curvature, vermilion = negative curvature)
      const drawEigenAxis = (vec: [number, number], lam: number) => {
        if (Math.abs(lam) < 1e-3) return;
        const len = Math.min(34, 12 + Math.log1p(Math.abs(lam)) * 10);
        const col = lam > 0 ? pal.emerald : pal.vermilion;
        ctx.strokeStyle = col;
        ctx.globalAlpha = 0.75;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(hx - vec[0] * len, hy - vec[1] * len);
        ctx.lineTo(hx + vec[0] * len, hy + vec[1] * len);
        ctx.stroke();
      };
      drawEigenAxis(c.eigenvectors[0], c.eigenvalues[0]);
      drawEigenAxis(c.eigenvectors[1], c.eigenvalues[1]);

      // Local steepest-descent arrow (-∇f)
      if (c.gradNorm > 0.02) {
        const gLen = Math.min(36, 10 + Math.log1p(c.gradNorm) * 14);
        const ux = -c.gradient[0] / c.gradNorm;
        const uy = -c.gradient[1] / c.gradNorm;
        const ex = hx + ux * gLen;
        const ey = hy + uy * gLen;
        const ang = Math.atan2(ey - hy, ex - hx);
        ctx.strokeStyle = pal.cobalt;
        ctx.fillStyle = pal.cobalt;
        ctx.globalAlpha = 0.92;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(hx, hy);
        ctx.lineTo(ex, ey);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(ex, ey);
        ctx.lineTo(ex - 7 * Math.cos(ang - 0.45), ey - 7 * Math.sin(ang - 0.45));
        ctx.lineTo(ex - 7 * Math.cos(ang + 0.45), ey - 7 * Math.sin(ang + 0.45));
        ctx.closePath();
        ctx.fill();
      }

      // Precision reticle circle
      ctx.globalAlpha = 0.9;
      ctx.strokeStyle = pal.ink;
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.arc(hx, hy, 7, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    };

    const renderFrame = () => {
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

      // Drop markers (numbered D1..D4 when multi-drop comparison is active)
      allTrajectories.forEach((tr, dIdx) => {
        const [sx, sy] = toPx(tr.start[0], tr.start[1]);
        const isLast = dIdx === allTrajectories.length - 1;
        ctx.save();
        ctx.fillStyle = isLast ? pal.ink : pal.inkSoft;
        ctx.globalAlpha = isLast ? 1 : 0.72;
        ctx.beginPath();
        ctx.arc(sx, sy, isLast ? 5.5 : 4.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = pal.bg;
        ctx.lineWidth = 1.6;
        ctx.stroke();
        ctx.restore();
        const pinLabel = allTrajectories.length > 1 ? `DROP #${dIdx + 1}` : "DROP";
        drawPin(pinLabel, sx, sy - 17, isLast ? pal.ink : pal.inkSoft);
      });

      if (revealed) {
        const idx = Math.min(STEPS, currentStepRef.current);

        // Render older comparison drops first (full completed paths), then animate primary newest drop
        allTrajectories.forEach((tr, dIdx) => {
          const isPrimary = dIdx === allTrajectories.length - 1;
          const stepForDrop = isPrimary ? idx : STEPS;

          drawCometTrail(tr.van, stepForDrop, pal.vermilion, 2.4, true, isPrimary);
          drawCometTrail(tr.adam, stepForDrop, pal.emerald, 2.7, false, isPrimary);
          drawCometTrail(tr.mom, stepForDrop, pal.cobalt, 3.0, false, isPrimary);

          drawCometBall(tr.van[stepForDrop], pal.vermilion, 6.6, isPrimary);
          drawCometBall(tr.adam[stepForDrop], pal.emerald, 7.0, isPrimary);
          drawCometBall(tr.mom[stepForDrop], pal.cobalt, 7.6, isPrimary);
        });

        // Top-Left compact live loss telemetry bar
        if (activeTraj) {
          const lossVan = activeTraj.lossVan[idx];
          const lossMom = activeTraj.lossMom[idx];
          const lossAdam = activeTraj.lossAdam[idx];

          ctx.fillStyle = pal.hudBg;
          ctx.strokeStyle = pal.hudBorder;
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.roundRect(12, 12, 396, 28, 7);
          ctx.fill();
          ctx.stroke();

          ctx.font = "600 10.5px 'IBM Plex Mono', monospace";
          ctx.fillStyle = pal.ink;
          ctx.fillText(`t=${idx}/${STEPS}`, 22, 30);
          ctx.fillStyle = pal.vermilion;
          ctx.fillText(`SGD ${lossVan.toFixed(2)}`, 84, 30);
          ctx.fillStyle = pal.cobalt;
          ctx.fillText(`Mom ${lossMom.toFixed(2)}`, 184, 30);
          ctx.fillStyle = pal.emerald;
          ctx.fillText(`Adam ${lossAdam.toFixed(2)}`, 288, 30);
        }
      }

      drawHoverProbe();

      if (revealed && currentStepRef.current < STEPS) {
        const now = performance.now();
        if (now - lastStepTimeRef.current >= 16) {
          lastStepTimeRef.current = now;
          currentStepRef.current += 1;
          if (currentStepRef.current % 2 === 0 || currentStepRef.current === STEPS) {
            setDisplayStep(currentStepRef.current);
          }
        }
        animId = requestAnimationFrame(renderFrame);
      }
    };

    renderFrame();
    return () => cancelAnimationFrame(animId);
  }, [contourBitmap, allTrajectories, activeTraj, revealed, simTick, presetId, theme, hoverPt]);

  // Embedded 3-Curve Loss-vs-Step SVG Sparkline coordinates
  const sparkline = useMemo(() => {
    if (!activeTraj) return null;
    const sw = 196;
    const sh = 52;
    const padL = 6;
    const padR = 6;
    const padT = 6;
    const padB = 6;
    const allVals = [...activeTraj.lossVan, ...activeTraj.lossMom, ...activeTraj.lossAdam].filter(Number.isFinite);
    const minL = Math.min(...allVals);
    const maxL = Math.max(...allVals);
    const span = Math.max(0.08, maxL - minL);
    const limit = Math.max(1, Math.min(STEPS, displayStep));

    const toPts = (arr: number[]) =>
      arr
        .slice(0, limit + 1)
        .map((v, i) => {
          const px = padL + (i / STEPS) * (sw - padL - padR);
          const py = padT + (1 - (v - minL) / span) * (sh - padT - padB);
          return `${px.toFixed(1)},${py.toFixed(1)}`;
        })
        .join(" ");

    return {
      sw,
      sh,
      minL,
      maxL,
      vanPts: toPts(activeTraj.lossVan),
      momPts: toPts(activeTraj.lossMom),
      adamPts: toPts(activeTraj.lossAdam),
    };
  }, [activeTraj, displayStep]);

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
        {/* Live Cursor Analytical 2x2 Hessian & Curvature HUD (Top-Right) */}
        <div
          className="hessian-hud pointer-none"
          style={{ borderLeftColor: classColorVar(curvature.classification) }}
        >
          <div className="hessian-head">
            <span className="hessian-tag">{hoverPt ? "CURSOR PROBE" : "DROP PROBE"}</span>
            <span className="hessian-class" style={{ color: classColorVar(curvature.classification) }}>
              {curvature.classification}
            </span>
          </div>
          <div className="hessian-row">
            <span>
              ({curvature.x.toFixed(2)}, {curvature.y.toFixed(2)})
            </span>
            <span>f={curvature.value.toFixed(2)}</span>
            <span>‖∇f‖={curvature.gradNorm.toFixed(2)}</span>
          </div>
          <div className="hessian-row">
            <span>λ₁={curvature.eigenvalues[0].toFixed(2)}</span>
            <span>λ₂={curvature.eigenvalues[1].toFixed(2)}</span>
            <span>κ={formatKappa(curvature.conditionNumber)}</span>
          </div>
          <div className="hessian-foot">
            <span>
              η_max=2/L:{" "}
              <strong>{Number.isFinite(curvature.maxStableLr) ? curvature.maxStableLr.toFixed(2) : "∞"}</strong>
            </span>
            {curvature.isNearStationary && <span style={{ color: "var(--brass)" }}>∇f≈0</span>}
          </div>
        </div>

        {/* Bottom-Left Optimizer Legend */}
        <div className="hud-float bottom-left pointer-none" style={{ gap: 11 }}>
          <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
            <span className="swatch" style={{ background: "var(--vermilion)" }} /> SGD
          </span>
          <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
            <span className="swatch" style={{ background: "var(--cobalt)" }} /> Momentum
          </span>
          <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
            <span className="swatch" style={{ background: "var(--emerald)" }} /> Adam
          </span>
          {drops.length > 1 && (
            <span style={{ color: "var(--brass)" }}>· {drops.length} drops</span>
          )}
        </div>

        {/* Bottom-Right Embedded Compact 3-Curve Loss-vs-Step SVG Sparkline HUD (or Drop Hint) */}
        {revealed && sparkline ? (
          <div className="sparkline-hud pointer-none" aria-label="Loss versus step chart">
            <div className="sparkline-head">
              <span>LOSS vs STEP</span>
              <span>
                [{sparkline.minL.toFixed(1)}..{sparkline.maxL.toFixed(1)}]
              </span>
            </div>
            <svg viewBox={`0 0 ${sparkline.sw} ${sparkline.sh}`} width={sparkline.sw} height={sparkline.sh}>
              <line
                x1={6}
                y1={sparkline.sh - 6}
                x2={sparkline.sw - 6}
                y2={sparkline.sh - 6}
                stroke="var(--border-strong)"
                strokeWidth="1"
              />
              <polyline
                fill="none"
                stroke="var(--vermilion)"
                strokeWidth="1.7"
                strokeDasharray="3 2"
                points={sparkline.vanPts}
              />
              <polyline
                fill="none"
                stroke="var(--emerald)"
                strokeWidth="1.9"
                points={sparkline.adamPts}
              />
              <polyline
                fill="none"
                stroke="var(--cobalt)"
                strokeWidth="2.1"
                points={sparkline.momPts}
              />
            </svg>
          </div>
        ) : (
          <div className="hud-float bottom-right pointer-none">Click contour to drop &amp; compare</div>
        )}

        <canvas
          ref={canvasRef}
          onClick={handleCanvasClick}
          onPointerMove={handlePointerMove}
          onPointerLeave={() => setHoverPt(null)}
          style={{ aspectRatio: `${W} / ${H}`, minHeight: 420 }}
        />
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

        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
          {onShareProblem && (
            <button
              className={`btn btn-sm btn-ghost share-btn ${shareCopied ? "copied" : ""}`}
              onClick={() =>
                onShareProblem({
                  plate: "gradient",
                  gradient: { presetId, formula: activeFormula, lr, beta, drop: primaryDrop },
                })
              }
              title="Copy shareable teacher problem link"
            >
              {shareCopied ? <Check size={12} /> : <Link2 size={12} />}
              {shareCopied ? "Copied" : "Share"}
            </button>
          )}
          {drops.length > 1 && (
            <button className="btn btn-sm btn-ghost" onClick={handleResetDrops} title="Clear comparison drops">
              <Trash2 size={12} /> Clear ({drops.length})
            </button>
          )}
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
