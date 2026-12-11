import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Eraser, PenTool, Play, RotateCcw, Sliders } from "lucide-react";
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
  perNote: string;
  sampledDrawn: Pt[];
  sampledTrue: Pt[];
}

interface RK4State {
  x: number;
  y: number;
  vx: number;
  vy: number;
}

const W = 600;
const H = 350;
const CX = 178;
const CY = 222;

/** Real 4th-Order Runge-Kutta integrator for tethered centripetal orbit (F_c) and free Newtonian flight (F_net = 0). */
function stepRK4(state: RK4State, dt: number, tethered: boolean, cx: number, cy: number, radius: number): RK4State {
  const accel = (s: RK4State): [number, number] => {
    if (!tethered) return [0, 0];
    const dx = s.x - cx;
    const dy = s.y - cy;
    const r = Math.hypot(dx, dy) || 1;
    const speedSq = s.vx * s.vx + s.vy * s.vy;
    // Centripetal acceleration a_c = -v^2 / r along r_hat + mild radial stabilization to keep numerical radius exact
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

/** Resample a polyline to M evenly-spaced arc-length points. */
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

/** Compute exact point-to-point L2 divergence between student's hand sketch and true RK4 Newtonian path. */
function analyzeSketch(rawPts: Pt[], rx: number, ry: number, radius: number): DivergenceAnalysis | null {
  if (rawPts.length < 3) return null;
  const M = 40;
  const { samples: drawn, totalLen } = resamplePolyline(rawPts, M);
  if (drawn.length < M || totalLen < 24) return null;

  // Compare over matching arc length along the true Newtonian horizontal tangent (F_net = 0 -> straight rightward)
  const compareLen = Math.min(totalLen, 360);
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
  const pEarly = drawn[Math.min(M - 1, 9)];
  const pMid = drawn[Math.floor(M / 2)];
  const pEnd = drawn[M - 1];

  const exitDeg = (Math.atan2(pEarly.y - pStart.y, pEarly.x - pStart.x) * 180) / Math.PI;
  const endDy = pEnd.y - ry;
  const midDy = pMid.y - ry;

  // Check if path goes smoothly right along tangent
  const goesForward = pEnd.x - rx > 28;
  const aligned = goesForward && rmsPx <= 21 && Math.abs(exitDeg) <= 15 && Math.abs(meanDy) <= 14;

  let archetypeLabel = "Newtonian Inertial Alignment";
  let misconceptionId: string | null = null;
  let perNote =
    "Matches Newton's First Law (F_net = 0 ⇒ constant tangential velocity). On the Force Concept Inventory (Hestenes, Wells & Swackhamer 1992, Item 7), Newtonian mastery distinguishes instantaneous velocity from past circular motion.";

  if (!aligned) {
    if (meanDy < -20 || exitDeg < -26) {
      archetypeLabel = "Centrifugal / Radial Outward Fling";
      misconceptionId = "radial-flinging";
      perNote =
        "Classified under FCI Taxonomy 'CF' (Centrifugal Force): predicting outward radial flinging away from the hub (Hestenes, Wells & Swackhamer 1992, The Physics Teacher 30(3):141–158).";
    } else if (exitDeg > 46 && pEnd.x - rx < 90) {
      archetypeLabel = "Straight-Down Drop (Velocity Reset)";
      misconceptionId = "straight-down-drop";
      perNote =
        "Classified as Straight-Down Velocity Reset (McCloskey, Washburn & Felch 1983; FCI Taxonomy 'I1'): treating tether loss as erasing forward horizontal velocity.";
    } else if (endDy > 62 || (endDy > 26 && endDy > midDy * 1.95)) {
      archetypeLabel = "Medieval Impetus Carry-Over";
      misconceptionId = "curvilinear-impetus";
      perNote =
        "Classified under FCI Taxonomy 'CI' (Circular Impetus): predicting persistent clockwise curvature after centripetal force drops to zero (Hestenes et al. 1992; McCloskey 1983).";
    } else if (meanDy > 10 || endDy > 18) {
      archetypeLabel = "Curved Momentum Decay";
      misconceptionId = "curvilinear-impetus";
      perNote =
        "Classified as Buridan's Dissipating Impetus (FCI Taxonomy 'I2/CI'): predicting a curved arc that gradually straightens out as 'circular impetus wears off' (Hestenes et al. 1992).";
    } else {
      archetypeLabel = "Non-Tangential Drift";
      misconceptionId = "curvilinear-impetus";
      perNote =
        "Significant L2 deviation from the horizontal exit tangent (F_net = 0). Compare your sketched curve point-by-point against the RK4 Newtonian trace.";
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
    perNote,
    sampledDrawn: drawn,
    sampledTrue,
  };
}

/** Generate clean hand-sketched archetype curves for accessibility / quick comparison. */
function buildArchetypeSketch(
  kind: "impetus" | "decay" | "tangent" | "radial" | "drop",
  cx: number,
  cy: number,
  radius: number
): Pt[] {
  const rx = cx;
  const ry = cy - radius;
  const pts: Pt[] = [];
  const N = 36;
  for (let i = 0; i <= N; i++) {
    const s = i / N;
    if (kind === "tangent") {
      pts.push({ x: rx + s * 320, y: ry });
    } else if (kind === "impetus") {
      const a = -Math.PI / 2 + s * 1.48;
      const rGrow = radius + s * 105;
      pts.push({ x: cx + Math.cos(a) * rGrow, y: cy + Math.sin(a) * rGrow });
    } else if (kind === "decay") {
      // Gently curves clockwise then levels off
      const x = rx + s * 305;
      const y = ry + 62 * (1 - Math.exp(-2.8 * s)) * s;
      pts.push({ x, y });
    } else if (kind === "radial") {
      pts.push({ x: rx + s * 36, y: ry - s * 96 });
    } else {
      // Straight-down drop
      pts.push({ x: rx + s * 22, y: ry + s * 155 });
    }
  }
  return pts;
}

export const ImpetusLab: React.FC<Props> = ({ onPredictCommit, hasCommitted, theme }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [radius, setRadius] = useState<number>(102);
  const [speedMul, setSpeedMul] = useState<number>(1.0);
  const [slowMo, setSlowMo] = useState<boolean>(false);
  const [confidence, setConfidence] = useState<number>(80);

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
      x: Math.max(8, Math.min(W - 8, ((clientX - rect.left) / rect.width) * W)),
      y: Math.max(8, Math.min(H - 8, ((clientY - rect.top) / rect.height) * H)),
    };
  }, []);

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const pt = toCanvasCoords(e.clientX, e.clientY);
    if (!pt) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setIsDrawing(true);
    setRunning(false);
    setRevealed(false);
    // Anchor cleanly at the brass Release Gate so student's curve always begins at exact release point
    const distFromGate = Math.hypot(pt.x - rx, pt.y - ry);
    setSketchPts(distFromGate < 14 ? [{ x: rx, y: ry }] : [{ x: rx, y: ry }, pt]);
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
      // ignore if not captured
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

  const clearSketch = () => {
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
      summary: `L2 RMS Divergence ${analysis.rmsPx.toFixed(1)} px (${analysis.errorPct.toFixed(0)}% of R) · Exit angle ${analysis.exitDeg.toFixed(1)}°`,
      divergencePx: Number(analysis.rmsPx.toFixed(1)),
      divergencePct: Number(analysis.errorPct.toFixed(1)),
      predictedValue: analysis.archetypeLabel,
      groundTruthValue: "Straight Tangent (0.0° · 0.0 px)",
    });
  };

  // Precompute real RK4 orbit + free-flight path whenever geometry or speed changes
  const rk4Simulation = useMemo(() => {
    const v0 = 185 * speedMul; // px/sec tangential speed
    const dt = 1 / 120; // crisp 120Hz RK4 integration steps
    const omega = v0 / radius;
    const preAngleSpan = Math.PI * 1.18;
    const preSteps = Math.max(40, Math.round(preAngleSpan / (omega * dt)));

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

    // Exact release state at apex (rx, ry) with purely horizontal velocity (+v0, 0)
    let freeState: RK4State = { x: rx, y: ry, vx: v0, vy: 0 };
    const postTrail: RK4State[] = [freeState];
    const targetDist = 370;
    const postSteps = Math.max(40, Math.round(targetDist / (v0 * dt)));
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
      ctx.lineTo(x2 - 8.5 * Math.cos(ang - 0.42), y2 - 8.5 * Math.sin(ang - 0.42));
      ctx.lineTo(x2 - 8.5 * Math.cos(ang + 0.42), y2 - 8.5 * Math.sin(ang + 0.42));
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    };

    const drawScene = (cursor: number) => {
      // 1. Archival parchment / slate ground
      ctx.fillStyle = pal.bg;
      ctx.fillRect(0, 0, W, H);

      // 2. Hand-drafted 1px engineering grid (minor 25px, major 100px)
      ctx.lineWidth = 1;
      for (let x = 25; x < W; x += 25) {
        ctx.strokeStyle = x % 100 === 0 ? pal.gridMajor : pal.gridMinor;
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, H);
        ctx.stroke();
      }
      for (let y = 25; y < H; y += 25) {
        ctx.strokeStyle = y % 100 === 0 ? pal.gridMajor : pal.gridMinor;
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(W, y);
        ctx.stroke();
      }

      // Plate label top-right
      ctx.fillStyle = pal.inkMuted;
      ctx.font = "600 10px 'IBM Plex Mono', monospace";
      ctx.textAlign = "right";
      ctx.fillText(`PLATE I · RK4 ORBITAL BENCH (R=${radius}px, v=${speedMul.toFixed(1)}×)`, W - 12, 20);
      ctx.textAlign = "left";

      // 3. Compass orbit circle + degree ticks
      ctx.save();
      ctx.strokeStyle = pal.inkMuted;
      ctx.globalAlpha = 0.42;
      ctx.lineWidth = 1.5;
      ctx.setLineDash([5, 5]);
      ctx.beginPath();
      ctx.arc(CX, CY, radius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      for (let deg = 0; deg < 360; deg += 30) {
        const a = (deg * Math.PI) / 180;
        ctx.beginPath();
        ctx.moveTo(CX + Math.cos(a) * (radius - 4), CY + Math.sin(a) * (radius - 4));
        ctx.lineTo(CX + Math.cos(a) * (radius + 4), CY + Math.sin(a) * (radius + 4));
        ctx.stroke();
      }
      ctx.restore();

      // 4. Brass Pivot Hub
      ctx.save();
      ctx.fillStyle = pal.brassSoft;
      ctx.beginPath();
      ctx.arc(CX, CY, 12, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = pal.brass;
      ctx.beginPath();
      ctx.arc(CX, CY, 5.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      ctx.fillStyle = pal.inkSoft;
      ctx.font = "600 10px 'IBM Plex Mono', monospace";
      ctx.fillText("BRASS PIVOT", CX - 34, CY + 24);

      // 5. Direction-of-spin subtle arc arrow before release
      ctx.save();
      ctx.strokeStyle = pal.brass;
      ctx.globalAlpha = 0.65;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(CX, CY, radius + 16, -Math.PI * 0.88, -Math.PI * 0.6);
      ctx.stroke();
      ctx.restore();

      // 6. Brass Release Gate at 12-o'clock
      ctx.save();
      ctx.fillStyle = pal.brassSoft;
      ctx.beginPath();
      ctx.arc(rx, ry, 11, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = pal.brass;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(rx, ry, 6, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = pal.brass;
      ctx.beginPath();
      ctx.arc(rx, ry, 2.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      ctx.fillStyle = pal.brass;
      ctx.font = "700 10px 'IBM Plex Mono', monospace";
      ctx.fillText("RELEASE GATE (T → 0 N)", rx - 156, ry - 15);

      // Inviting sketch guide when empty
      if (sketchPts.length < 3 && !revealed) {
        ctx.save();
        ctx.strokeStyle = pal.vermilion;
        ctx.globalAlpha = 0.48;
        ctx.lineWidth = 1.5;
        ctx.setLineDash([4, 6]);
        ctx.beginPath();
        ctx.moveTo(rx + 12, ry);
        ctx.lineTo(rx + 160, ry);
        ctx.stroke();
        ctx.restore();

        ctx.fillStyle = pal.vermilion;
        ctx.font = "600 11.5px 'Newsreader', Georgia, serif";
        ctx.fillText("✎ Drag from the Release Gate to sketch your predicted path →", rx + 18, ry - 14);
      }

      // 7. Student's Vermilion Hand-Sketched Dashed Ink Curve
      if (sketchPts.length >= 2) {
        ctx.save();
        ctx.strokeStyle = pal.vermilion;
        ctx.lineWidth = 2.8;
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

        // Fountain pen endpoint nib dot
        const tip = sketchPts[sketchPts.length - 1];
        ctx.fillStyle = pal.vermilion;
        ctx.beginPath();
        ctx.arc(tip.x, tip.y, 4.2, 0, Math.PI * 2);
        ctx.fill();

        const labelX = Math.min(W - 145, Math.max(rx + 12, tip.x - 40));
        const labelY = tip.y < 36 ? tip.y + 18 : tip.y - 10;
        ctx.font = "600 10.5px 'IBM Plex Mono', monospace";
        ctx.fillText("YOUR SKETCH", labelX, labelY);
        ctx.restore();
      }

      // 8. Before Release & Compare: show stationary bob poised before release gate with velocity vector
      if (!revealed) {
        const poisedIdx = Math.floor(preTrail.length * 0.68);
        const s = preTrail[poisedIdx];
        ctx.strokeStyle = pal.inkSoft;
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.moveTo(CX, CY);
        ctx.lineTo(s.x, s.y);
        ctx.stroke();

        // Inward tension arrow
        drawArrow(s.x, s.y, s.x + (CX - s.x) * 0.34, s.y + (CY - s.y) * 0.34, pal.brass, 2.0);
        // Tangential velocity vector
        const vNorm = Math.hypot(s.vx, s.vy) || 1;
        drawArrow(s.x, s.y, s.x + (s.vx / vNorm) * 44, s.y + (s.vy / vNorm) * 44, pal.cobalt, 2.2);

        // Brass/Cobalt bob
        ctx.fillStyle = pal.cobalt;
        ctx.beginPath();
        ctx.arc(s.x, s.y, 8.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = pal.bg;
        ctx.lineWidth = 2;
        ctx.stroke();
        return;
      }

      // 9. Animated RK4 Replay: Phase A (tethered orbit) -> Phase B (force-free Newtonian flight)
      const totalPre = preTrail.length - 1;
      const totalPost = postTrail.length - 1;

      if (cursor <= totalPre) {
        const idx = Math.min(totalPre, Math.floor(cursor));
        const s = preTrail[idx];

        // Cobalt orbital trail
        ctx.save();
        ctx.strokeStyle = pal.cobalt;
        ctx.lineWidth = 2.6;
        ctx.globalAlpha = 0.45;
        ctx.beginPath();
        const startTrail = Math.max(0, idx - 34);
        for (let i = startTrail; i <= idx; i++) {
          if (i === startTrail) ctx.moveTo(preTrail[i].x, preTrail[i].y);
          else ctx.lineTo(preTrail[i].x, preTrail[i].y);
        }
        ctx.stroke();
        ctx.restore();

        // Active tension string
        ctx.strokeStyle = pal.ink;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(CX, CY);
        ctx.lineTo(s.x, s.y);
        ctx.stroke();

        // Centripetal force arrow (brass) & velocity arrow (cobalt)
        drawArrow(s.x, s.y, s.x + (CX - s.x) * 0.36, s.y + (CY - s.y) * 0.36, pal.brass, 2.0);
        const vNorm = Math.hypot(s.vx, s.vy) || 1;
        drawArrow(s.x, s.y, s.x + (s.vx / vNorm) * 44, s.y + (s.vy / vNorm) * 44, pal.cobalt, 2.2);

        ctx.fillStyle = pal.cobalt;
        ctx.beginPath();
        ctx.arc(s.x, s.y, 8.5, 0, Math.PI * 2);
        ctx.fill();
      } else {
        // Tether snapped!
        if (!snapped && running) {
          snapped = true;
          soundEngine.playSnap();
          for (let i = 0; i < 14; i++) {
            const a = Math.random() * Math.PI * 2;
            const sp = 1.0 + Math.random() * 2.4;
            sparks.push({ x: rx, y: ry, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 1.0 });
          }
        }

        // Update & draw subtle brass snap sparks
        for (const sp of sparks) {
          sp.x += sp.vx;
          sp.y += sp.vy;
          sp.life = Math.max(0, sp.life - 0.04);
          if (sp.life > 0) {
            ctx.fillStyle = pal.brass;
            ctx.globalAlpha = sp.life;
            ctx.beginPath();
            ctx.arc(sp.x, sp.y, 2.2, 0, Math.PI * 2);
            ctx.fill();
            ctx.globalAlpha = 1;
          }
        }

        const postIdx = Math.min(totalPost, Math.floor(cursor - totalPre));
        const curr = postTrail[postIdx];
        const postFrac = postIdx / totalPost;

        // Draw point-to-point L2 divergence shading & error bridges!
        if (analysis && !analysis.aligned) {
          const visiblePairs = Math.floor(postFrac * analysis.sampledDrawn.length);
          ctx.save();
          ctx.strokeStyle = pal.vermilion;
          ctx.globalAlpha = 0.34;
          ctx.lineWidth = 1.1;
          for (let i = 3; i < visiblePairs; i += 4) {
            const dp = analysis.sampledDrawn[i];
            const tp = analysis.sampledTrue[i];
            ctx.beginPath();
            ctx.moveTo(tp.x, tp.y);
            ctx.lineTo(dp.x, dp.y);
            ctx.stroke();
          }
          ctx.restore();
        }

        // True Newtonian RK4 Cobalt Path
        ctx.save();
        ctx.strokeStyle = pal.cobalt;
        ctx.lineWidth = 3.2;
        ctx.beginPath();
        ctx.moveTo(rx, ry);
        for (let i = 1; i <= postIdx; i++) {
          ctx.lineTo(postTrail[i].x, postTrail[i].y);
        }
        ctx.stroke();
        ctx.restore();

        // Velocity vector on Newtonian bob
        drawArrow(curr.x, curr.y, Math.min(W - 14, curr.x + 42), curr.y, pal.cobalt, 2.2);

        // Newtonian bob
        ctx.fillStyle = pal.cobalt;
        ctx.beginPath();
        ctx.arc(curr.x, curr.y, 8.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = pal.bg;
        ctx.lineWidth = 2;
        ctx.stroke();

        // Label Newtonian path cleanly
        if (postFrac > 0.35) {
          ctx.fillStyle = pal.cobalt;
          ctx.font = "700 10.5px 'IBM Plex Mono', monospace";
          ctx.fillText("NEWTONIAN RK4 (F_net = 0)", Math.min(W - 190, rx + 90), ry - 14);
        }

        // Bottom-left Divergence Callout Pill inside Canvas when complete
        if (analysis && postFrac > 0.65) {
          const pillW = 296;
          const pillH = 38;
          const px = W - pillW - 12;
          const py = H - pillH - 12;
          ctx.fillStyle = pal.hudBg;
          ctx.strokeStyle = analysis.aligned ? pal.emerald : pal.vermilion;
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.roundRect(px, py, pillW, pillH, 6);
          ctx.fill();
          ctx.stroke();

          ctx.fillStyle = analysis.aligned ? pal.emerald : pal.vermilion;
          ctx.font = "700 10.5px 'IBM Plex Mono', monospace";
          ctx.fillText(
            `L2 DIVERGENCE: ${analysis.rmsPx.toFixed(1)} px (${analysis.errorPct.toFixed(0)}% of R)`,
            px + 10,
            py + 15
          );
          ctx.fillStyle = pal.inkSoft;
          ctx.font = "600 10px 'IBM Plex Mono', monospace";
          ctx.fillText(`CLASS: ${analysis.archetypeLabel.toUpperCase()}`, px + 10, py + 30);
        }
      }
    };

    const totalFrames = preTrail.length - 1 + (postTrail.length - 1);

    const tick = () => {
      if (running) {
        const stepRate = slowMo ? 0.85 : 2.3;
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
    <div>
      {/* Interactive Canvas Bench */}
      <div className="canvas-frame" style={{ cursor: "crosshair" }}>
        <span className="canvas-hud-pill brass-pill">
          <PenTool size={11} style={{ verticalAlign: "-1px", marginRight: 5 }} />
          DRAW YOUR PREDICTION FIRST · MOUSE OR TOUCH
        </span>
        <canvas
          ref={canvasRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          style={{ aspectRatio: `${W} / ${H}` }}
        />
      </div>

      {/* Legend & Quick Archetype Sketch Toolbar */}
      <div className="legend-bar">
        <span className="legend-item">
          <span className="swatch" style={{ background: "var(--vermilion)" }} /> Hand-Sketched Prediction
        </span>
        <span className="legend-item">
          <span className="swatch" style={{ background: "var(--cobalt)" }} /> RK4 Newtonian Truth (F_net = 0)
        </span>
        <span className="legend-item">
          <span className="swatch" style={{ background: "var(--brass)" }} /> Centripetal Tension (F_c)
        </span>
        <label
          style={{
            marginLeft: "auto",
            display: "inline-flex",
            alignItems: "center",
            gap: 5,
            cursor: "pointer",
            fontFamily: "var(--font-mono)",
            fontSize: 11.5,
          }}
        >
          <input
            type="checkbox"
            checked={slowMo}
            onChange={(e) => {
              soundEngine.playDetent();
              setSlowMo(e.target.checked);
            }}
          />
          0.35× Slow-Mo
        </label>
      </div>

      {/* Accessibility / Quick-Compare Historical FCI Archetypes */}
      <div style={{ marginTop: 10 }}>
        <div
          style={{
            fontSize: 11,
            fontFamily: "var(--font-mono)",
            color: "var(--ink-muted)",
            marginBottom: 5,
            textTransform: "uppercase",
            letterSpacing: "0.05em",
          }}
        >
          Draw freely above — or test a historical FCI sketch archetype:
        </div>
        <div className="preset-strip">
          <button className="preset-btn" onClick={() => loadArchetype("impetus")}>
            Curved Impetus
          </button>
          <button className="preset-btn" onClick={() => loadArchetype("decay")}>
            Curved Decay
          </button>
          <button className="preset-btn" onClick={() => loadArchetype("tangent")}>
            Straight Tangent
          </button>
          <button className="preset-btn" onClick={() => loadArchetype("radial")}>
            Radial Fling
          </button>
          <button className="preset-btn" onClick={() => loadArchetype("drop")}>
            Straight-Down Drop
          </button>
          <button className="preset-btn" onClick={clearSketch} title="Erase hand-drawn curve">
            <Eraser size={12} /> Clear Ink
          </button>
        </div>
      </div>

      {/* Live L2 Divergence Readout & PER Benchmark after Release */}
      {revealed && analysis && (
        <div style={{ marginTop: 10 }}>
          <div className="kpi-grid" style={{ gridTemplateColumns: "repeat(3, 1fr)" }}>
            <div
              className="kpi-box"
              style={{
                borderColor: analysis.aligned ? "var(--emerald-border)" : "var(--vermilion-border)",
              }}
            >
              <div className="kpi-label">Sketch L2 Divergence</div>
              <div
                className="kpi-value"
                style={{ color: analysis.aligned ? "var(--emerald)" : "var(--vermilion)", fontSize: 18 }}
              >
                {analysis.rmsPx.toFixed(1)} px
              </div>
              <div className="kpi-hint mono">{analysis.errorPct.toFixed(0)}% of R · Max {analysis.maxPx.toFixed(0)} px</div>
            </div>
            <div className="kpi-box">
              <div className="kpi-label">Initial Exit Angle</div>
              <div className="kpi-value" style={{ fontSize: 18 }}>
                {analysis.exitDeg >= 0 ? `+${analysis.exitDeg.toFixed(1)}°` : `${analysis.exitDeg.toFixed(1)}°`}
              </div>
              <div className="kpi-hint mono">Newtonian Truth: 0.0°</div>
            </div>
            <div className="kpi-box">
              <div className="kpi-label">Diagnosed Curve</div>
              <div
                className="kpi-value"
                style={{
                  fontSize: 13,
                  lineHeight: 1.25,
                  paddingTop: 3,
                  color: analysis.aligned ? "var(--emerald)" : "var(--vermilion)",
                }}
              >
                {analysis.archetypeLabel}
              </div>
              <div className="kpi-hint">FCI Taxonomy Match</div>
            </div>
          </div>

          <div className="per-benchmark">
            <strong>Physics Education Research (PER) Benchmark:</strong> {analysis.perNote}
          </div>
        </div>
      )}

      {/* Confidence Calibration & Commit Controls */}
      <div className="slider-block" style={{ marginTop: 12 }}>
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

      <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
        <button className="btn btn-primary" disabled={!analysis} onClick={handleReleaseAndCompare}>
          <Play size={15} /> {hasCommitted ? "Release & Re-Compare Sketch" : "Release & Compare"}
        </button>
        {revealed && (
          <button
            className="btn btn-secondary"
            onClick={() => {
              soundEngine.playPluck(3, false);
              setRunning(true);
              setSimKey((k) => k + 1);
            }}
          >
            <RotateCcw size={14} /> Replay Snap
          </button>
        )}
        {!analysis && (
          <span style={{ fontSize: 12, color: "var(--ink-muted)", fontFamily: "var(--font-mono)" }}>
            Sketch a curve &ge; 24 px from the Release Gate to enable release.
          </span>
        )}
      </div>

      {/* Build Your Own Counterexample — Physical Parameter Bench */}
      <div className="sandbox-box">
        <div className="sandbox-title">
          <span>
            <Sliders size={12} style={{ verticalAlign: "-1px", marginRight: 5 }} />
            Counterexample Sandbox — Vary Physical Apparatus
          </span>
          <span className="mono" style={{ fontWeight: 500 }}>
            Does spinning faster make it curve?
          </span>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14 }}>
          <div>
            <div className="slider-row">
              <span>Orbital Speed (v₀)</span>
              <span className="mono">{speedMul.toFixed(1)}×</span>
            </div>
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
          </div>
          <div>
            <div className="slider-row">
              <span>Tether Radius (R)</span>
              <span className="mono">{radius} px</span>
            </div>
            <input
              type="range"
              min={72}
              max={114}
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
          </div>
        </div>
      </div>
    </div>
  );
};
