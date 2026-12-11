import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Play, RotateCcw, Timer } from "lucide-react";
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

interface Pt {
  x: number;
  y: number;
}

interface DivergenceAnalysis {
  rmsPx: number;
  maxPx: number;
  errorPct: number;
  exitDeg: number;
  arcLen: number;
  aligned: boolean;
  archetypeLabel: string;
  misconceptionId: string | null;
  sampledDrawn: Pt[];
  sampledTrue: Pt[];
}

interface RK4State {
  x: number;
  y: number;
  vx: number;
  vy: number;
}

const W = 780;
const H = 440;
const CX = 216;
const CY = 266;

/** Real 4th-Order Runge-Kutta integrator for tethered centripetal orbit and free Newtonian flight (F_net = 0). */
function stepRK4(state: RK4State, dt: number, tethered: boolean, cx: number, cy: number, radius: number): RK4State {
  const accel = (s: RK4State): [number, number] => {
    if (!tethered) return [0, 0];
    const dx = s.x - cx;
    const dy = s.y - cy;
    const r = Math.hypot(dx, dy) || 1;
    const speedSq = s.vx * s.vx + s.vy * s.vy;
    const radialErr = r - radius;
    const vr = (s.vx * dx + s.vy * dy) / r;
    const aMag = speedSq / r + 14.0 * radialErr + 4.5 * vr;
    return [-(dx / r) * aMag, -(dy / r) * aMag];
  };

  const deriv = (s: RK4State): RK4State => {
    const [ax, ay] = accel(s);
    return { x: s.vx, y: s.vy, vx: ax, vy: ay };
  };

  const k1 = deriv(state);
  const k2 = deriv({
    x: state.x + 0.5 * dt * k1.x,
    y: state.y + 0.5 * dt * k1.y,
    vx: state.vx + 0.5 * dt * k1.vx,
    vy: state.vy + 0.5 * dt * k1.vy,
  });
  const k3 = deriv({
    x: state.x + 0.5 * dt * k2.x,
    y: state.y + 0.5 * dt * k2.y,
    vx: state.vx + 0.5 * dt * k2.vx,
    vy: state.vy + 0.5 * dt * k2.vy,
  });
  const k4 = deriv({
    x: state.x + dt * k3.x,
    y: state.y + dt * k3.y,
    vx: state.vx + dt * k3.vx,
    vy: state.vy + dt * k3.vy,
  });

  return {
    x: state.x + (dt / 6) * (k1.x + 2 * k2.x + 2 * k3.x + k4.x),
    y: state.y + (dt / 6) * (k1.y + 2 * k2.y + 2 * k3.y + k4.y),
    vx: state.vx + (dt / 6) * (k1.vx + 2 * k2.vx + 2 * k3.vx + k4.vx),
    vy: state.vy + (dt / 6) * (k1.vy + 2 * k2.vy + 2 * k3.vy + k4.vy),
  };
}

function resamplePolyline(pts: Pt[], count: number): { samples: Pt[]; totalLen: number } {
  if (pts.length < 2) return { samples: [], totalLen: 0 };
  const cumLen: number[] = [0];
  for (let i = 1; i < pts.length; i++) {
    cumLen.push(cumLen[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y));
  }
  const totalLen = cumLen[cumLen.length - 1];
  if (totalLen < 4) return { samples: [], totalLen: 0 };

  const samples: Pt[] = [];
  let seg = 0;
  for (let k = 0; k < count; k++) {
    const target = (k / (count - 1)) * totalLen;
    while (seg < cumLen.length - 2 && cumLen[seg + 1] < target) {
      seg++;
    }
    const segLen = cumLen[seg + 1] - cumLen[seg] || 1;
    const t = Math.max(0, Math.min(1, (target - cumLen[seg]) / segLen));
    samples.push({
      x: pts[seg].x + (pts[seg + 1].x - pts[seg].x) * t,
      y: pts[seg].y + (pts[seg + 1].y - pts[seg].y) * t,
    });
  }
  return { samples, totalLen };
}

function analyzeSketch(rawPts: Pt[], rx: number, ry: number, radius: number): DivergenceAnalysis | null {
  if (rawPts.length < 3) return null;
  const M = 44;
  const { samples: drawn, totalLen } = resamplePolyline(rawPts, M);
  if (drawn.length < M || totalLen < 28) return null;

  const compareLen = Math.min(totalLen, W - rx - 34);
  const sampledTrue: Pt[] = [];
  let sumSq = 0;
  let maxPx = 0;
  let sumDy = 0;

  for (let i = 0; i < M; i++) {
    const frac = i / (M - 1);
    const tx = rx + frac * compareLen;
    const ty = ry;
    sampledTrue.push({ x: tx, y: ty });
    const d = Math.hypot(drawn[i].x - tx, drawn[i].y - ty);
    sumSq += d * d;
    if (d > maxPx) maxPx = d;
    sumDy += drawn[i].y - ry;
  }

  const rmsPx = Math.sqrt(sumSq / M);
  const errorPct = Math.min(150, (rmsPx / radius) * 100);
  const meanDy = sumDy / M;

  const pStart = drawn[0];
  const pEarly = drawn[Math.min(M - 1, 10)];
  const pMid = drawn[Math.floor(M / 2)];
  const pEnd = drawn[M - 1];

  const exitDeg = (Math.atan2(pEarly.y - pStart.y, pEarly.x - pStart.x) * 180) / Math.PI;
  const endDy = pEnd.y - ry;
  const midDy = pMid.y - ry;

  const goesForward = pEnd.x - rx > radius * 0.3;
  const aligned =
    goesForward && rmsPx / radius <= 0.19 && Math.abs(exitDeg) <= 15 && Math.abs(meanDy / radius) <= 0.13;

  let archetypeLabel = "Newtonian Alignment";
  let misconceptionId: string | null = null;

  if (!aligned) {
    if (meanDy < -0.18 * radius || exitDeg < -26) {
      archetypeLabel = "Centrifugal Radial Fling";
      misconceptionId = "radial-flinging";
    } else if (exitDeg > 46 && pEnd.x - rx < radius * 0.9) {
      archetypeLabel = "Straight-Down Reset";
      misconceptionId = "straight-down-drop";
    } else if (endDy > 0.55 * radius || (endDy > 0.25 * radius && endDy > midDy * 1.9)) {
      archetypeLabel = "Medieval Impetus Carry-Over";
      misconceptionId = "curvilinear-impetus";
    } else if (meanDy > 0.09 * radius || endDy > 0.17 * radius) {
      archetypeLabel = "Curved Momentum Decay";
      misconceptionId = "curvilinear-impetus";
    } else {
      archetypeLabel = "Non-Tangential Drift";
      misconceptionId = "curvilinear-impetus";
    }
  }

  return {
    rmsPx,
    maxPx,
    errorPct,
    exitDeg,
    arcLen: totalLen,
    aligned,
    archetypeLabel,
    misconceptionId,
    sampledDrawn: drawn,
    sampledTrue,
  };
}

function buildArchetypeSketch(
  kind: "impetus" | "decay" | "tangent" | "radial" | "drop",
  cx: number,
  cy: number,
  radius: number
): Pt[] {
  const rx = cx;
  const ry = cy - radius;
  const pts: Pt[] = [];
  const N = 40;
  for (let i = 0; i <= N; i++) {
    const s = i / N;
    if (kind === "tangent") {
      pts.push({ x: rx + s * 440, y: ry });
    } else if (kind === "impetus") {
      const a = -Math.PI / 2 + s * 1.52;
      const rGrow = radius + s * 135;
      pts.push({ x: cx + Math.cos(a) * rGrow, y: cy + Math.sin(a) * rGrow });
    } else if (kind === "decay") {
      const x = rx + s * 420;
      const y = ry + 84 * (1 - Math.exp(-2.8 * s)) * s;
      pts.push({ x, y });
    } else if (kind === "radial") {
      pts.push({ x: rx + s * 46, y: Math.max(24, ry - s * 104) });
    } else {
      pts.push({ x: rx + s * 28, y: ry + s * 195 });
    }
  }
  return pts;
}

export const ImpetusLab: React.FC<Props> = ({ onPredictCommit, hasCommitted, confidence, theme }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [radius, setRadius] = useState<number>(126);
  const [speedMul, setSpeedMul] = useState<number>(1.0);
  const [slowMo, setSlowMo] = useState<boolean>(false);

  const [sketchPts, setSketchPts] = useState<Pt[]>([]);
  const [isDrawing, setIsDrawing] = useState<boolean>(false);
  const [running, setRunning] = useState<boolean>(false);
  const [simKey, setSimKey] = useState<number>(0);
  const [revealed, setRevealed] = useState<boolean>(false);

  const rx = CX;
  const ry = CY - radius;

  const analysis = useMemo(() => analyzeSketch(sketchPts, rx, ry, radius), [sketchPts, rx, ry, radius]);

  const toCanvasCoords = useCallback((clientX: number, clientY: number): Pt | null => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    return {
      x: Math.max(10, Math.min(W - 10, ((clientX - rect.left) / rect.width) * W)),
      y: Math.max(10, Math.min(H - 10, ((clientY - rect.top) / rect.height) * H)),
    };
  }, []);

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const pt = toCanvasCoords(e.clientX, e.clientY);
    if (!pt) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setIsDrawing(true);
    setRunning(false);
    setRevealed(false);
    const distFromGate = Math.hypot(pt.x - rx, pt.y - ry);
    setSketchPts(distFromGate < 16 ? [{ x: rx, y: ry }] : [{ x: rx, y: ry }, pt]);
    soundEngine.playDetent();
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawing) return;
    const pt = toCanvasCoords(e.clientX, e.clientY);
    if (!pt) return;
    setSketchPts((prev) => {
      const last = prev[prev.length - 1];
      if (!last || Math.hypot(pt.x - last.x, pt.y - last.y) >= 4.5) {
        return [...prev, pt];
      }
      return prev;
    });
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawing) return;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    setIsDrawing(false);
    soundEngine.playInkLift();
  };

  const loadArchetype = (kind: "impetus" | "decay" | "tangent" | "radial" | "drop") => {
    soundEngine.playDetent(true);
    setRunning(false);
    setRevealed(false);
    setSketchPts(buildArchetypeSketch(kind, CX, CY, radius));
  };

  const handleReset = () => {
    soundEngine.playDetent(true);
    setSketchPts([]);
    setRunning(false);
    setRevealed(false);
  };

  const handleReleaseAndCompare = () => {
    if (!analysis) return;
    setRevealed(true);
    setRunning(true);
    setSimKey((k) => k + 1);
    soundEngine.playPluck(3, false);

    onPredictCommit(analysis.aligned, confidence, analysis.misconceptionId, {
      label: analysis.archetypeLabel,
      summary: `RMS ${analysis.rmsPx.toFixed(1)} px (${analysis.errorPct.toFixed(0)}% R) · Exit ${
        analysis.exitDeg >= 0 ? "+" : ""
      }${analysis.exitDeg.toFixed(1)}°`,
      divergencePx: Number(analysis.rmsPx.toFixed(1)),
      divergencePct: Number(analysis.errorPct.toFixed(1)),
      predictedValue: analysis.archetypeLabel,
      groundTruthValue: "Newtonian Tangent (0.0°)",
    });
  };

  const rk4Simulation = useMemo(() => {
    const v0 = 225 * speedMul;
    const dt = 1 / 120;
    const omega = v0 / radius;
    const preAngleSpan = Math.PI * 1.16;
    const preSteps = Math.max(44, Math.round(preAngleSpan / (omega * dt)));

    const startAngle = -Math.PI / 2 - preAngleSpan;
    let state: RK4State = {
      x: CX + Math.cos(startAngle) * radius,
      y: CY + Math.sin(startAngle) * radius,
      vx: -Math.sin(startAngle) * v0,
      vy: Math.cos(startAngle) * v0,
    };

    const preTrail: RK4State[] = [state];
    for (let i = 0; i < preSteps; i++) {
      state = stepRK4(state, dt, true, CX, CY, radius);
      preTrail.push(state);
    }

    let freeState: RK4State = { x: rx, y: ry, vx: v0, vy: 0 };
    const postTrail: RK4State[] = [freeState];
    const targetDist = W - rx - 44;
    const postSteps = Math.max(44, Math.round(targetDist / (v0 * dt)));
    for (let i = 0; i < postSteps; i++) {
      freeState = stepRK4(freeState, dt, false, CX, CY, radius);
      postTrail.push(freeState);
    }

    return { preTrail, postTrail, v0 };
  }, [radius, speedMul, rx, ry]);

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

    const { preTrail, postTrail } = rk4Simulation;
    let animId = 0;
    let frameCursor = 0;
    let snapped = false;
    const sparks: { x: number; y: number; vx: number; vy: number; life: number }[] = [];

    const drawArrow = (x1: number, y1: number, x2: number, y2: number, color: string, width = 2.2) => {
      const ang = Math.atan2(y2 - y1, x2 - x1);
      ctx.save();
      ctx.strokeStyle = color;
      ctx.fillStyle = color;
      ctx.lineWidth = width;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(x2, y2);
      ctx.lineTo(x2 - 9 * Math.cos(ang - 0.4), y2 - 9 * Math.sin(ang - 0.4));
      ctx.lineTo(x2 - 9 * Math.cos(ang + 0.4), y2 - 9 * Math.sin(ang + 0.4));
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    };

    const drawLabelPill = (text: string, x: number, y: number, color: string) => {
      ctx.save();
      ctx.font = "700 11px 'IBM Plex Mono', monospace";
      const tw = ctx.measureText(text).width;
      const padX = 8;
      const h = 21;
      const clampedX = Math.max(12, Math.min(W - tw - padX * 2 - 12, x));
      const clampedY = Math.max(24, Math.min(H - 12, y));
      ctx.fillStyle = pal.hudBg;
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.roundRect(clampedX, clampedY - 14, tw + padX * 2, h, 5);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = color;
      ctx.fillText(text, clampedX + padX, clampedY);
      ctx.restore();
    };

    const drawScene = (cursor: number) => {
      ctx.fillStyle = pal.bg;
      ctx.fillRect(0, 0, W, H);

      // Subtle archival drafting grid
      ctx.lineWidth = 1;
      for (let x = 28; x < W; x += 28) {
        ctx.strokeStyle = x % 112 === 0 ? pal.gridMajor : pal.gridMinor;
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, H);
        ctx.stroke();
      }
      for (let y = 28; y < H; y += 28) {
        ctx.strokeStyle = y % 112 === 0 ? pal.gridMajor : pal.gridMinor;
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(W, y);
        ctx.stroke();
      }

      // Compass orbit circle + fine degree ticks
      ctx.save();
      ctx.strokeStyle = pal.inkMuted;
      ctx.globalAlpha = 0.36;
      ctx.lineWidth = 1.4;
      ctx.setLineDash([5, 5]);
      ctx.beginPath();
      ctx.arc(CX, CY, radius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      for (let deg = 0; deg < 360; deg += 15) {
        const a = (deg * Math.PI) / 180;
        const tickLen = deg % 90 === 0 ? 6 : 3;
        ctx.beginPath();
        ctx.moveTo(CX + Math.cos(a) * (radius - tickLen), CY + Math.sin(a) * (radius - tickLen));
        ctx.lineTo(CX + Math.cos(a) * (radius + tickLen), CY + Math.sin(a) * (radius + tickLen));
        ctx.stroke();
      }
      ctx.restore();

      // Subtle clockwise motion arc hint
      ctx.save();
      ctx.strokeStyle = pal.brass;
      ctx.globalAlpha = 0.55;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(CX, CY, radius + 18, -Math.PI * 0.88, -Math.PI * 0.6);
      ctx.stroke();
      const arrowAng = -Math.PI * 0.6;
      const ax = CX + Math.cos(arrowAng) * (radius + 18);
      const ay = CY + Math.sin(arrowAng) * (radius + 18);
      const tAng = arrowAng + Math.PI / 2;
      ctx.fillStyle = pal.brass;
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.lineTo(ax - 7 * Math.cos(tAng - 0.45), ay - 7 * Math.sin(tAng - 0.45));
      ctx.lineTo(ax - 7 * Math.cos(tAng + 0.45), ay - 7 * Math.sin(tAng + 0.45));
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      // Brass Pivot Hub
      ctx.save();
      ctx.fillStyle = pal.brassSoft;
      ctx.beginPath();
      ctx.arc(CX, CY, 14, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = pal.brass;
      ctx.lineWidth = 1.4;
      ctx.stroke();
      ctx.fillStyle = pal.brass;
      ctx.beginPath();
      ctx.arc(CX, CY, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      ctx.fillStyle = pal.inkMuted;
      ctx.font = "600 10px 'IBM Plex Mono', monospace";
      ctx.textAlign = "center";
      ctx.fillText("PIVOT", CX, CY + 27);
      ctx.textAlign = "left";

      // Release Gate at 12-o'clock
      ctx.save();
      if (sketchPts.length < 3 && !revealed) {
        ctx.fillStyle = pal.vermilionSoft;
        ctx.beginPath();
        ctx.arc(rx, ry, 20, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = pal.brassSoft;
      ctx.beginPath();
      ctx.arc(rx, ry, 11, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = pal.brass;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(rx, ry, 6.5, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = pal.brass;
      ctx.beginPath();
      ctx.arc(rx, ry, 2.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      ctx.fillStyle = pal.brass;
      ctx.font = "700 10px 'IBM Plex Mono', monospace";
      ctx.fillText("RELEASE POINT (T → 0)", rx - 146, ry - 18);

      // Refined On-Canvas Visual Callout inviting drawing directly on parchment
      if (sketchPts.length < 3 && !revealed) {
        ctx.save();
        // Delicate leader arc hinting you can draw freely from the release gate
        ctx.strokeStyle = pal.vermilion;
        ctx.globalAlpha = 0.45;
        ctx.lineWidth = 1.6;
        ctx.setLineDash([4, 6]);
        ctx.beginPath();
        ctx.moveTo(rx + 18, ry);
        ctx.quadraticCurveTo(rx + 96, ry - 4, CX + radius + 34, ry + 34);
        ctx.stroke();
        ctx.restore();

        // Editorial serif on-canvas callout pill positioned cleanly outside the orbit circle
        const line1 = "Drag anywhere from the release point";
        const line2 = "to sketch your predicted path";
        ctx.save();
        ctx.font = "500 15.5px 'Newsreader', Georgia, serif";
        const textW = Math.max(ctx.measureText(line1).width, ctx.measureText(line2).width);
        const boxW = Math.ceil(textW) + 34;
        const boxH = 58;
        const calloutX = Math.min(W - boxW - 22, CX + radius + 34);
        const calloutY = Math.max(54, ry + 14);

        ctx.fillStyle = pal.hudBg;
        ctx.strokeStyle = pal.vermilion;
        ctx.globalAlpha = 0.96;
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.roundRect(calloutX, calloutY, boxW, boxH, 9);
        ctx.fill();
        ctx.stroke();

        ctx.globalAlpha = 1;
        ctx.fillStyle = pal.ink;
        ctx.fillText(line1, calloutX + 17, calloutY + 24);
        ctx.fillStyle = pal.vermilion;
        ctx.font = "italic 500 15.5px 'Newsreader', Georgia, serif";
        ctx.fillText(line2, calloutX + 17, calloutY + 45);
        ctx.restore();
      }

      // Error ribbon shading & bridges once released
      if (revealed && analysis && !analysis.aligned) {
        const totalPre = preTrail.length - 1;
        const totalPost = postTrail.length - 1;
        if (cursor > totalPre) {
          const postIdx = Math.min(totalPost, Math.floor(cursor - totalPre));
          const postFrac = postIdx / totalPost;
          const visibleCount = Math.max(2, Math.floor(postFrac * analysis.sampledDrawn.length));

          // Translucent Distill-style divergence ribbon between drawn & Newtonian tangent
          ctx.save();
          ctx.fillStyle = pal.vermilion;
          ctx.globalAlpha = 0.085;
          ctx.beginPath();
          ctx.moveTo(analysis.sampledTrue[0].x, analysis.sampledTrue[0].y);
          for (let i = 1; i < visibleCount; i++) {
            ctx.lineTo(analysis.sampledTrue[i].x, analysis.sampledTrue[i].y);
          }
          for (let i = visibleCount - 1; i >= 0; i--) {
            ctx.lineTo(analysis.sampledDrawn[i].x, analysis.sampledDrawn[i].y);
          }
          ctx.closePath();
          ctx.fill();

          // Subtle error bridges
          ctx.strokeStyle = pal.vermilion;
          ctx.globalAlpha = 0.3;
          ctx.lineWidth = 1;
          for (let i = 4; i < visibleCount; i += 4) {
            const dp = analysis.sampledDrawn[i];
            const tp = analysis.sampledTrue[i];
            ctx.beginPath();
            ctx.moveTo(tp.x, tp.y);
            ctx.lineTo(dp.x, dp.y);
            ctx.stroke();
          }
          ctx.restore();
        }
      }

      // Student's Vermilion Sketched Curve
      if (sketchPts.length >= 2) {
        ctx.save();
        ctx.strokeStyle = pal.vermilion;
        ctx.lineWidth = 3;
        ctx.lineCap = "round";
        ctx.lineJoin = "round";
        ctx.setLineDash([8, 5]);
        ctx.beginPath();
        ctx.moveTo(sketchPts[0].x, sketchPts[0].y);
        for (let i = 1; i < sketchPts.length; i++) {
          ctx.lineTo(sketchPts[i].x, sketchPts[i].y);
        }
        ctx.stroke();
        ctx.setLineDash([]);

        const tip = sketchPts[sketchPts.length - 1];
        ctx.fillStyle = pal.vermilion;
        ctx.beginPath();
        ctx.arc(tip.x, tip.y, 4.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        // Bold direct-on-canvas annotation: "Your Sketch"
        const anchorPt = sketchPts[Math.min(sketchPts.length - 1, Math.floor(sketchPts.length * 0.72))];
        const yOff = anchorPt.y >= ry ? 24 : -14;
        drawLabelPill("Your Sketch", anchorPt.x - 16, anchorPt.y + yOff, pal.vermilion);
      }

      // Poised bob before release
      if (!revealed) {
        const poisedIdx = Math.floor(preTrail.length * 0.68);
        const s = preTrail[poisedIdx];

        ctx.strokeStyle = pal.inkSoft;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(CX, CY);
        ctx.lineTo(s.x, s.y);
        ctx.stroke();

        drawArrow(s.x, s.y, s.x + (CX - s.x) * 0.34, s.y + (CY - s.y) * 0.34, pal.brass, 2.2);
        const vNorm = Math.hypot(s.vx, s.vy) || 1;
        drawArrow(s.x, s.y, s.x + (s.vx / vNorm) * 52, s.y + (s.vy / vNorm) * 52, pal.cobalt, 2.4);

        ctx.fillStyle = pal.cobalt;
        ctx.beginPath();
        ctx.arc(s.x, s.y, 9.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = pal.bg;
        ctx.lineWidth = 2.2;
        ctx.stroke();
        return;
      }

      // Animated RK4 Replay
      const totalPre = preTrail.length - 1;
      const totalPost = postTrail.length - 1;

      if (cursor <= totalPre) {
        const idx = Math.min(totalPre, Math.floor(cursor));
        const s = preTrail[idx];

        ctx.save();
        ctx.strokeStyle = pal.cobalt;
        ctx.lineWidth = 2.8;
        ctx.globalAlpha = 0.42;
        ctx.beginPath();
        const startTrail = Math.max(0, idx - 38);
        for (let i = startTrail; i <= idx; i++) {
          if (i === startTrail) ctx.moveTo(preTrail[i].x, preTrail[i].y);
          else ctx.lineTo(preTrail[i].x, preTrail[i].y);
        }
        ctx.stroke();
        ctx.restore();

        ctx.strokeStyle = pal.ink;
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.moveTo(CX, CY);
        ctx.lineTo(s.x, s.y);
        ctx.stroke();

        drawArrow(s.x, s.y, s.x + (CX - s.x) * 0.35, s.y + (CY - s.y) * 0.35, pal.brass, 2.2);
        const vNorm = Math.hypot(s.vx, s.vy) || 1;
        drawArrow(s.x, s.y, s.x + (s.vx / vNorm) * 52, s.y + (s.vy / vNorm) * 52, pal.cobalt, 2.4);

        ctx.fillStyle = pal.cobalt;
        ctx.beginPath();
        ctx.arc(s.x, s.y, 9.5, 0, Math.PI * 2);
        ctx.fill();
      } else {
        if (!snapped && running) {
          snapped = true;
          soundEngine.playSnap();
          for (let i = 0; i < 16; i++) {
            const a = Math.random() * Math.PI * 2;
            const sp = 1.2 + Math.random() * 2.6;
            sparks.push({ x: rx, y: ry, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 1.0 });
          }
        }

        for (const sp of sparks) {
          sp.x += sp.vx;
          sp.y += sp.vy;
          sp.life = Math.max(0, sp.life - 0.04);
          if (sp.life > 0) {
            ctx.fillStyle = pal.brass;
            ctx.globalAlpha = sp.life;
            ctx.beginPath();
            ctx.arc(sp.x, sp.y, 2.4, 0, Math.PI * 2);
            ctx.fill();
            ctx.globalAlpha = 1;
          }
        }

        const postIdx = Math.min(totalPost, Math.floor(cursor - totalPre));
        const curr = postTrail[postIdx];
        const postFrac = postIdx / totalPost;

        // True Newtonian Tangent Cobalt Path
        ctx.save();
        ctx.strokeStyle = pal.cobalt;
        ctx.lineWidth = 3.5;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(rx, ry);
        for (let i = 1; i <= postIdx; i++) {
          ctx.lineTo(postTrail[i].x, postTrail[i].y);
        }
        ctx.stroke();
        ctx.restore();

        drawArrow(curr.x, curr.y, Math.min(W - 14, curr.x + 48), curr.y, pal.cobalt, 2.4);

        ctx.fillStyle = pal.cobalt;
        ctx.beginPath();
        ctx.arc(curr.x, curr.y, 9.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = pal.bg;
        ctx.lineWidth = 2.2;
        ctx.stroke();

        // Bold direct-on-canvas annotation: "Newtonian Tangent"
        if (postFrac > 0.32) {
          drawLabelPill("Newtonian Tangent (F = 0)", rx + 118, ry - 18, pal.cobalt);
        }
      }
    };

    const totalFrames = preTrail.length - 1 + (postTrail.length - 1);

    const tick = () => {
      if (running) {
        const stepRate = slowMo ? 0.85 : 2.5;
        frameCursor += stepRate;
        if (frameCursor >= totalFrames) {
          frameCursor = totalFrames;
          drawScene(frameCursor);
          setRunning(false);
          if (analysis && !analysis.aligned) {
            soundEngine.playConflict();
          } else if (analysis && analysis.aligned) {
            soundEngine.playChime();
          }
          return;
        }
        drawScene(frameCursor);
        animId = requestAnimationFrame(tick);
      } else {
        drawScene(revealed ? totalFrames : 0);
      }
    };

    tick();
    return () => cancelAnimationFrame(animId);
  }, [sketchPts, revealed, running, slowMo, simKey, rk4Simulation, radius, speedMul, rx, ry, analysis, theme]);

  return (
    <>
      {/* Commanding 2x Retina Interactive Canvas */}
      <div className="canvas-stage" style={{ cursor: "crosshair" }}>
        {/* Top-Left Floating Precision Telemetry Pill */}
        <div className="hud-float top-left pointer-none">
          <span style={{ color: "var(--brass)" }}>PLATE I · RK4</span>
          <span>v₀ {speedMul.toFixed(1)}×</span>
          <span>R {radius}px</span>
        </div>

        {/* Floating RMS Divergence Badge right on the chart once released */}
        {revealed && analysis && (
          <div className={`rms-badge ${analysis.aligned ? "aligned" : ""}`}>
            <div className="rms-badge-label">RMS Divergence</div>
            <div className="rms-badge-value">
              {analysis.rmsPx.toFixed(1)} px{" "}
              <span style={{ fontSize: 11.5, fontWeight: 600 }}>({analysis.errorPct.toFixed(0)}% R)</span>
            </div>
            <div className="rms-badge-meta">
              Exit {analysis.exitDeg >= 0 ? "+" : ""}
              {analysis.exitDeg.toFixed(1)}° · {analysis.archetypeLabel}
            </div>
          </div>
        )}

        {/* Bottom-Left Floating Minimal Legend */}
        <div className="hud-float bottom-left pointer-none" style={{ gap: 12 }}>
          <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
            <span className="swatch" style={{ background: "var(--vermilion)" }} /> Your Sketch
          </span>
          <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
            <span className="swatch" style={{ background: "var(--cobalt)" }} /> Newtonian Tangent
          </span>
          <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
            <span className="swatch" style={{ background: "var(--brass)" }} /> Tension F_c
          </span>
        </div>

        <canvas
          ref={canvasRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          style={{ aspectRatio: `${W} / ${H}`, minHeight: 440 }}
        />
      </div>

      {/* Sleek Precision HUD Control Dock */}
      <div className="bench-dock">
        <div className="inline-controls">
          <label className="micro-slider">
            <span>v₀</span>
            <input
              type="range"
              min={0.6}
              max={1.8}
              step={0.1}
              value={speedMul}
              onChange={(e) => {
                soundEngine.playDetent();
                setSpeedMul(Number(e.target.value));
              }}
            />
            <strong>{speedMul.toFixed(1)}×</strong>
          </label>

          <label className="micro-slider">
            <span>R</span>
            <input
              type="range"
              min={88}
              max={142}
              step={2}
              value={radius}
              onChange={(e) => {
                soundEngine.playDetent();
                setRadius(Number(e.target.value));
                setSketchPts([]);
                setRevealed(false);
                setRunning(false);
              }}
            />
            <strong>{radius}px</strong>
          </label>

          <button
            className={`btn-toggle-pill ${slowMo ? "active" : ""}`}
            onClick={() => {
              soundEngine.playDetent();
              setSlowMo((s) => !s);
            }}
          >
            <Timer size={12} /> 0.35× Slow-Mo
          </button>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <button
            className="btn btn-sm btn-ghost"
            onClick={handleReset}
            disabled={sketchPts.length === 0 && !revealed}
          >
            <RotateCcw size={13} /> Reset
          </button>

          <button
            className="btn btn-primary"
            disabled={!analysis}
            onClick={handleReleaseAndCompare}
          >
            <Play size={14} /> {hasCommitted && revealed ? "Replay & Compare" : "Release & Compare"}
          </button>
        </div>
      </div>

      {/* Whisper-Quiet Quick Sketch Archetypes (Keyboard / Trackpad Accessibility) */}
      <div className="bench-subdock" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
        <span className="mono" style={{ fontSize: 10.5, color: "var(--ink-muted)", textTransform: "uppercase", letterSpacing: "0.05em" }}>
          Quick sketch:
        </span>
        <div className="preset-strip">
          <button className="preset-btn quiet" onClick={() => loadArchetype("impetus")}>
            Curved Impetus
          </button>
          <button className="preset-btn quiet" onClick={() => loadArchetype("decay")}>
            Curved Decay
          </button>
          <button className="preset-btn quiet" onClick={() => loadArchetype("tangent")}>
            Straight Tangent
          </button>
          <button className="preset-btn quiet" onClick={() => loadArchetype("radial")}>
            Radial Fling
          </button>
          <button className="preset-btn quiet" onClick={() => loadArchetype("drop")}>
            Straight-Down Drop
          </button>
        </div>
      </div>
    </>
  );
};
