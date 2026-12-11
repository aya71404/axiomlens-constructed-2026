import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Check, Compass, Link2, Play, RotateCcw, Timer } from "lucide-react";
import { EmpiricalMetrics } from "../data/curriculum";
import { ImpetusShareConfig, SharePayload } from "../utils/shareCodec";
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
  initialConfig?: Partial<ImpetusShareConfig>;
  onConfigChange?: (cfg: ImpetusShareConfig) => void;
  onShareProblem?: (payload: SharePayload) => void;
  shareCopied?: boolean;
  hotkeySignal?: { kind: "run" | "reset"; seq: number } | null;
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
  energyDrift: number;
}

interface Spark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  size: number;
  bright: boolean;
}

const W = 780;
const H = 440;
const CX = 348;
const CY = 222;
const COMPASS_OFFSET = 22;

function releaseFrame(releaseDeg: number, radius: number) {
  // 0° = 12 o'clock (top), increasing clockwise
  const theta = ((releaseDeg - 90) * Math.PI) / 180;
  const rHat = { x: Math.cos(theta), y: Math.sin(theta) };
  // Clockwise orbit tangent
  const tHat = { x: -Math.sin(theta), y: Math.cos(theta) };
  const inHat = { x: -rHat.x, y: -rHat.y };
  const rx = CX + rHat.x * radius;
  const ry = CY + rHat.y * radius;
  const hx = CX + rHat.x * (radius + COMPASS_OFFSET);
  const hy = CY + rHat.y * (radius + COMPASS_OFFSET);
  return { theta, rHat, tHat, inHat, rx, ry, hx, hy };
}

/** Distance from (ox, oy) along unit direction (dx, dy) to padded canvas border. */
function rayToBounds(ox: number, oy: number, dx: number, dy: number, pad = 28): number {
  let minT = 560;
  if (Math.abs(dx) > 1e-6) {
    const t = dx > 0 ? (W - pad - ox) / dx : (pad - ox) / dx;
    if (t > 0 && t < minT) minT = t;
  }
  if (Math.abs(dy) > 1e-6) {
    const t = dy > 0 ? (H - pad - oy) / dy : (pad - oy) / dy;
    if (t > 0 && t < minT) minT = t;
  }
  return Math.max(90, minT);
}

/** Real 4th-Order Runge-Kutta integrator for tethered centripetal orbit and free Newtonian flight (F_net = 0). */
function stepRK4(
  state: RK4State,
  dt: number,
  tethered: boolean,
  cx: number,
  cy: number,
  radius: number,
  e0: number
): RK4State {
  const accel = (x: number, y: number, vx: number, vy: number): [number, number] => {
    if (!tethered) return [0, 0];
    const dx = x - cx;
    const dy = y - cy;
    const r = Math.hypot(dx, dy) || 1;
    const speedSq = vx * vx + vy * vy;
    const radialErr = r - radius;
    const vr = (vx * dx + vy * dy) / r;
    const aMag = speedSq / r + 14.0 * radialErr + 4.5 * vr;
    return [-(dx / r) * aMag, -(dy / r) * aMag];
  };

  const deriv = (x: number, y: number, vx: number, vy: number) => {
    const [ax, ay] = accel(x, y, vx, vy);
    return { dx: vx, dy: vy, dvx: ax, dvy: ay };
  };

  const k1 = deriv(state.x, state.y, state.vx, state.vy);
  const k2 = deriv(
    state.x + 0.5 * dt * k1.dx,
    state.y + 0.5 * dt * k1.dy,
    state.vx + 0.5 * dt * k1.dvx,
    state.vy + 0.5 * dt * k1.dvy
  );
  const k3 = deriv(
    state.x + 0.5 * dt * k2.dx,
    state.y + 0.5 * dt * k2.dy,
    state.vx + 0.5 * dt * k2.dvx,
    state.vy + 0.5 * dt * k2.dvy
  );
  const k4 = deriv(
    state.x + dt * k3.dx,
    state.y + dt * k3.dy,
    state.vx + dt * k3.dvx,
    state.vy + dt * k3.dvy
  );

  const nx = state.x + (dt / 6) * (k1.dx + 2 * k2.dx + 2 * k3.dx + k4.dx);
  const ny = state.y + (dt / 6) * (k1.dy + 2 * k2.dy + 2 * k3.dy + k4.dy);
  const nvx = state.vx + (dt / 6) * (k1.dvx + 2 * k2.dvx + 2 * k3.dvx + k4.dvx);
  const nvy = state.vy + (dt / 6) * (k1.dvy + 2 * k2.dvy + 2 * k3.dvy + k4.dvy);
  const eNow = 0.5 * (nvx * nvx + nvy * nvy);

  return {
    x: nx,
    y: ny,
    vx: nvx,
    vy: nvy,
    energyDrift: Math.abs(eNow - e0) / Math.max(1e-9, e0),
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

function analyzeSketch(
  rawPts: Pt[],
  releaseDeg: number,
  radius: number
): DivergenceAnalysis | null {
  if (rawPts.length < 3) return null;
  const M = 44;
  const { samples: drawn, totalLen } = resamplePolyline(rawPts, M);
  if (drawn.length < M || totalLen < 26) return null;

  const { rx, ry, tHat, inHat } = releaseFrame(releaseDeg, radius);
  const rayMax = rayToBounds(rx, ry, tHat.x, tHat.y, 26);
  const compareLen = Math.min(totalLen, rayMax);

  const sampledTrue: Pt[] = [];
  let sumSq = 0;
  let maxPx = 0;
  let sumInward = 0;

  for (let i = 0; i < M; i++) {
    const frac = i / (M - 1);
    const tx = rx + tHat.x * (frac * compareLen);
    const ty = ry + tHat.y * (frac * compareLen);
    sampledTrue.push({ x: tx, y: ty });
    const d = Math.hypot(drawn[i].x - tx, drawn[i].y - ty);
    sumSq += d * d;
    if (d > maxPx) maxPx = d;
    const dx = drawn[i].x - rx;
    const dy = drawn[i].y - ry;
    sumInward += dx * inHat.x + dy * inHat.y;
  }

  const rmsPx = Math.sqrt(sumSq / M);
  const errorPct = Math.min(150, (rmsPx / radius) * 100);
  const meanInward = sumInward / M;

  const toLocal = (p: Pt) => {
    const dx = p.x - rx;
    const dy = p.y - ry;
    return {
      u: dx * tHat.x + dy * tHat.y, // forward along tangent
      w: dx * inHat.x + dy * inHat.y, // inward toward pivot (+ = curving inward, - = flinging outward)
    };
  };

  const pStart = toLocal(drawn[0]);
  const pEarly = toLocal(drawn[Math.min(M - 1, 10)]);
  const pMid = toLocal(drawn[Math.floor(M / 2)]);
  const pEnd = toLocal(drawn[M - 1]);

  const exitDeg = (Math.atan2(pEarly.w - pStart.w, pEarly.u - pStart.u) * 180) / Math.PI;
  const endInward = pEnd.w;
  const midInward = pMid.w;

  const goesForward = pEnd.u > radius * 0.28;
  const aligned =
    goesForward &&
    rmsPx / radius <= 0.19 &&
    Math.abs(exitDeg) <= 15 &&
    Math.abs(meanInward / radius) <= 0.13;

  let archetypeLabel = "Newtonian Alignment";
  let misconceptionId: string | null = null;

  if (!aligned) {
    if (meanInward < -0.18 * radius || exitDeg < -26) {
      archetypeLabel = "Centrifugal Radial Fling";
      misconceptionId = "radial-flinging";
    } else if (exitDeg > 46 && pEnd.u < radius * 0.9) {
      archetypeLabel = "Straight-Down Reset";
      misconceptionId = "straight-down-drop";
    } else if (
      endInward > 0.55 * radius ||
      (endInward > 0.25 * radius && endInward > midInward * 1.9)
    ) {
      archetypeLabel = "Medieval Impetus Carry-Over";
      misconceptionId = "curvilinear-impetus";
    } else if (meanInward > 0.09 * radius || endInward > 0.17 * radius) {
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
  releaseDeg: number,
  radius: number
): Pt[] {
  const { theta, rx, ry, tHat, inHat, rHat } = releaseFrame(releaseDeg, radius);
  const rayMax = Math.min(270, rayToBounds(rx, ry, tHat.x, tHat.y, 30));
  const pts: Pt[] = [];
  const N = 40;
  const clamp = (x: number, y: number): Pt => ({
    x: Math.max(18, Math.min(W - 18, x)),
    y: Math.max(18, Math.min(H - 18, y)),
  });

  for (let i = 0; i <= N; i++) {
    const s = i / N;
    if (kind === "tangent") {
      pts.push(clamp(rx + tHat.x * (s * rayMax), ry + tHat.y * (s * rayMax)));
    } else if (kind === "impetus") {
      const a = theta + s * 1.48;
      const rGrow = radius + s * Math.min(110, radius * 0.92);
      pts.push(clamp(CX + Math.cos(a) * rGrow, CY + Math.sin(a) * rGrow));
    } else if (kind === "decay") {
      const u = s * rayMax;
      const w = Math.min(78, radius * 0.72) * (1 - Math.exp(-2.8 * s)) * s;
      pts.push(clamp(rx + tHat.x * u + inHat.x * w, ry + tHat.y * u + inHat.y * w));
    } else if (kind === "radial") {
      const outLen = Math.min(96, rayToBounds(rx, ry, rHat.x, rHat.y, 26));
      pts.push(
        clamp(rx + rHat.x * (s * outLen) + tHat.x * (s * 24), ry + rHat.y * (s * outLen) + tHat.y * (s * 24))
      );
    } else {
      const dropLen = Math.min(148, radius * 1.35);
      pts.push(
        clamp(rx + inHat.x * (s * dropLen) + tHat.x * (s * 22), ry + inHat.y * (s * dropLen) + tHat.y * (s * 22))
      );
    }
  }
  return pts;
}

function formatSciDrift(v: number): string {
  if (!Number.isFinite(v) || v < 1e-13) return "<1e-13";
  return v.toExponential(1);
}

export const ImpetusLab: React.FC<Props> = ({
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
  const [radius, setRadius] = useState<number>(() => initialConfig?.radius ?? 108);
  const [speedMul, setSpeedMul] = useState<number>(() => initialConfig?.speedMul ?? 1.0);
  const [releaseDeg, setReleaseDeg] = useState<number>(() => initialConfig?.releaseDeg ?? 0);
  const [showVectors, setShowVectors] = useState<boolean>(() => initialConfig?.showVectors ?? true);
  const [slowMo, setSlowMo] = useState<boolean>(false);

  const [sketchPts, setSketchPts] = useState<Pt[]>([]);
  const [isDrawing, setIsDrawing] = useState<boolean>(false);
  const [draggingGate, setDraggingGate] = useState<boolean>(false);
  const [hoverGate, setHoverGate] = useState<boolean>(false);
  const [running, setRunning] = useState<boolean>(false);
  const [simKey, setSimKey] = useState<number>(0);
  const [revealed, setRevealed] = useState<boolean>(false);
  const lastDetentSectorRef = useRef<number>(Math.round((initialConfig?.releaseDeg ?? 0) / 15));

  // Sync external config updates (e.g. URL hash change)
  useEffect(() => {
    if (!initialConfig) return;
    if (initialConfig.radius !== undefined) setRadius(initialConfig.radius);
    if (initialConfig.speedMul !== undefined) setSpeedMul(initialConfig.speedMul);
    if (initialConfig.releaseDeg !== undefined) setReleaseDeg(initialConfig.releaseDeg);
    if (initialConfig.showVectors !== undefined) setShowVectors(initialConfig.showVectors);
  }, [initialConfig?.radius, initialConfig?.speedMul, initialConfig?.releaseDeg, initialConfig?.showVectors]);

  useEffect(() => {
    onConfigChange?.({ radius, speedMul, releaseDeg, showVectors });
  }, [radius, speedMul, releaseDeg, showVectors, onConfigChange]);

  const frame = useMemo(() => releaseFrame(releaseDeg, radius), [releaseDeg, radius]);
  const { theta, rHat, tHat, rx, ry, hx, hy } = frame;

  const analysis = useMemo(
    () => analyzeSketch(sketchPts, releaseDeg, radius),
    [sketchPts, releaseDeg, radius]
  );

  const toCanvasCoords = useCallback((clientX: number, clientY: number): Pt | null => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    return {
      x: Math.max(10, Math.min(W - 10, ((clientX - rect.left) / rect.width) * W)),
      y: Math.max(10, Math.min(H - 10, ((clientY - rect.top) / rect.height) * H)),
    };
  }, []);

  const isPointOnGateControl = useCallback(
    (pt: Pt): boolean => {
      const distToHandle = Math.hypot(pt.x - hx, pt.y - hy);
      if (distToHandle <= 20) return true;
      const distToCenter = Math.hypot(pt.x - CX, pt.y - CY);
      const distToGate = Math.hypot(pt.x - rx, pt.y - ry);
      // Clicking the outer brass bezel or orbit ring away from the inner sketch dot rotates the gate
      if (Math.abs(distToCenter - (radius + COMPASS_OFFSET)) <= 12) return true;
      if (Math.abs(distToCenter - radius) <= 10 && distToGate > 24) return true;
      return false;
    },
    [hx, hy, rx, ry, radius]
  );

  const updateAngleFromPt = useCallback((pt: Pt) => {
    const rawRad = Math.atan2(pt.y - CY, pt.x - CX);
    const deg = (((Math.round((rawRad * 180) / Math.PI + 90) % 360) + 360) % 360);
    setReleaseDeg(deg);
    const sector = Math.floor(deg / 15);
    if (sector !== lastDetentSectorRef.current) {
      lastDetentSectorRef.current = sector;
      soundEngine.playDetent();
    }
  }, []);

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const pt = toCanvasCoords(e.clientX, e.clientY);
    if (!pt) return;
    e.currentTarget.setPointerCapture(e.pointerId);

    if (isPointOnGateControl(pt) || e.shiftKey) {
      setDraggingGate(true);
      setRunning(false);
      setRevealed(false);
      setSketchPts([]);
      updateAngleFromPt(pt);
      soundEngine.playDetent(true);
      return;
    }

    setIsDrawing(true);
    setRunning(false);
    setRevealed(false);
    const distFromGate = Math.hypot(pt.x - rx, pt.y - ry);
    setSketchPts(distFromGate < 16 ? [{ x: rx, y: ry }] : [{ x: rx, y: ry }, pt]);
    soundEngine.playDetent();
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const pt = toCanvasCoords(e.clientX, e.clientY);
    if (!pt) return;

    if (draggingGate) {
      updateAngleFromPt(pt);
      return;
    }

    if (isDrawing) {
      setSketchPts((prev) => {
        const last = prev[prev.length - 1];
        if (!last || Math.hypot(pt.x - last.x, pt.y - last.y) >= 4.5) {
          return [...prev, pt];
        }
        return prev;
      });
      return;
    }

    setHoverGate(isPointOnGateControl(pt));
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (draggingGate) {
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // ignore
      }
      setDraggingGate(false);
      soundEngine.playDetent(true);
      return;
    }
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
    setSketchPts(buildArchetypeSketch(kind, releaseDeg, radius));
  };

  const handleReset = useCallback(() => {
    soundEngine.playDetent(true);
    setSketchPts([]);
    setRunning(false);
    setRevealed(false);
  }, []);

  const rk4Simulation = useMemo(() => {
    const v0 = 225 * speedMul;
    const e0 = 0.5 * v0 * v0;
    const omega = v0 / radius;
    const preAngleSpan = Math.PI * 1.15;
    const approxDt = 1 / 160;
    const preSteps = Math.max(56, Math.round(preAngleSpan / (omega * approxDt)));
    const dt = preAngleSpan / (omega * preSteps);

    const startAngle = theta - preAngleSpan;
    let state: RK4State = {
      x: CX + Math.cos(startAngle) * radius,
      y: CY + Math.sin(startAngle) * radius,
      vx: -Math.sin(startAngle) * v0,
      vy: Math.cos(startAngle) * v0,
      energyDrift: 0,
    };

    const preTrail: RK4State[] = [state];
    let maxDrift = 0;
    for (let i = 0; i < preSteps; i++) {
      state = stepRK4(state, dt, true, CX, CY, radius, e0);
      if (state.energyDrift > maxDrift) maxDrift = state.energyDrift;
      preTrail.push(state);
    }

    // Continue seamlessly from final RK4 tethered state into force-free Newtonian flight (F = 0)
    let freeState: RK4State = { ...state };
    const postTrail: RK4State[] = [freeState];
    const targetDist = rayToBounds(freeState.x, freeState.y, tHat.x, tHat.y, 24);
    const postSteps = Math.max(44, Math.round(targetDist / (v0 * dt)));
    for (let i = 0; i < postSteps; i++) {
      freeState = stepRK4(freeState, dt, false, CX, CY, radius, e0);
      if (freeState.energyDrift > maxDrift) maxDrift = freeState.energyDrift;
      postTrail.push(freeState);
    }

    return { preTrail, postTrail, v0, maxDrift, dt };
  }, [radius, speedMul, theta, tHat.x, tHat.y]);

  const handleReleaseAndCompare = useCallback(() => {
    if (!analysis) return;
    setRevealed(true);
    setRunning(true);
    setSimKey((k) => k + 1);
    soundEngine.playPluck(3, false);

    onPredictCommit(analysis.aligned, confidence, analysis.misconceptionId, {
      label: analysis.archetypeLabel,
      summary: `RMS ${analysis.rmsPx.toFixed(1)} px (${analysis.errorPct.toFixed(0)}% R) · Exit ${
        analysis.exitDeg >= 0 ? "+" : ""
      }${analysis.exitDeg.toFixed(1)}° · θ=${releaseDeg}° · ΔE/E₀ ${formatSciDrift(rk4Simulation.maxDrift)}`,
      divergencePx: Number(analysis.rmsPx.toFixed(1)),
      divergencePct: Number(analysis.errorPct.toFixed(1)),
      predictedValue: analysis.archetypeLabel,
      groundTruthValue: `Newtonian Tangent (${releaseDeg}° gate)`,
    });
  }, [analysis, confidence, onPredictCommit, releaseDeg, rk4Simulation.maxDrift]);

  // Global keyboard shortcuts (Space = Release/Run, R = Reset)
  const lastHotkeySeqRef = useRef<number>(0);
  useEffect(() => {
    if (!hotkeySignal || hotkeySignal.seq === lastHotkeySeqRef.current) return;
    lastHotkeySeqRef.current = hotkeySignal.seq;
    if (hotkeySignal.kind === "reset") {
      handleReset();
    } else if (hotkeySignal.kind === "run") {
      if (analysis) handleReleaseAndCompare();
    }
  }, [hotkeySignal, analysis, handleReleaseAndCompare, handleReset]);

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

    const { preTrail, postTrail, v0 } = rk4Simulation;
    let animId = 0;
    let frameCursor = 0;
    let snapped = false;
    let snapAge = 0;
    const sparks: Spark[] = [];

    const drawArrow = (x1: number, y1: number, x2: number, y2: number, color: string, width = 2.2, dashed = false) => {
      const len = Math.hypot(x2 - x1, y2 - y1);
      if (len < 3) return;
      const ang = Math.atan2(y2 - y1, x2 - x1);
      ctx.save();
      ctx.strokeStyle = color;
      ctx.fillStyle = color;
      ctx.lineWidth = width;
      if (dashed) ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
      ctx.setLineDash([]);
      const head = Math.min(8.5, Math.max(5.5, len * 0.25));
      ctx.beginPath();
      ctx.moveTo(x2, y2);
      ctx.lineTo(x2 - head * Math.cos(ang - 0.42), y2 - head * Math.sin(ang - 0.42));
      ctx.lineTo(x2 - head * Math.cos(ang + 0.42), y2 - head * Math.sin(ang + 0.42));
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    };

    const drawVelocityDecomposition = (s: RK4State, tetheredNow: boolean) => {
      const vScale = 56 / Math.max(1, v0);
      const vxPx = s.vx * vScale;
      const vyPx = s.vy * vScale;

      if (showVectors) {
        // Orthogonal v_x and v_y legs + right-angle corner tick
        if (Math.abs(vxPx) > 7) {
          drawArrow(s.x, s.y, s.x + vxPx, s.y, pal.cobalt, 1.5, true);
        }
        if (Math.abs(vyPx) > 7) {
          drawArrow(s.x + vxPx, s.y, s.x + vxPx, s.y + vyPx, pal.cobalt, 1.5, true);
        }
        if (Math.abs(vxPx) > 12 && Math.abs(vyPx) > 12) {
          const sx = vxPx > 0 ? -6 : 6;
          const sy = vyPx > 0 ? 6 : -6;
          ctx.save();
          ctx.strokeStyle = pal.cobalt;
          ctx.globalAlpha = 0.55;
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(s.x + vxPx + sx, s.y);
          ctx.lineTo(s.x + vxPx + sx, s.y + sy);
          ctx.lineTo(s.x + vxPx, s.y + sy);
          ctx.stroke();
          ctx.restore();
        }
        ctx.save();
        ctx.font = "600 9.5px 'IBM Plex Mono', monospace";
        ctx.fillStyle = pal.cobalt;
        if (Math.abs(vxPx) > 16) {
          ctx.fillText("vₓ", s.x + vxPx * 0.5 - 5, s.y + (vyPx >= 0 ? -5 : 12));
        }
        if (Math.abs(vyPx) > 16) {
          ctx.fillText("vᵧ", s.x + vxPx + (vxPx >= 0 ? 5 : -17), s.y + vyPx * 0.5 + 3);
        }
        ctx.restore();
      }

      // Resultant velocity vector v
      drawArrow(s.x, s.y, s.x + vxPx, s.y + vyPx, pal.cobalt, 2.5, false);

      // Inward centripetal force vector F_c (vanishes instantaneously when tetheredNow === false!)
      if (tetheredNow) {
        const fx = s.x + (CX - s.x) * 0.38;
        const fy = s.y + (CY - s.y) * 0.38;
        drawArrow(s.x, s.y, fx, fy, pal.brass, 2.3, false);
        if (showVectors) {
          ctx.save();
          ctx.font = "700 9.5px 'IBM Plex Mono', monospace";
          ctx.fillStyle = pal.brass;
          ctx.fillText("F_c", (s.x + fx) * 0.5 + 6, (s.y + fy) * 0.5 - 4);
          ctx.restore();
        }
      } else if (showVectors) {
        ctx.save();
        ctx.font = "700 9.5px 'IBM Plex Mono', monospace";
        ctx.fillStyle = pal.emerald;
        ctx.fillText("F_c → 0", Math.min(W - 54, Math.max(14, s.x - 22)), Math.max(22, s.y - 16));
        ctx.restore();
      }
    };

    const drawLabelPill = (text: string, x: number, y: number, color: string) => {
      ctx.save();
      ctx.font = "700 10.5px 'IBM Plex Mono', monospace";
      const tw = ctx.measureText(text).width;
      const padX = 7;
      const h = 20;
      const clampedX = Math.max(12, Math.min(W - tw - padX * 2 - 12, x));
      const clampedY = Math.max(24, Math.min(H - 12, y));
      ctx.fillStyle = pal.hudBg;
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.15;
      ctx.beginPath();
      ctx.roundRect(clampedX, clampedY - 13.5, tw + padX * 2, h, 5);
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

      // === Brass-and-Ink Precision Compass Reticle ===
      ctx.save();
      // Subtle pivot crosshairs extending across the compass ring
      ctx.strokeStyle = pal.brass;
      ctx.globalAlpha = 0.16;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(CX - radius - 30, CY);
      ctx.lineTo(CX + radius + 30, CY);
      ctx.moveTo(CX, CY - radius - 30);
      ctx.lineTo(CX, CY + radius + 30);
      ctx.stroke();

      // Outer machined brass compass bezel ring
      const bezelR = radius + COMPASS_OFFSET;
      ctx.strokeStyle = pal.brass;
      ctx.globalAlpha = hoverGate || draggingGate ? 0.52 : 0.28;
      ctx.lineWidth = hoverGate || draggingGate ? 1.8 : 1.15;
      ctx.beginPath();
      ctx.arc(CX, CY, bezelR, 0, Math.PI * 2);
      ctx.stroke();

      // Fine 5° / 15° / 45° compass vernier ticks
      for (let deg = 0; deg < 360; deg += 5) {
        const a = ((deg - 90) * Math.PI) / 180;
        const isCardinal = deg % 90 === 0;
        const isMajor = deg % 45 === 0;
        const isMed = deg % 15 === 0;
        const tickLen = isCardinal ? 8 : isMajor ? 6 : isMed ? 4 : 2;
        ctx.strokeStyle = isCardinal || isMajor ? pal.brass : pal.inkMuted;
        ctx.globalAlpha = isCardinal ? 0.62 : isMed ? 0.36 : 0.18;
        ctx.lineWidth = isCardinal ? 1.3 : 0.9;
        ctx.beginPath();
        ctx.moveTo(CX + Math.cos(a) * (bezelR - tickLen), CY + Math.sin(a) * (bezelR - tickLen));
        ctx.lineTo(CX + Math.cos(a) * bezelR, CY + Math.sin(a) * bezelR);
        ctx.stroke();
      }

      // Engraved cardinal degree numerals (0°, 90°, 180°, 270°)
      ctx.globalAlpha = 0.55;
      ctx.fillStyle = pal.inkMuted;
      ctx.font = "600 9px 'IBM Plex Mono', monospace";
      ctx.textAlign = "center";
      ctx.fillText("0°", CX, CY - bezelR - 6);
      ctx.fillText("180°", CX, CY + bezelR + 13);
      ctx.textAlign = "left";
      ctx.fillText("90°", CX + bezelR + 6, CY + 3);
      ctx.textAlign = "right";
      ctx.fillText("270°", CX - bezelR - 6, CY + 3);
      ctx.textAlign = "left";

      // Dashed orbital trajectory track
      ctx.strokeStyle = pal.inkMuted;
      ctx.globalAlpha = 0.42;
      ctx.lineWidth = 1.4;
      ctx.setLineDash([5, 5]);
      ctx.beginPath();
      ctx.arc(CX, CY, radius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();

      // Clockwise motion direction arc just behind the release gate
      ctx.save();
      ctx.strokeStyle = pal.brass;
      ctx.globalAlpha = 0.58;
      ctx.lineWidth = 1.5;
      const arcStart = theta - 0.85;
      const arcEnd = theta - 0.28;
      ctx.beginPath();
      ctx.arc(CX, CY, radius - 14, arcStart, arcEnd);
      ctx.stroke();
      const ax = CX + Math.cos(arcEnd) * (radius - 14);
      const ay = CY + Math.sin(arcEnd) * (radius - 14);
      const tAng = arcEnd + Math.PI / 2;
      ctx.fillStyle = pal.brass;
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.lineTo(ax - 7 * Math.cos(tAng - 0.45), ay - 7 * Math.sin(tAng - 0.45));
      ctx.lineTo(ax - 7 * Math.cos(tAng + 0.45), ay - 7 * Math.sin(tAng + 0.45));
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      // Delicate brass index sightline from Pivot to Release Gate
      ctx.save();
      ctx.strokeStyle = pal.brass;
      ctx.globalAlpha = 0.25;
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(CX, CY);
      ctx.lineTo(hx, hy);
      ctx.stroke();
      ctx.restore();

      // Brass Pivot Hub
      ctx.save();
      ctx.fillStyle = pal.brassSoft;
      ctx.beginPath();
      ctx.arc(CX, CY, 13, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = pal.brass;
      ctx.lineWidth = 1.4;
      ctx.stroke();
      ctx.fillStyle = pal.brass;
      ctx.beginPath();
      ctx.arc(CX, CY, 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      ctx.fillStyle = pal.inkMuted;
      ctx.font = "600 9.5px 'IBM Plex Mono', monospace";
      ctx.textAlign = "center";
      ctx.fillText("PIVOT", CX, CY + 25);
      ctx.textAlign = "left";

      // Draggable 360° Brass Compass Knob on outer bezel
      ctx.save();
      ctx.strokeStyle = pal.brass;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(rx + rHat.x * 8, ry + rHat.y * 8);
      ctx.lineTo(hx, hy);
      ctx.stroke();

      if (hoverGate || draggingGate) {
        ctx.fillStyle = pal.brassSoft;
        ctx.beginPath();
        ctx.arc(hx, hy, 15, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = draggingGate ? pal.brass : pal.hudBg;
      ctx.strokeStyle = pal.brass;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(hx, hy, 8.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = draggingGate ? pal.bg : pal.brass;
      ctx.beginPath();
      ctx.arc(hx, hy, 2.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // Release Gate Reticle on the orbit circumference
      ctx.save();
      if (sketchPts.length < 3 && !revealed) {
        ctx.fillStyle = pal.vermilionSoft;
        ctx.beginPath();
        ctx.arc(rx, ry, 19, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = pal.brassSoft;
      ctx.beginPath();
      ctx.arc(rx, ry, 10.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = pal.brass;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(rx, ry, 6.2, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = pal.brass;
      ctx.beginPath();
      ctx.arc(rx, ry, 2.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // Release Gate tag (positioned cleanly outside the bezel)
      const tagX = Math.max(14, Math.min(W - 150, hx + rHat.x * 16 - 58));
      const tagY = Math.max(24, Math.min(H - 18, hy + rHat.y * 16 + 4));
      ctx.fillStyle = pal.brass;
      ctx.font = "700 9.5px 'IBM Plex Mono', monospace";
      ctx.fillText(`GATE ${releaseDeg}° (DRAG ↻)`, tagX, tagY);

      // Refined On-Canvas Visual Callout inviting drawing directly on parchment
      if (sketchPts.length < 3 && !revealed) {
        ctx.save();
        ctx.strokeStyle = pal.vermilion;
        ctx.globalAlpha = 0.42;
        ctx.lineWidth = 1.6;
        ctx.setLineDash([4, 6]);
        ctx.beginPath();
        ctx.moveTo(rx + tHat.x * 18, ry + tHat.y * 18);
        ctx.lineTo(rx + tHat.x * 78, ry + tHat.y * 78);
        ctx.stroke();
        ctx.restore();

        const line1 = "Drag from the gate to sketch predicted path";
        const line2 = "or drag the brass knob to rotate gate 360°";
        ctx.save();
        ctx.font = "500 14.5px 'Newsreader', Georgia, serif";
        const textW = Math.max(ctx.measureText(line1).width, ctx.measureText(line2).width);
        const boxW = Math.ceil(textW) + 28;
        const boxH = 54;
        // Anchor cleanly in top-right or bottom-right depending on release quadrant
        const calloutX = W - boxW - 16;
        const calloutY = releaseDeg >= 45 && releaseDeg <= 135 ? 16 : H - boxH - 44;

        ctx.fillStyle = pal.hudBg;
        ctx.strokeStyle = pal.vermilion;
        ctx.globalAlpha = 0.96;
        ctx.lineWidth = 1.15;
        ctx.beginPath();
        ctx.roundRect(calloutX, calloutY, boxW, boxH, 9);
        ctx.fill();
        ctx.stroke();

        ctx.globalAlpha = 1;
        ctx.fillStyle = pal.ink;
        ctx.fillText(line1, calloutX + 14, calloutY + 22);
        ctx.fillStyle = pal.vermilion;
        ctx.font = "italic 500 14px 'Newsreader', Georgia, serif";
        ctx.fillText(line2, calloutX + 14, calloutY + 41);
        ctx.restore();
      }

      // Error ribbon shading & bridges once released
      if (revealed && analysis && !analysis.aligned) {
        const totalPre = preTrail.length - 1;
        const totalPost = postTrail.length - 1;
        if (cursor > totalPre) {
          const postIdx = Math.min(totalPost, Math.floor(cursor - totalPre));
          const postFrac = postIdx / Math.max(1, totalPost);
          const visibleCount = Math.max(2, Math.floor(postFrac * analysis.sampledDrawn.length));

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

          ctx.strokeStyle = pal.vermilion;
          ctx.globalAlpha = 0.32;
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

        const anchorPt = sketchPts[Math.min(sketchPts.length - 1, Math.floor(sketchPts.length * 0.72))];
        drawLabelPill("Your Sketch", anchorPt.x - 16, anchorPt.y + 22, pal.vermilion);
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

        drawVelocityDecomposition(s, true);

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
        const startTrail = Math.max(0, idx - 46);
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

        drawVelocityDecomposition(s, true);

        ctx.fillStyle = pal.cobalt;
        ctx.beginPath();
        ctx.arc(s.x, s.y, 9.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = pal.bg;
        ctx.lineWidth = 2.2;
        ctx.stroke();
      } else {
        // Exact frame tension drops to 0: glowing brass tether-snap spark burst + recoil!
        if (!snapped && running) {
          snapped = true;
          snapAge = 1;
          soundEngine.playSnap();
          for (let i = 0; i < 26; i++) {
            const a = (i / 26) * Math.PI * 2 + (Math.random() - 0.5) * 0.25;
            const sp = 1.4 + Math.random() * 3.8;
            sparks.push({
              x: rx,
              y: ry,
              vx: Math.cos(a) * sp + tHat.x * 1.1,
              vy: Math.sin(a) * sp + tHat.y * 1.1,
              life: 1.0,
              size: 1.8 + Math.random() * 2.1,
              bright: i % 3 === 0,
            });
          }
        }

        // Severed tether brief recoil toward pivot
        if (snapAge > 0 && snapAge < 22) {
          const frac = Math.max(0, 1 - snapAge / 22);
          ctx.save();
          ctx.strokeStyle = pal.brass;
          ctx.globalAlpha = frac * 0.85;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(CX, CY);
          ctx.lineTo(CX + (rx - CX) * frac, CY + (ry - CY) * frac);
          ctx.stroke();

          // Glowing shockwave halo ring at snap point
          const ringR = 8 + (1 - frac) * 34;
          ctx.strokeStyle = pal.brass;
          ctx.globalAlpha = frac * 0.72;
          ctx.lineWidth = 2.4 * frac;
          ctx.beginPath();
          ctx.arc(rx, ry, ringR, 0, Math.PI * 2);
          ctx.stroke();

          const grad = ctx.createRadialGradient(rx, ry, 1, rx, ry, 24 * frac + 6);
          grad.addColorStop(0, "rgba(255, 224, 138, 0.75)");
          grad.addColorStop(0.5, pal.brassSoft);
          grad.addColorStop(1, "rgba(255, 224, 138, 0)");
          ctx.fillStyle = grad;
          ctx.globalAlpha = frac;
          ctx.beginPath();
          ctx.arc(rx, ry, 24 * frac + 6, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
          snapAge += 1;
        }

        for (const sp of sparks) {
          sp.x += sp.vx;
          sp.y += sp.vy;
          sp.vx *= 0.94;
          sp.vy *= 0.94;
          sp.life = Math.max(0, sp.life - 0.032);
          if (sp.life > 0) {
            ctx.save();
            ctx.globalAlpha = sp.life;
            ctx.shadowColor = pal.brass;
            ctx.shadowBlur = sp.bright ? 10 : 5;
            ctx.fillStyle = sp.bright ? "#FFF4CC" : pal.brass;
            ctx.beginPath();
            ctx.arc(sp.x, sp.y, sp.size * (0.5 + 0.5 * sp.life), 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
          }
        }

        const postIdx = Math.min(totalPost, Math.floor(cursor - totalPre));
        const curr = postTrail[postIdx];
        const postFrac = postIdx / Math.max(1, totalPost);

        // True Newtonian Tangent Cobalt Path
        ctx.save();
        ctx.strokeStyle = pal.cobalt;
        ctx.lineWidth = 3.5;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(postTrail[0].x, postTrail[0].y);
        for (let i = 1; i <= postIdx; i++) {
          ctx.lineTo(postTrail[i].x, postTrail[i].y);
        }
        ctx.stroke();
        ctx.restore();

        drawVelocityDecomposition(curr, false);

        ctx.fillStyle = pal.cobalt;
        ctx.beginPath();
        ctx.arc(curr.x, curr.y, 9.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = pal.bg;
        ctx.lineWidth = 2.2;
        ctx.stroke();

        if (postFrac > 0.34) {
          const midPt = postTrail[Math.floor(postIdx * 0.55)];
          drawLabelPill("Newtonian Tangent (F = 0)", midPt.x - 56, midPt.y - 18, pal.cobalt);
        }
      }
    };

    const totalFrames = preTrail.length - 1 + (postTrail.length - 1);

    const tick = () => {
      if (running) {
        const stepRate = slowMo ? 1.0 : 3.1;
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
  }, [
    sketchPts,
    revealed,
    running,
    slowMo,
    simKey,
    rk4Simulation,
    radius,
    speedMul,
    releaseDeg,
    showVectors,
    hoverGate,
    draggingGate,
    theta,
    rHat,
    tHat,
    rx,
    ry,
    hx,
    hy,
    analysis,
    theme,
  ]);

  const canvasCursor = draggingGate ? "grabbing" : hoverGate ? "grab" : "crosshair";

  return (
    <>
      {/* Commanding 2x Retina Interactive Canvas */}
      <div className="canvas-stage" style={{ cursor: canvasCursor }}>
        {/* Top-Left Floating Precision Telemetry Pill with RK4 Energy Drift */}
        <div className="hud-float top-left pointer-none">
          <span style={{ color: "var(--brass)" }}>PLATE I · RK4</span>
          <span>θ {releaseDeg}°</span>
          <span>v₀ {speedMul.toFixed(1)}×</span>
          <span style={{ color: "var(--emerald)" }} title="RK4 Relative Kinetic Energy Conservation Drift">
            ΔE/E₀ {formatSciDrift(rk4Simulation.maxDrift)}
          </span>
        </div>

        {/* Floating RMS Divergence & Energy Conservation Badge right on the chart once released */}
        {revealed && analysis && (
          <div className={`rms-badge ${analysis.aligned ? "aligned" : ""}`}>
            <div className="rms-badge-label">RMS L2 Divergence · RK4 Drift</div>
            <div className="rms-badge-value">
              {analysis.rmsPx.toFixed(1)} px{" "}
              <span style={{ fontSize: 11.5, fontWeight: 600 }}>({analysis.errorPct.toFixed(0)}% R)</span>
            </div>
            <div className="rms-badge-meta">
              Exit {analysis.exitDeg >= 0 ? "+" : ""}
              {analysis.exitDeg.toFixed(1)}° · ΔE/E₀ {formatSciDrift(rk4Simulation.maxDrift)} ·{" "}
              {analysis.archetypeLabel}
            </div>
          </div>
        )}

        {/* Bottom-Left Floating Minimal Legend */}
        <div className="hud-float bottom-left pointer-none" style={{ gap: 12 }}>
          <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
            <span className="swatch" style={{ background: "var(--vermilion)" }} /> Your Sketch
          </span>
          <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
            <span className="swatch" style={{ background: "var(--cobalt)" }} /> Tangent (vₓ, vᵧ)
          </span>
          <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
            <span className="swatch" style={{ background: "var(--brass)" }} /> Tension F_c → 0
          </span>
        </div>

        <canvas
          ref={canvasRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          onPointerLeave={() => {
            if (!draggingGate) setHoverGate(false);
          }}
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
              min={76}
              max={128}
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
            className={`btn-toggle-pill ${showVectors ? "active" : ""}`}
            onClick={() => {
              soundEngine.playDetent();
              setShowVectors((v) => !v);
            }}
            title="Toggle velocity (vₓ, vᵧ) and centripetal (F_c → 0) vector decomposition"
          >
            <Compass size={12} /> Vectors
          </button>

          <button
            className={`btn-toggle-pill ${slowMo ? "active" : ""}`}
            onClick={() => {
              soundEngine.playDetent();
              setSlowMo((s) => !s);
            }}
          >
            <Timer size={12} /> 0.35×
          </button>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
          {onShareProblem && (
            <button
              className={`btn btn-sm btn-ghost share-btn ${shareCopied ? "copied" : ""}`}
              onClick={() =>
                onShareProblem({
                  plate: "impetus",
                  impetus: { radius, speedMul, releaseDeg, showVectors },
                })
              }
              title="Copy shareable teacher problem link"
            >
              {shareCopied ? <Check size={12} /> : <Link2 size={12} />}
              {shareCopied ? "Copied" : "Share"}
            </button>
          )}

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
            <Play size={14} /> {hasCommitted && revealed ? "Replay" : "Release & Compare"}
          </button>
        </div>
      </div>

      {/* Whisper-Quiet Quick Sketch Archetypes (Keyboard / Trackpad Accessibility) */}
      <div
        className="bench-subdock"
        style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}
      >
        <span
          className="mono"
          style={{ fontSize: 10.5, color: "var(--ink-muted)", textTransform: "uppercase", letterSpacing: "0.05em" }}
        >
          Quick sketch ({releaseDeg}° gate):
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
