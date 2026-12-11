import React, { useEffect, useRef, useState } from "react";
import { Play, RotateCcw } from "lucide-react";

interface Props {
  onPredictCommit: (predictedCorrectly: boolean, confidence: number, misconceptionId: string | null) => void;
  hasCommitted: boolean;
}

type PathChoice = "tangent" | "curved" | "radial";

export const ImpetusLab: React.FC<Props> = ({ onPredictCommit, hasCommitted }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [choice, setChoice] = useState<PathChoice | null>(null);
  const [confidence, setConfidence] = useState<number>(80);
  const [running, setRunning] = useState(false);
  const [slowMo, setSlowMo] = useState(false);
  const [simKey, setSimKey] = useState(0);

  // Interactive click directly on canvas to pick trajectory visually!
  const handleCanvasClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * 580;
    const y = ((e.clientY - rect.top) / rect.height) * 340;
    const rx = 200;
    const ry = 105;
    const dx = x - rx;
    const dy = y - ry;
    if (dy < -18 && Math.abs(dx) < 90) {
      setChoice("radial");
    } else if (dx > 20 && dy > 26) {
      setChoice("curved");
    } else if (dx > 20) {
      setChoice("tangent");
    }
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const W = 580;
    const H = 340;
    canvas.width = W * dpr;
    canvas.height = H * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const cx = 200;
    const cy = 205;
    const R = 100;
    const releaseAngle = -Math.PI / 2;
    const rx = cx;
    const ry = cy - R;

    let animId = 0;
    let progress = 0;
    const sparks: { x: number; y: number; vx: number; vy: number; life: number }[] = [];
    let sparked = false;

    const drawArrow = (x1: number, y1: number, x2: number, y2: number, color: string, glow: string) => {
      const ang = Math.atan2(y2 - y1, x2 - x1);
      ctx.save();
      ctx.shadowColor = glow;
      ctx.shadowBlur = 12;
      ctx.strokeStyle = color;
      ctx.fillStyle = color;
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(x2, y2);
      ctx.lineTo(x2 - 9 * Math.cos(ang - 0.45), y2 - 9 * Math.sin(ang - 0.45));
      ctx.lineTo(x2 - 9 * Math.cos(ang + 0.45), y2 - 9 * Math.sin(ang + 0.45));
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    };

    const drawScene = (t: number) => {
      // Deep space observatory backdrop
      ctx.fillStyle = "#050912";
      ctx.fillRect(0, 0, W, H);

      // Precision polar + Cartesian faint grid
      ctx.strokeStyle = "rgba(56, 189, 248, 0.06)";
      ctx.lineWidth = 1;
      for (let x = 20; x < W; x += 28) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, H);
        ctx.stroke();
      }
      for (let y = 20; y < H; y += 28) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(W, y);
        ctx.stroke();
      }

      // Luminous orbit ring
      ctx.save();
      ctx.strokeStyle = "rgba(148, 163, 184, 0.28)";
      ctx.lineWidth = 1.8;
      ctx.setLineDash([6, 6]);
      ctx.beginPath();
      ctx.arc(cx, cy, R, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();

      // Central anchor hub
      ctx.save();
      ctx.shadowColor = "rgba(56, 189, 248, 0.6)";
      ctx.shadowBlur = 14;
      ctx.fillStyle = "#0ea5e9";
      ctx.beginPath();
      ctx.arc(cx, cy, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      ctx.font = "600 10.5px 'JetBrains Mono', monospace";
      ctx.fillStyle = "#64748b";
      ctx.fillText("PIVOT HUB", cx - 30, cy + 20);

      // Interactive target zones preview (3 clickable visual options right on canvas!)
      const options: { id: PathChoice; label: string; lx: number; ly: number }[] = [
        { id: "radial", label: "C · Radial", lx: rx + 14, ly: 32 },
        { id: "tangent", label: "B · Straight Tangent", lx: rx + 150, ly: ry - 12 },
        { id: "curved", label: "A · Curved Impetus", lx: rx + 135, ly: ry + 115 },
      ];

      for (const opt of options) {
        const active = choice === opt.id;
        ctx.save();
        ctx.strokeStyle = active
          ? opt.id === "tangent" && hasCommitted
            ? "#34d399"
            : "#fb7185"
          : "rgba(148, 163, 184, 0.22)";
        ctx.lineWidth = active ? 2.8 : 1.3;
        ctx.setLineDash(active ? [7, 5] : [3, 6]);
        if (active) {
          ctx.shadowColor = "#fb7185";
          ctx.shadowBlur = 12;
        }
        ctx.beginPath();
        ctx.moveTo(rx, ry);
        for (let s = 0; s <= 1; s += 0.04) {
          let gx = rx;
          let gy = ry;
          if (opt.id === "tangent") {
            gx = rx + s * 290;
            gy = ry;
          } else if (opt.id === "curved") {
            const a = -Math.PI / 2 + s * 1.48;
            const rGrow = R + s * 120;
            gx = cx + Math.cos(a) * rGrow;
            gy = cy + Math.sin(a) * rGrow;
          } else {
            gx = rx + s * 20;
            gy = ry - s * 86;
          }
          ctx.lineTo(gx, gy);
        }
        ctx.stroke();
        ctx.fillStyle = active ? "#fff" : "#64748b";
        ctx.font = active ? "700 11px 'JetBrains Mono', monospace" : "500 10px 'JetBrains Mono', monospace";
        ctx.fillText(opt.label, opt.lx, opt.ly);
        ctx.restore();
      }

      // Release gate beacon
      ctx.save();
      ctx.shadowColor = "#fbbf24";
      ctx.shadowBlur = 16;
      ctx.fillStyle = "#fbbf24";
      ctx.beginPath();
      ctx.arc(rx, ry, 5.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      ctx.fillStyle = "#fbbf24";
      ctx.font = "700 10.5px 'JetBrains Mono', monospace";
      ctx.fillText("RELEASE GATE (F_c → 0)", rx - 155, ry - 14);

      if (!running && !hasCommitted) {
        const preAngle = releaseAngle - 0.6;
        const px = cx + Math.cos(preAngle) * R;
        const py = cy + Math.sin(preAngle) * R;
        ctx.strokeStyle = "rgba(56, 189, 248, 0.7)";
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(px, py);
        ctx.stroke();

        ctx.save();
        ctx.shadowColor = "#38bdf8";
        ctx.shadowBlur = 18;
        ctx.fillStyle = "#38bdf8";
        ctx.beginPath();
        ctx.arc(px, py, 10, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        drawArrow(px, py, px + Math.cos(preAngle + Math.PI / 2) * 44, py + Math.sin(preAngle + Math.PI / 2) * 44, "#38bdf8", "#38bdf8");
        return;
      }

      if (t <= 1.0) {
        const a = releaseAngle - Math.PI * 1.45 * (1 - t);
        const px = cx + Math.cos(a) * R;
        const py = cy + Math.sin(a) * R;

        // Luminous orbital motion trail
        for (let k = 1; k <= 14; k++) {
          const ta = a - k * 0.055;
          ctx.fillStyle = `rgba(56, 189, 248, ${(1 - k / 15) * 0.35})`;
          ctx.beginPath();
          ctx.arc(cx + Math.cos(ta) * R, cy + Math.sin(ta) * R, 9 * (1 - k / 18), 0, Math.PI * 2);
          ctx.fill();
        }

        // Active tension tether + inward centripetal force vector
        ctx.strokeStyle = "#f8fafc";
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(px, py);
        ctx.stroke();

        // Centripetal force arrow inward (amber)
        drawArrow(px, py, px + (cx - px) * 0.35, py + (cy - py) * 0.35, "#fbbf24", "#fbbf24");
        // Tangential velocity arrow (cyan)
        drawArrow(px, py, px - Math.sin(a) * 46, py + Math.cos(a) * 46, "#38bdf8", "#38bdf8");

        ctx.save();
        ctx.shadowColor = "#38bdf8";
        ctx.shadowBlur = 20;
        ctx.fillStyle = "#e0f2fe";
        ctx.beginPath();
        ctx.arc(px, py, 9.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      } else {
        // Trigger golden snap sparks at exact release frame!
        if (!sparked) {
          sparked = true;
          for (let i = 0; i < 18; i++) {
            const sa = Math.random() * Math.PI * 2;
            const sp = 1.2 + Math.random() * 2.8;
            sparks.push({ x: rx, y: ry, vx: Math.cos(sa) * sp, vy: Math.sin(sa) * sp, life: 1.0 });
          }
        }
        for (const sp of sparks) {
          sp.x += sp.vx;
          sp.y += sp.vy;
          sp.life = Math.max(0, sp.life - 0.035);
          if (sp.life > 0) {
            ctx.fillStyle = `rgba(251, 191, 36, ${sp.life})`;
            ctx.beginPath();
            ctx.arc(sp.x, sp.y, 2.5 * sp.life, 0, Math.PI * 2);
            ctx.fill();
          }
        }

        const dt = Math.min(1.0, (t - 1.0) / 1.25);
        const tx = rx + dt * 290;
        const ty = ry;

        // Luminous ground-truth comet trail
        const grad = ctx.createLinearGradient(rx, ry, tx, ty);
        grad.addColorStop(0, "rgba(56, 189, 248, 0.15)");
        grad.addColorStop(1, "#38bdf8");
        ctx.save();
        ctx.shadowColor = "#38bdf8";
        ctx.shadowBlur = 16;
        ctx.strokeStyle = grad;
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(rx, ry);
        ctx.lineTo(tx, ty);
        ctx.stroke();
        ctx.restore();

        // Ground truth puck + velocity vector
        drawArrow(tx, ty, tx + 40, ty, "#38bdf8", "#38bdf8");
        ctx.save();
        ctx.shadowColor = "#38bdf8";
        ctx.shadowBlur = 22;
        ctx.fillStyle = "#e0f2fe";
        ctx.beginPath();
        ctx.arc(tx, ty, 9.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        // Ghost prediction puck + error vector connecting ghost to ground truth!
        if (choice && choice !== "tangent") {
          let gx = rx;
          let gy = ry;
          if (choice === "curved") {
            const a = -Math.PI / 2 + dt * 1.48;
            const rGrow = R + dt * 120;
            gx = cx + Math.cos(a) * rGrow;
            gy = cy + Math.sin(a) * rGrow;
          } else {
            gx = rx + dt * 20;
            gy = ry - dt * 86;
          }

          // Cognitive Conflict Error Distance dashed bridge
          ctx.save();
          ctx.strokeStyle = "rgba(251, 113, 133, 0.55)";
          ctx.setLineDash([3, 3]);
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.moveTo(tx, ty);
          ctx.lineTo(gx, gy);
          ctx.stroke();
          ctx.restore();

          ctx.save();
          ctx.shadowColor = "#fb7185";
          ctx.shadowBlur = 18;
          ctx.fillStyle = "rgba(251, 113, 133, 0.35)";
          ctx.strokeStyle = "#fb7185";
          ctx.lineWidth = 2.5;
          ctx.beginPath();
          ctx.arc(gx, gy, 9.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.restore();

          ctx.fillStyle = "#fb7185";
          ctx.font = "700 10.5px 'JetBrains Mono', monospace";
          ctx.fillText("COGNITIVE CONFLICT Δ", Math.min(W - 165, (tx + gx) / 2 - 40), Math.max(24, (ty + gy) / 2));
        }
      }
    };

    const tick = () => {
      if (running) {
        progress += slowMo ? 0.009 : 0.024;
        if (progress >= 2.35) {
          progress = 2.35;
          drawScene(progress);
          setRunning(false);
          return;
        }
        drawScene(progress);
        animId = requestAnimationFrame(tick);
      } else {
        drawScene(hasCommitted ? 2.35 : 0);
      }
    };

    tick();
    return () => cancelAnimationFrame(animId);
  }, [choice, running, hasCommitted, slowMo, simKey]);

  const handleCommit = () => {
    if (!choice) return;
    setRunning(true);
    setSimKey((k) => k + 1);
    const correct = choice === "tangent";
    const miscId = choice === "curved" ? "curvilinear-impetus" : choice === "radial" ? "radial-flinging" : null;
    onPredictCommit(correct, confidence, miscId);
  };

  return (
    <div>
      <div className="canvas-frame" style={{ cursor: "crosshair" }}>
        <span className="canvas-hud-pill">CLICK DIRECTLY ON CANVAS OR SELECT BELOW · NEWTON&apos;S 1ST LAW</span>
        <canvas ref={canvasRef} onClick={handleCanvasClick} style={{ aspectRatio: "580 / 340" }} />
      </div>

      <div className="legend-bar">
        <span className="legend-item">
          <span className="swatch" style={{ background: "#38bdf8", boxShadow: "0 0 8px #38bdf8" }} /> Ground-Truth Trajectory (F_net = 0)
        </span>
        <span className="legend-item">
          <span className="swatch" style={{ background: "#fb7185", boxShadow: "0 0 8px #fb7185" }} /> Your Predicted Ghost Path
        </span>
        <label style={{ marginLeft: "auto", display: "inline-flex", alignItems: "center", gap: 6, cursor: "pointer" }}>
          <input type="checkbox" checked={slowMo} onChange={(e) => setSlowMo(e.target.checked)} />
          0.35× Slow-Mo
        </label>
      </div>

      <div style={{ marginTop: 14 }}>
        <div className="choice-list">
          <button className={`choice-btn ${choice === "curved" ? "selected" : ""}`} onClick={() => setChoice("curved")}>
            <strong>A. Gradually widening curve</strong> — Keeps curving clockwise as acquired circular impetus fades.
          </button>
          <button className={`choice-btn ${choice === "tangent" ? "selected" : ""}`} onClick={() => setChoice("tangent")}>
            <strong>B. Straight horizontal tangent</strong> — Instant zero curvature along instantaneous velocity vector.
          </button>
          <button className={`choice-btn ${choice === "radial" ? "selected" : ""}`} onClick={() => setChoice("radial")}>
            <strong>C. Straight outward radially</strong> — Centrifugal force flings it straight up away from the hub.
          </button>
        </div>

        <div className="slider-block">
          <div className="slider-row">
            <span>Confidence Calibration (Brier Telemetry)</span>
            <span className="mono" style={{ color: "var(--cyan)" }}>{confidence}%</span>
          </div>
          <input type="range" min={10} max={100} step={5} value={confidence} onChange={(e) => setConfidence(Number(e.target.value))} />
        </div>

        <div style={{ display: "flex", gap: 10 }}>
          <button className="btn btn-primary" disabled={!choice} onClick={handleCommit}>
            <Play size={16} /> {hasCommitted ? "Re-test Prediction" : "Launch Counterfactual Simulation"}
          </button>
          {hasCommitted && (
            <button className="btn btn-secondary" onClick={() => { setRunning(true); setSimKey((k) => k + 1); }}>
              <RotateCcw size={15} /> Replay Snap
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
