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

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const W = canvas.width;
    const H = canvas.height;
    const cx = 195;
    const cy = 190;
    const R = 92;
    const releaseAngle = -Math.PI / 2; // Top of circle (moving left/right: clockwise -> moving RIGHT!)

    let animId = 0;
    let progress = 0; // 0..1 orbit, 1..2.3 post-release flight

    const drawScene = (t: number) => {
      ctx.clearRect(0, 0, W, H);

      // Millimeter grid
      ctx.strokeStyle = "rgba(20,25,35,0.05)";
      ctx.lineWidth = 1;
      for (let x = 0; x < W; x += 24) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, H);
        ctx.stroke();
      }
      for (let y = 0; y < H; y += 24) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(W, y);
        ctx.stroke();
      }

      // Orbit track
      ctx.strokeStyle = "#cbd5e1";
      ctx.lineWidth = 2;
      ctx.setLineDash([5, 5]);
      ctx.beginPath();
      ctx.arc(cx, cy, R, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      // Release point marker (top of circle)
      const rx = cx;
      const ry = cy - R;
      ctx.fillStyle = "#141923";
      ctx.beginPath();
      ctx.arc(cx, cy, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.font = "600 11px 'JetBrains Mono', monospace";
      ctx.fillStyle = "#64748b";
      ctx.fillText("HUB", cx - 12, cy + 20);

      // Scissors / Release Gate marker
      ctx.fillStyle = "#d97706";
      ctx.beginPath();
      ctx.arc(rx, ry, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#b45309";
      ctx.fillText("TETHER SNAPS HERE", rx - 58, ry - 14);

      // Preview selected hypothesis curve (before & during simulation)
      if (choice) {
        ctx.save();
        ctx.strokeStyle = choice === "tangent" && hasCommitted ? "#059669" : "#e11d48";
        ctx.lineWidth = 2.5;
        ctx.setLineDash([7, 6]);
        ctx.beginPath();
        ctx.moveTo(rx, ry);
        for (let s = 0; s <= 1; s += 0.04) {
          let gx = rx;
          let gy = ry;
          if (choice === "tangent") {
            gx = rx + s * 255;
            gy = ry;
          } else if (choice === "curved") {
            // Curvilinear impetus ghost spiral
            const a = -Math.PI / 2 + s * 1.45;
            const rGrow = R + s * 115;
            gx = cx + Math.cos(a) * rGrow;
            gy = cy + Math.sin(a) * rGrow;
          } else {
            // Radial outward ghost
            gx = rx + s * 25;
            gy = ry - s * 86;
          }
          ctx.lineTo(gx, gy);
        }
        ctx.stroke();
        ctx.restore();
      }

      if (!running && !hasCommitted) {
        // Resting preview puck approaching release
        const preAngle = releaseAngle - 0.55;
        const px = cx + Math.cos(preAngle) * R;
        const py = cy + Math.sin(preAngle) * R;
        ctx.strokeStyle = "#475569";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(px, py);
        ctx.stroke();

        ctx.fillStyle = "#1d4ed8";
        ctx.beginPath();
        ctx.arc(px, py, 10, 0, Math.PI * 2);
        ctx.fill();

        // Clockwise direction arrow
        ctx.fillStyle = "#1d4ed8";
        ctx.font = "600 11px 'Plus Jakarta Sans', sans-serif";
        ctx.fillText("Clockwise spin (v →)", px - 22, py - 18);
        return;
      }

      // Active or completed simulation
      if (t <= 1.0) {
        const a = releaseAngle - Math.PI * 1.35 * (1 - t);
        const px = cx + Math.cos(a) * R;
        const py = cy + Math.sin(a) * R;

        // Tether intact
        ctx.strokeStyle = "#141923";
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(px, py);
        ctx.stroke();

        // Puck
        ctx.fillStyle = "#1d4ed8";
        ctx.beginPath();
        ctx.arc(px, py, 10, 0, Math.PI * 2);
        ctx.fill();

        // Instantaneous velocity vector (tangent)
        const vx = -Math.sin(a) * 42;
        const vy = Math.cos(a) * 42;
        ctx.strokeStyle = "#1d4ed8";
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(px, py);
        ctx.lineTo(px + vx, py + vy);
        ctx.stroke();
      } else {
        const dt = Math.min(1.0, (t - 1.0) / 1.25);

        // Ground-truth straight tangent trail (Newton's 1st Law: F_net = 0 -> constant velocity vector)
        const tx = rx + dt * 255;
        const ty = ry;

        ctx.strokeStyle = "#1d4ed8";
        ctx.lineWidth = 3.5;
        ctx.beginPath();
        ctx.moveTo(rx, ry);
        ctx.lineTo(tx, ty);
        ctx.stroke();

        // Ground truth puck
        ctx.fillStyle = "#1d4ed8";
        ctx.beginPath();
        ctx.arc(tx, ty, 10, 0, Math.PI * 2);
        ctx.fill();

        // Velocity vector arrow
        ctx.strokeStyle = "#1d4ed8";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(tx, ty);
        ctx.lineTo(tx + 36, ty);
        ctx.stroke();
        ctx.fillStyle = "#1d4ed8";
        ctx.font = "700 11px 'JetBrains Mono', monospace";
        ctx.fillText("GROUND TRUTH: F_net = 0 (Straight Tangent)", Math.min(W - 280, rx + 18), ry + 26);

        // Ghost puck along learner's predicted path if wrong
        if (choice && choice !== "tangent") {
          let gx = rx;
          let gy = ry;
          if (choice === "curved") {
            const a = -Math.PI / 2 + dt * 1.45;
            const rGrow = R + dt * 115;
            gx = cx + Math.cos(a) * rGrow;
            gy = cy + Math.sin(a) * rGrow;
          } else {
            gx = rx + dt * 25;
            gy = ry - dt * 86;
          }
          ctx.fillStyle = "rgba(225, 29, 72, 0.25)";
          ctx.strokeStyle = "#e11d48";
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(gx, gy, 10, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = "#e11d48";
          ctx.fillText("YOUR GHOST PREDICTION", Math.max(12, Math.min(W - 170, gx - 40)), Math.max(24, gy + 24));
        }
      }
    };

    const tick = () => {
      if (running) {
        progress += slowMo ? 0.008 : 0.022;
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

  const handleReplay = () => {
    setRunning(true);
    setSimKey((k) => k + 1);
  };

  return (
    <div>
      <div className="canvas-frame">
        <canvas ref={canvasRef} width={540} height={310} />
      </div>

      <div className="legend-bar">
        <span className="legend-item">
          <span className="swatch" style={{ background: "#1d4ed8" }} /> Ground-Truth Newtonian Trajectory
        </span>
        <span className="legend-item">
          <span className="swatch" style={{ background: "#e11d48" }} /> Your Predicted Ghost Path
        </span>
        <label style={{ marginLeft: "auto", display: "inline-flex", alignItems: "center", gap: 6, cursor: "pointer" }}>
          <input type="checkbox" checked={slowMo} onChange={(e) => setSlowMo(e.target.checked)} />
          Slow-Mo Inspection
        </label>
      </div>

      <div style={{ marginTop: 16 }}>
        <strong style={{ fontSize: 14 }}>
          1. Commit Your Prediction: A frictionless puck spins clockwise on a tether. The tether snaps cleanly at the very top. Which path does it follow?
        </strong>
        <div className="choice-list">
          <button
            className={`choice-btn ${choice === "curved" ? "selected" : ""}`}
            onClick={() => setChoice("curved")}
          >
            <strong>A. Gradually widening curve</strong> — It keeps curving clockwise for a moment as its "circular momentum" fades.
          </button>
          <button
            className={`choice-btn ${choice === "tangent" ? "selected" : ""}`}
            onClick={() => setChoice("tangent")}
          >
            <strong>B. Straight horizontal tangent (rightward)</strong> — Instant zero curvature along its velocity vector at release.
          </button>
          <button
            className={`choice-btn ${choice === "radial" ? "selected" : ""}`}
            onClick={() => setChoice("radial")}
          >
            <strong>C. Straight outward radially (upward)</strong> — Centrifugal force flings it straight away from the center hub.
          </button>
        </div>

        <div className="slider-block">
          <div className="slider-row">
            <span>Confidence Calibration (used to compute Brier Score)</span>
            <span className="mono">{confidence}%</span>
          </div>
          <input type="range" min={10} max={100} step={5} value={confidence} onChange={(e) => setConfidence(Number(e.target.value))} />
        </div>

        <div style={{ display: "flex", gap: 10 }}>
          <button className="btn btn-primary" disabled={!choice} onClick={handleCommit}>
            <Play size={16} /> {hasCommitted ? "Re-test Prediction" : "Run Counterfactual Simulation"}
          </button>
          {hasCommitted && (
            <button className="btn btn-secondary" onClick={handleReplay}>
              <RotateCcw size={15} /> Replay Motion
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
