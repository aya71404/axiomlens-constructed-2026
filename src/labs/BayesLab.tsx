import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { BarChart3, Check, Link2, Play, RotateCcw } from "lucide-react";
import { EmpiricalMetrics } from "../data/curriculum";
import { BayesShareConfig, SharePayload } from "../utils/shareCodec";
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
  initialConfig?: Partial<BayesShareConfig>;
  onConfigChange?: (cfg: BayesShareConfig) => void;
  onShareProblem?: (payload: SharePayload) => void;
  shareCopied?: boolean;
  hotkeySignal?: { kind: "run" | "reset"; seq: number } | null;
}

interface BayesPreset {
  id: string;
  label: string;
  conditionName: string;
  prevalencePct: number;
  sensitivityPct: number;
  falsePosPct: number;
}

type ParticleClass = "tp" | "fp" | "fn" | "tn";

interface Particle {
  index: number;
  personId: number; // 1..1000 deterministic census ID
  x: number;
  y: number;
  vx: number;
  vy: number;
  tx: number;
  ty: number;
  cls: ParticleClass;
  stiffness: number;
  trail: { x: number; y: number }[];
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
const COLS = 40;
const ROWS = 25;
const PAD_X = 32;
const PAD_TOP = 64;
const PAD_BOT = 46;

function describeParticle(p: Particle, revealed: boolean): {
  title: string;
  status: string;
  detail: string;
  colorVar: string;
} {
  if (!revealed) {
    return {
      title: `Person #${p.personId}`,
      status: "Unpartitioned Citizen",
      detail: "Partition cohort to inspect ground-truth condition & test outcome",
      colorVar: "var(--cobalt)",
    };
  }
  switch (p.cls) {
    case "tp":
      return {
        title: `Person #${p.personId}`,
        status: "Condition Present · True Positive",
        detail: "Test (+) · Actually has condition",
        colorVar: "var(--emerald)",
      };
    case "fp":
      return {
        title: `Person #${p.personId}`,
        status: "Healthy · False Positive",
        detail: "Test (+) · False alarm on healthy person",
        colorVar: "var(--vermilion)",
      };
    case "fn":
      return {
        title: `Person #${p.personId}`,
        status: "Condition Present · False Negative",
        detail: "Test (−) · Missed by screen",
        colorVar: "var(--brass)",
      };
    case "tn":
      return {
        title: `Person #${p.personId}`,
        status: "Healthy · True Negative",
        detail: "Test (−) · Correctly cleared",
        colorVar: "var(--ink-secondary)",
      };
  }
}

function formatRatio(odds: number): string {
  if (!Number.isFinite(odds) || odds <= 0) return "—";
  if (odds >= 1) return `${odds.toFixed(2)} : 1`;
  const inv = 1 / odds;
  return inv >= 100 ? `1 : ${Math.round(inv)}` : `1 : ${inv.toFixed(1)}`;
}

export const BayesLab: React.FC<Props> = ({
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
  const particlesRef = useRef<Particle[]>([]);

  const [presetId, setPresetId] = useState<string>(() => initialConfig?.presetId ?? "eddy1982");
  const [conditionName, setConditionName] = useState<string>(
    () => initialConfig?.conditionName ?? PRESETS[0].conditionName
  );
  const [prevalencePct, setPrevalencePct] = useState<number>(
    () => initialConfig?.prevalencePct ?? PRESETS[0].prevalencePct
  );
  const [sensitivityPct, setSensitivityPct] = useState<number>(
    () => initialConfig?.sensitivityPct ?? PRESETS[0].sensitivityPct
  );
  const [falsePosPct, setFalsePosPct] = useState<number>(
    () => initialConfig?.falsePosPct ?? PRESETS[0].falsePosPct
  );

  const [predPosterior, setPredPosterior] = useState<number>(75);
  const [revealed, setRevealed] = useState<boolean>(hasCommitted);
  const [showSplitBar, setShowSplitBar] = useState<boolean>(false);
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const [pinnedIdx, setPinnedIdx] = useState<number | null>(null);
  const [migrationSeed, setMigrationSeed] = useState<number>(0);

  // Sync external share/session config updates
  useEffect(() => {
    if (!initialConfig) return;
    if (initialConfig.presetId !== undefined) setPresetId(initialConfig.presetId);
    if (initialConfig.conditionName !== undefined) setConditionName(initialConfig.conditionName);
    if (initialConfig.prevalencePct !== undefined) setPrevalencePct(initialConfig.prevalencePct);
    if (initialConfig.sensitivityPct !== undefined) setSensitivityPct(initialConfig.sensitivityPct);
    if (initialConfig.falsePosPct !== undefined) setFalsePosPct(initialConfig.falsePosPct);
  }, [
    initialConfig?.presetId,
    initialConfig?.conditionName,
    initialConfig?.prevalencePct,
    initialConfig?.sensitivityPct,
    initialConfig?.falsePosPct,
  ]);

  useEffect(() => {
    onConfigChange?.({
      presetId,
      conditionName,
      prevalencePct,
      sensitivityPct,
      falsePosPct,
    });
  }, [presetId, conditionName, prevalencePct, sensitivityPct, falsePosPct, onConfigChange]);

  const applyPreset = (p: BayesPreset) => {
    soundEngine.playDetent(true);
    setPresetId(p.id);
    setConditionName(p.conditionName);
    setPrevalencePct(p.prevalencePct);
    setSensitivityPct(p.sensitivityPct);
    setFalsePosPct(p.falsePosPct);
    setPinnedIdx(null);
    setMigrationSeed((s) => s + 1);
  };

  const stats = useMemo(() => {
    const prev = Math.max(0.0001, Math.min(0.5, prevalencePct / 100));
    const sens = Math.max(0.01, Math.min(0.999, sensitivityPct / 100));
    const fpr = Math.max(0.0005, Math.min(0.5, falsePosPct / 100));

    const exactTpRate = prev * sens;
    const exactFpRate = (1 - prev) * fpr;
    const exactPpv = (exactTpRate / (exactTpRate + exactFpRate)) * 100;

    // Likelihood Ratio & Log-Odds Bayesian Update
    const lrPlus = sens / fpr;
    const lrMinus = (1 - sens) / Math.max(1e-6, 1 - fpr);
    const priorOdds = prev / (1 - prev);
    const posteriorOdds = priorOdds * lrPlus;
    const logPriorOdds = Math.log(priorOdds);
    const logLrPlus = Math.log(lrPlus);
    const logPostOdds = logPriorOdds + logLrPlus;

    const cohortN = prevalencePct < 0.3 ? 10000 : 1000;
    const exactTpCohort = exactTpRate * cohortN;
    const exactFpCohort = exactFpRate * cohortN;

    const N = 1000;
    const tp = Math.min(N, Math.max(exactTpRate > 0 ? 1 : 0, Math.round(exactTpRate * N)));
    const fp = Math.min(N - tp, Math.max(exactFpRate > 0 ? 1 : 0, Math.round(exactFpRate * N)));
    const fn = Math.min(N - tp - fp, Math.round(prev * (1 - sens) * N));
    const tn = Math.max(0, N - tp - fp - fn);

    return {
      N,
      tp,
      fp,
      fn,
      tn,
      ppv: exactPpv,
      cohortN,
      exactTpCohort,
      exactFpCohort,
      lrPlus,
      lrMinus,
      priorOdds,
      posteriorOdds,
      logPriorOdds,
      logLrPlus,
      logPostOdds,
    };
  }, [prevalencePct, sensitivityPct, falsePosPct]);

  // Rebuild / re-target spring particles when cohort stats or reveal state changes
  useEffect(() => {
    const cellW = (W - PAD_X * 2) / COLS;
    const cellH = (H - PAD_TOP - PAD_BOT) / ROWS;

    const existing = particlesRef.current;
    const nextParticles: Particle[] = Array.from({ length: 1000 }, (_, i) => {
      const gx = PAD_X + (i % COLS) * cellW + cellW * 0.5;
      const gy = PAD_TOP + Math.floor(i / COLS) * cellH + cellH * 0.5;
      const cls: ParticleClass =
        i < stats.tp
          ? "tp"
          : i < stats.tp + stats.fp
            ? "fp"
            : i < stats.tp + stats.fp + stats.fn
              ? "fn"
              : "tn";
      // Bijective deterministic person ID 1..1000 (gcd(263, 1000) = 1)
      const personId = ((i * 263 + 17) % 1000) + 1;
      const prevP = existing[i];
      const scatteredX = PAD_X + (((i * 73 + 19 + migrationSeed * 31) % 997) / 997) * (W - PAD_X * 2);
      const scatteredY = PAD_TOP + (((i * 191 + 41 + migrationSeed * 53) % 991) / 991) * (H - PAD_TOP - PAD_BOT);

      // When newly revealed or cohort re-partitioned, launch smoothly from scattered census spots with spring momentum!
      const startX = revealed ? (prevP && prevP.cls === cls && migrationSeed === 0 ? prevP.x : scatteredX) : gx;
      const startY = revealed ? (prevP && prevP.cls === cls && migrationSeed === 0 ? prevP.y : scatteredY) : gy;

      return {
        index: i,
        personId,
        x: startX,
        y: startY,
        vx: 0,
        vy: 0,
        tx: gx,
        ty: gy,
        cls,
        stiffness: 0.085 + ((i * 37) % 17) * 0.0022,
        trail: [],
      };
    });

    particlesRef.current = nextParticles;
  }, [stats.tp, stats.fp, stats.fn, stats.tn, revealed, migrationSeed]);

  const activeInspectIdx = hoveredIdx !== null ? hoveredIdx : pinnedIdx;

  // Render & spring-physics animation loop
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

    const cellH = (H - PAD_TOP - PAD_BOT) / ROWS;
    let frame = 0;
    let animId = 0;

    const classColor = (cls: ParticleClass): string => {
      if (cls === "tp") return pal.emerald;
      if (cls === "fp") return pal.vermilion;
      if (cls === "fn") return pal.brass;
      return pal.inkMuted;
    };

    const drawSplitBarOverlay = () => {
      const boxW = W - PAD_X * 2 - 20;
      const boxH = 128;
      const bx = PAD_X + 10;
      const by = H - boxH - 50;

      ctx.save();
      ctx.fillStyle = pal.hudBg;
      ctx.strokeStyle = pal.hudBorder;
      ctx.lineWidth = 1.2;
      ctx.shadowColor = "rgba(0,0,0,0.12)";
      ctx.shadowBlur = 16;
      ctx.beginPath();
      ctx.roundRect(bx, by, boxW, boxH, 10);
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.stroke();

      const innerX = bx + 16;
      const innerW = boxW - 32;

      ctx.font = "700 10px 'IBM Plex Mono', monospace";
      ctx.fillStyle = pal.brass;
      ctx.fillText("NATURAL-FREQUENCY SPLIT-BAR OVERLAY (N = 1,000)", innerX, by + 20);

      // Bar 1: Population Base Rate Split
      const condCount = stats.tp + stats.fn;
      const healthyCount = stats.fp + stats.tn;
      const condW = Math.max(8, (condCount / 1000) * innerW);
      const bar1Y = by + 30;
      const barH = 22;

      ctx.fillStyle = pal.emerald;
      ctx.globalAlpha = 0.85;
      ctx.beginPath();
      ctx.roundRect(innerX, bar1Y, condW, barH, [4, 0, 0, 4]);
      ctx.fill();

      ctx.fillStyle = pal.tnDot;
      ctx.globalAlpha = 0.9;
      ctx.beginPath();
      ctx.roundRect(innerX + condW + 2, bar1Y, Math.max(4, innerW - condW - 2), barH, [0, 4, 4, 0]);
      ctx.fill();

      ctx.globalAlpha = 1;
      ctx.font = "600 10px 'IBM Plex Mono', monospace";
      ctx.fillStyle = pal.ink;
      ctx.fillText(
        `Base Rate: ${condCount} Condition (${prevalencePct.toFixed(2)}%) vs ${healthyCount} Healthy`,
        innerX + 8,
        bar1Y + 14.5
      );

      // Bar 2: Positive Tests Split (TP vs FP)
      const totalPos = Math.max(1, stats.tp + stats.fp);
      const tpFrac = stats.tp / totalPos;
      const tpW = Math.max(10, tpFrac * innerW);
      const bar2Y = by + 74;

      ctx.font = "700 10px 'IBM Plex Mono', monospace";
      ctx.fillStyle = pal.cobalt;
      ctx.fillText(
        revealed
          ? `POSITIVE TESTS ONLY (${totalPos} / 1,000) → ${stats.tp} TP (${stats.ppv.toFixed(1)}%) vs ${stats.fp} FP (${(100 - stats.ppv).toFixed(1)}%)`
          : "POSITIVE TESTS SPLIT (Partition cohort to unlock exact TP vs FP bar)",
        innerX,
        bar2Y - 6
      );

      if (revealed) {
        ctx.fillStyle = pal.emerald;
        ctx.globalAlpha = 0.92;
        ctx.beginPath();
        ctx.roundRect(innerX, bar2Y, tpW, barH + 4, [5, 0, 0, 5]);
        ctx.fill();

        ctx.fillStyle = pal.vermilion;
        ctx.globalAlpha = 0.86;
        ctx.beginPath();
        ctx.roundRect(innerX + tpW + 2, bar2Y, Math.max(4, innerW - tpW - 2), barH + 4, [0, 5, 5, 0]);
        ctx.fill();

        ctx.globalAlpha = 1;
        ctx.font = "700 10.5px 'IBM Plex Mono', monospace";
        ctx.fillStyle = "#FFFFFF";
        if (tpW > 56) {
          ctx.fillText(`TP ${stats.tp}`, innerX + 8, bar2Y + 17);
        }
        if (innerW - tpW > 80) {
          ctx.fillText(`FP ${stats.fp} (${(100 - stats.ppv).toFixed(1)}%)`, innerX + tpW + 10, bar2Y + 17);
        }
      } else {
        ctx.fillStyle = pal.bgSubtle;
        ctx.strokeStyle = pal.cobalt;
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.roundRect(innerX, bar2Y, innerW, barH + 4, 5);
        ctx.fill();
        ctx.stroke();
        ctx.setLineDash([]);
      }
      ctx.restore();
    };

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
        PAD_X,
        28
      );

      ctx.font = "500 13.5px 'Newsreader', Georgia, serif";
      ctx.fillStyle = pal.inkMuted;
      ctx.fillText(
        revealed
          ? `${conditionName} · Hover or click any person to inspect · ${stats.exactTpCohort.toFixed(1)} TP / ${(stats.exactTpCohort + stats.exactFpCohort).toFixed(1)} Pos per ${stats.cohortN.toLocaleString()}`
          : `${conditionName} — someone tests POSITIVE. Estimate P(Condition | +) below, then partition.`,
        PAD_X,
        47
      );

      const particles = particlesRef.current;
      let moving = false;

      // Pass 1: Update spring physics + draw subtle migration trails
      for (const p of particles) {
        const dx = p.tx - p.x;
        const dy = p.ty - p.y;
        p.vx = (p.vx + dx * p.stiffness) * 0.72;
        p.vy = (p.vy + dy * p.stiffness) * 0.72;
        p.x += p.vx;
        p.y += p.vy;

        const speed = Math.hypot(p.vx, p.vy);
        const dist = Math.hypot(dx, dy);
        if (dist > 0.35 || speed > 0.22) {
          moving = true;
          if (revealed && speed > 0.55) {
            p.trail.push({ x: p.x, y: p.y });
            if (p.trail.length > 6) p.trail.shift();
          }
        } else {
          p.x = p.tx;
          p.y = p.ty;
          p.vx = 0;
          p.vy = 0;
          if (p.trail.length > 0) p.trail.shift();
        }

        // Subtle translucent spring migration trail
        if (revealed && p.trail.length >= 2 && (p.cls === "tp" || p.cls === "fp" || p.cls === "fn" || speed > 2.2)) {
          ctx.save();
          ctx.strokeStyle = classColor(p.cls);
          ctx.lineWidth = p.cls === "tp" ? 2.1 : p.cls === "fp" ? 1.6 : 1.0;
          ctx.lineCap = "round";
          ctx.globalAlpha = p.cls === "tn" ? 0.12 : 0.28;
          ctx.beginPath();
          ctx.moveTo(p.trail[0].x, p.trail[0].y);
          for (let t = 1; t < p.trail.length; t++) {
            ctx.lineTo(p.trail[t].x, p.trail[t].y);
          }
          ctx.lineTo(p.x, p.y);
          ctx.stroke();
          ctx.restore();
        }
      }

      // Pass 2: Draw the 1,000 citizens
      for (const p of particles) {
        const isInspected = activeInspectIdx === p.index;

        if (!revealed) {
          ctx.fillStyle = isInspected ? pal.cobalt : pal.uncommittedDot;
          ctx.beginPath();
          ctx.arc(p.x, p.y, isInspected ? 4.4 : 2.7, 0, Math.PI * 2);
          ctx.fill();
        } else if (p.cls === "tp") {
          ctx.fillStyle = pal.emeraldSoft;
          ctx.beginPath();
          ctx.arc(p.x, p.y, isInspected ? 8.4 : 6.2, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = pal.emerald;
          ctx.beginPath();
          ctx.arc(p.x, p.y, isInspected ? 4.8 : 4.1, 0, Math.PI * 2);
          ctx.fill();
        } else if (p.cls === "fp") {
          ctx.fillStyle = pal.vermilion;
          ctx.beginPath();
          ctx.arc(p.x, p.y, isInspected ? 5.2 : 3.8, 0, Math.PI * 2);
          ctx.fill();
        } else if (p.cls === "fn") {
          ctx.fillStyle = pal.brass;
          const sz = isInspected ? 7.2 : 5.6;
          ctx.fillRect(p.x - sz / 2, p.y - sz / 2, sz, sz);
        } else {
          ctx.fillStyle = isInspected ? pal.inkSoft : pal.tnDot;
          ctx.beginPath();
          ctx.arc(p.x, p.y, isInspected ? 4.0 : 2.2, 0, Math.PI * 2);
          ctx.fill();
        }

        // Crisp inspection spotlight reticle
        if (isInspected) {
          const ringColor = !revealed ? pal.cobalt : classColor(p.cls);
          ctx.save();
          ctx.strokeStyle = ringColor;
          ctx.lineWidth = 1.8;
          ctx.beginPath();
          ctx.arc(p.x, p.y, 9.5, 0, Math.PI * 2);
          ctx.stroke();
          ctx.strokeStyle = pal.bg;
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.arc(p.x, p.y, 11.2, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }
      }

      // Crisp Positive-Test Blueprint Bracket
      if (revealed && frame > 6) {
        const posRows = Math.max(1, Math.ceil((stats.tp + stats.fp) / COLS));
        ctx.save();
        ctx.strokeStyle = pal.cobalt;
        ctx.lineWidth = 1.6;
        ctx.setLineDash([6, 4]);
        ctx.strokeRect(PAD_X - 6, PAD_TOP - 6, W - PAD_X * 2 + 12, posRows * cellH + 12);
        ctx.setLineDash([]);

        if (!showSplitBar) {
          const badgeY = Math.min(H - 46, PAD_TOP + posRows * cellH + 22);
          const label = `ALL POSITIVE TESTS (${stats.tp + stats.fp} / 1,000) ⇒ P(Condition | +) = ${stats.ppv.toFixed(1)}%`;
          ctx.font = "700 11px 'IBM Plex Mono', monospace";
          const tw = ctx.measureText(label).width;
          ctx.fillStyle = pal.hudBg;
          ctx.strokeStyle = pal.cobalt;
          ctx.lineWidth = 1.1;
          ctx.beginPath();
          ctx.roundRect(PAD_X - 6, badgeY - 14, tw + 16, 21, 5);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = pal.cobalt;
          ctx.fillText(label, PAD_X + 2, badgeY);
        }
        ctx.restore();
      }

      if (showSplitBar) {
        drawSplitBarOverlay();
      }

      frame += 1;
      if (moving && frame < 95) {
        animId = requestAnimationFrame(draw);
      }
    };

    draw();
    return () => cancelAnimationFrame(animId);
  }, [
    stats,
    revealed,
    conditionName,
    prevalencePct,
    sensitivityPct,
    falsePosPct,
    theme,
    showSplitBar,
    activeInspectIdx,
    migrationSeed,
  ]);

  const findNearestParticle = useCallback((clientX: number, clientY: number): number | null => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    const cx = ((clientX - rect.left) / rect.width) * W;
    const cy = ((clientY - rect.top) / rect.height) * H;
    const particles = particlesRef.current;
    let bestIdx: number | null = null;
    let bestDistSq = 15 * 15;
    for (let i = 0; i < particles.length; i++) {
      const dx = particles[i].x - cx;
      const dy = particles[i].y - cy;
      const d2 = dx * dx + dy * dy;
      if (d2 < bestDistSq) {
        bestDistSq = d2;
        bestIdx = i;
      }
    }
    return bestIdx;
  }, []);

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const idx = findNearestParticle(e.clientX, e.clientY);
    if (idx !== hoveredIdx) {
      setHoveredIdx(idx);
    }
  };

  const handleCanvasClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const idx = findNearestParticle(e.clientX, e.clientY);
    if (idx !== null) {
      soundEngine.playDetent();
      setPinnedIdx((prev) => (prev === idx ? null : idx));
    } else {
      setPinnedIdx(null);
    }
  };

  const handleCommit = useCallback(() => {
    setRevealed(true);
    setMigrationSeed((s) => s + 1);
    const diff = Math.abs(predPosterior - stats.ppv);
    const correct = diff <= 11;
    const miscId = !correct ? (predPosterior >= 45 ? "base-rate-neglect" : "prosecutor-fallacy") : null;

    if (correct) soundEngine.playChime();
    else soundEngine.playConflict();

    onPredictCommit(correct, confidence, miscId, {
      label: correct ? "Calibrated Posterior" : predPosterior >= 45 ? "Base-Rate Neglect" : "Prior Drift",
      summary: `Predicted ${predPosterior}% vs Exact ${stats.ppv.toFixed(1)}% (Δ ${diff.toFixed(1)} pts · LR+ ${stats.lrPlus.toFixed(1)}×)`,
      divergencePct: Number(diff.toFixed(1)),
      predictedValue: `${predPosterior}%`,
      groundTruthValue: `${stats.ppv.toFixed(1)}%`,
    });
  }, [predPosterior, stats.ppv, stats.lrPlus, confidence, onPredictCommit]);

  const handleReset = useCallback(() => {
    soundEngine.playDetent(true);
    setRevealed(false);
    setPinnedIdx(null);
    setShowSplitBar(false);
    setMigrationSeed((s) => s + 1);
  }, []);

  const lastHotkeySeqRef = useRef<number>(0);
  useEffect(() => {
    if (!hotkeySignal || hotkeySignal.seq === lastHotkeySeqRef.current) return;
    lastHotkeySeqRef.current = hotkeySignal.seq;
    if (hotkeySignal.kind === "run") handleCommit();
    else if (hotkeySignal.kind === "reset") handleReset();
  }, [hotkeySignal, handleCommit, handleReset]);

  const diffPts = Math.abs(predPosterior - stats.ppv);
  const alignedNow = diffPts <= 11;
  const inspectedParticle =
    activeInspectIdx !== null ? particlesRef.current[activeInspectIdx] ?? null : null;
  const inspectedInfo = inspectedParticle ? describeParticle(inspectedParticle, revealed) : null;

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

        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
          <button
            className={`btn-toggle-pill ${showSplitBar ? "active" : ""}`}
            onClick={() => {
              soundEngine.playDetent();
              setShowSplitBar((s) => !s);
            }}
            title="Toggle translucent natural-frequency proportional split-bar overlay"
          >
            <BarChart3 size={12} /> Split-Bar
          </button>
        </div>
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
      <div className="canvas-stage" style={{ cursor: hoveredIdx !== null ? "pointer" : "default" }}>
        {revealed && (
          <div className={`rms-badge ${alignedNow ? "aligned" : ""}`}>
            <div className="rms-badge-label">Posterior Divergence</div>
            <div className="rms-badge-value">
              Est {predPosterior}% vs {stats.ppv.toFixed(1)}%
            </div>
            <div className="rms-badge-meta">Δ {diffPts.toFixed(1)} percentage pts</div>
          </div>
        )}

        {/* Individual Person Inspector Pill (Hover or Click any of the 1,000 dots) */}
        {inspectedInfo && (
          <div
            className="hud-float bottom-right pointer-none"
            style={{
              borderLeft: `3px solid ${inspectedInfo.colorVar}`,
              flexDirection: "column",
              alignItems: "flex-start",
              gap: 2,
              padding: "6px 10px",
              maxWidth: 320,
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 6, color: "var(--ink)" }}>
              <strong>{inspectedInfo.title}</strong>
              <span style={{ color: inspectedInfo.colorVar }}>— {inspectedInfo.status}</span>
            </div>
            <div style={{ fontSize: 10, color: "var(--ink-muted)", fontWeight: 500 }}>
              {inspectedInfo.detail}
              {pinnedIdx !== null && hoveredIdx === null ? " · Pinned" : ""}
            </div>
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

        <canvas
          ref={canvasRef}
          onPointerMove={handlePointerMove}
          onPointerLeave={() => setHoveredIdx(null)}
          onClick={handleCanvasClick}
          style={{ aspectRatio: `${W} / ${H}`, minHeight: 425 }}
        />
      </div>

      {/* Slim Precision Prediction Dock */}
      <div className="bench-dock">
        <div style={{ flex: 1, minWidth: 230, display: "flex", alignItems: "center", gap: 12 }}>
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

        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
          {onShareProblem && (
            <button
              className={`btn btn-sm btn-ghost share-btn ${shareCopied ? "copied" : ""}`}
              onClick={() =>
                onShareProblem({
                  plate: "bayes",
                  bayes: { presetId, conditionName, prevalencePct, sensitivityPct, falsePosPct },
                })
              }
              title="Copy shareable teacher problem link"
            >
              {shareCopied ? <Check size={12} /> : <Link2 size={12} />}
              {shareCopied ? "Copied" : "Share"}
            </button>
          )}
          {revealed && (
            <button className="btn btn-sm btn-ghost" onClick={handleReset} title="Reset cohort">
              <RotateCcw size={13} />
            </button>
          )}
          <button className="btn btn-primary" onClick={handleCommit}>
            <Play size={14} /> {revealed ? "Re-Partition" : "Partition 1,000 Cohort"}
          </button>
        </div>
      </div>

      {/* Compact Likelihood Ratio (LR+ = TPR/FPR) & Log-Odds Bayesian Update Strip */}
      <div className="bench-subdock bayes-odds-strip mono">
        <span>
          <strong style={{ color: "var(--brass)" }}>LR+</strong> = TPR/FPR ={" "}
          <strong style={{ color: "var(--ink)" }}>{stats.lrPlus.toFixed(2)}×</strong>
        </span>
        <span className="odds-sep">·</span>
        <span>
          Prior Odds <strong style={{ color: "var(--ink)" }}>{formatRatio(stats.priorOdds)}</strong>
        </span>
        <span className="odds-sep">·</span>
        {revealed ? (
          <>
            <span>
              ln(Odds):{" "}
              <strong style={{ color: "var(--ink-secondary)" }}>{stats.logPriorOdds.toFixed(2)}</strong> +{" "}
              <strong style={{ color: "var(--brass)" }}>{stats.logLrPlus.toFixed(2)}</strong> ={" "}
              <strong style={{ color: "var(--cobalt)" }}>{stats.logPostOdds.toFixed(2)}</strong>
            </span>
            <span className="odds-sep">·</span>
            <span>
              Post Odds <strong style={{ color: "var(--emerald)" }}>{formatRatio(stats.posteriorOdds)}</strong>
            </span>
          </>
        ) : (
          <span style={{ color: "var(--ink-muted)" }}>
            ln(Prior) {stats.logPriorOdds.toFixed(2)} + ln(LR+) {stats.logLrPlus.toFixed(2)} →{" "}
            <em>Partition to reveal posterior odds</em>
          </span>
        )}
      </div>
    </>
  );
};
