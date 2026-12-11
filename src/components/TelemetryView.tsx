import React, { useState } from "react";
import { Award, Download, Printer } from "lucide-react";
import { LabAttempt, LabId, MISCONCEPTIONS } from "../data/curriculum";
import { soundEngine } from "../utils/soundEngine";
import { CANVAS_PALETTES, ThemeMode } from "../utils/theme";

interface Props {
  attempts: Record<LabId, LabAttempt | undefined>;
  theme: ThemeMode;
}

const LAB_TITLES: Record<LabId, { title: string; domain: string; citation: string }> = {
  impetus: {
    title: "Plate I · Orbital Release Lab (RK4 Sketch-to-Truth)",
    domain: "Physics",
    citation: "Hestenes, Wells & Swackhamer (1992), FCI",
  },
  bayes: {
    title: "Plate II · Base-Rate Natural Frequency Matrix",
    domain: "Probability",
    citation: "Eddy (1982); Gigerenzer & Hoffrage (1995)",
  },
  recursion: {
    title: "Plate III · Call-Tree & Stack-Frame Time Machine",
    domain: "Computer Science",
    citation: "Sorva (2013), ACM TOCE; Götschi et al. (2003)",
  },
  gradient: {
    title: "Plate IV · Non-Convex Contour & Optimizer Bench",
    domain: "Optimization & ML",
    citation: "Dauphin et al. (2014); Goodfellow et al. (2016)",
  },
};

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function buildBrierSvgMarkup(
  attempts: LabAttempt[],
  colors: {
    bg: string;
    grid: string;
    ink: string;
    inkMuted: string;
    cobalt: string;
    emerald: string;
    vermilion: string;
    brass: string;
  }
): string {
  const W = 380;
  const H = 225;
  const padL = 44;
  const padR = 18;
  const padT = 18;
  const padB = 36;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  const toX = (pct: number) => padL + (pct / 100) * plotW;
  const toY = (pct: number) => padT + (1 - pct / 100) * plotH;

  // Group attempts into calibration bins or plot individual points cleanly
  const pointsSvg = attempts
    .map((a, idx) => {
      const cx = toX(a.confidence);
      // Observed outcome y (100 if initially aligned, 0 if conflict), slightly jittered horizontally if stacked
      const cy = toY(a.predictedCorrectly ? 100 : 0) + (a.predictedCorrectly ? 8 : -8);
      const fill = a.predictedCorrectly ? colors.emerald : colors.vermilion;
      return `<g>
        <line x1="${cx.toFixed(1)}" y1="${cy.toFixed(1)}" x2="${cx.toFixed(1)}" y2="${toY(a.confidence).toFixed(1)}" stroke="${fill}" stroke-opacity="0.4" stroke-dasharray="3 3" stroke-width="1.2"/>
        <circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="5.5" fill="${fill}" stroke="${colors.bg}" stroke-width="1.5"/>
        <text x="${(cx + 8).toFixed(1)}" y="${(cy + 3 + (idx % 2 === 0 ? -4 : 7)).toFixed(1)}" font-size="9" font-family="IBM Plex Mono, monospace" font-weight="600" fill="${colors.ink}">${escapeHtml(a.labId.toUpperCase())}</text>
      </g>`;
    })
    .join("");

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" style="width:100%;height:auto;display:block;">
    <rect width="${W}" height="${H}" rx="6" fill="${colors.bg}" />
    <!-- Overconfidence shaded lower-right triangle -->
    <polygon points="${padL},${padT + plotH} ${padL + plotW},${padT} ${padL + plotW},${padT + plotH}" fill="${colors.vermilion}" fill-opacity="0.06"/>
    <!-- Grid lines -->
    ${[0, 25, 50, 75, 100]
      .map(
        (v) => `
      <line x1="${padL}" y1="${toY(v)}" x2="${padL + plotW}" y2="${toY(v)}" stroke="${colors.grid}" stroke-width="1"/>
      <line x1="${toX(v)}" y1="${padT}" x2="${toX(v)}" y2="${padT + plotH}" stroke="${colors.grid}" stroke-width="1"/>
      <text x="${padL - 8}" y="${toY(v) + 3}" text-anchor="end" font-size="9" font-family="IBM Plex Mono, monospace" fill="${colors.inkMuted}">${v}%</text>
      <text x="${toX(v)}" y="${padT + plotH + 15}" text-anchor="middle" font-size="9" font-family="IBM Plex Mono, monospace" fill="${colors.inkMuted}">${v}%</text>
    `
      )
      .join("")}
    <!-- Perfect Calibration Diagonal -->
    <line x1="${padL}" y1="${padT + plotH}" x2="${padL + plotW}" y2="${padT}" stroke="${colors.cobalt}" stroke-width="1.8" stroke-dasharray="5 4"/>
    <text x="${padL + plotW - 6}" y="${padT + 14}" text-anchor="end" font-size="9" font-family="IBM Plex Mono, monospace" font-weight="600" fill="${colors.cobalt}">Ideal Calibration (y = x)</text>
    <text x="${padL + plotW - 6}" y="${padT + plotH - 8}" text-anchor="end" font-size="9" font-family="IBM Plex Mono, monospace" fill="${colors.vermilion}">Overconfidence Zone</text>
    <!-- Axes labels -->
    <text x="${padL + plotW / 2}" y="${H - 5}" text-anchor="middle" font-size="9.5" font-family="IBM Plex Mono, monospace" font-weight="600" fill="${colors.ink}">Stated Confidence (%)</text>
    <text x="12" y="${padT + plotH / 2}" text-anchor="middle" font-size="9.5" font-family="IBM Plex Mono, monospace" font-weight="600" fill="${colors.ink}" transform="rotate(-90 12 ${padT + plotH / 2})">Empirical Alignment</text>
    ${pointsSvg || `<text x="${padL + plotW / 2}" y="${padT + plotH / 2}" text-anchor="middle" font-size="10.5" font-family="IBM Plex Mono, monospace" fill="${colors.inkMuted}">Complete a lab to plot Brier calibration</text>`}
  </svg>`;
}

export const TelemetryView: React.FC<Props> = ({ attempts, theme }) => {
  const [learnerName, setLearnerName] = useState<string>("Independent STEM Learner");
  const [courseName, setCourseName] = useState<string>("Foundations of Physics, Probability & CS");

  const list = Object.values(attempts).filter((a): a is LabAttempt => Boolean(a));
  const totalLabs = 4;
  const preCorrect = list.filter((a) => a.predictedCorrectly).length;
  const postMastered = list.filter((a) => a.transferPassed).length;

  const preRate = list.length > 0 ? preCorrect / list.length : 0;
  const postRate = list.length > 0 ? postMastered / list.length : 0;

  // Hake's Normalized Learning Gain g = (Post - Pre) / (1 - Pre)
  const hakeGain =
    list.length === 0
      ? null
      : preRate >= 0.999
        ? postRate >= 0.999
          ? 1.0
          : 0.0
        : (postRate - preRate) / (1.0 - preRate);

  // Brier Score on initial prediction calibration: mean((conf/100 - y)^2), lower is better (0 = perfect)
  const brier =
    list.length > 0
      ? list.reduce((acc, a) => {
          const p = a.confidence / 100;
          const y = a.predictedCorrectly ? 1 : 0;
          return acc + Math.pow(p - y, 2);
        }, 0) / list.length
      : null;

  const highConfMisc = list.filter((a) => !a.predictedCorrectly && a.confidence >= 70).length;
  const totalConflicts = list.filter((a) => !a.predictedCorrectly).length;
  const dismantled = list.filter((a) => !a.predictedCorrectly && a.transferPassed).length;

  const pal = CANVAS_PALETTES[theme];

  const exportJson = () => {
    soundEngine.playDetent(true);
    const payload = {
      platform: "AxiomLens — Interactive Monograph & Counterfactual Laboratory (ConstructEd 2026)",
      learnerLabel: learnerName,
      courseLabel: courseName,
      exportedAt: new Date().toISOString(),
      summary: {
        labsAttempted: list.length,
        totalLabs,
        prePredictionAccuracy: Number(preRate.toFixed(3)),
        postTransferMastery: Number(postRate.toFixed(3)),
        hakeNormalizedGain: hakeGain !== null ? Number(hakeGain.toFixed(3)) : null,
        calibrationBrierScore: brier !== null ? Number(brier.toFixed(4)) : null,
        highConfidenceMisconceptionsDetected: highConfMisc,
        misconceptionsDismantled: dismantled,
      },
      attempts: list,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "axiomlens-learning-telemetry.json";
    a.click();
    URL.revokeObjectURL(url);
  };

  const buildPrintableCertificateHtml = () => {
    const today = new Date().toLocaleDateString("en-US", {
      year: "numeric",
      month: "long",
      day: "numeric",
    });

    const brierSvgPrint = buildBrierSvgMarkup(list, {
      bg: "#FAF7F0",
      grid: "rgba(20,25,35,0.10)",
      ink: "#141923",
      inkMuted: "#5E6675",
      cobalt: "#1B55C2",
      emerald: "#157347",
      vermilion: "#C83E2B",
      brass: "#9A6B2F",
    });

    const rowsHtml =
      list.length === 0
        ? `<tr><td colspan="6" style="text-align:center;color:#6c7484;padding:18px;">No laboratories attempted yet. Complete interactive labs in AxiomLens to populate empirical evidence rows.</td></tr>`
        : list
            .map((a) => {
              const meta = LAB_TITLES[a.labId];
              const misc = a.diagnosedMisconceptionId ? MISCONCEPTIONS[a.diagnosedMisconceptionId] : null;
              return `<tr>
                <td><strong>${escapeHtml(meta.title)}</strong><div style="font-size:11px;color:#6c7484;">${escapeHtml(meta.citation)}</div></td>
                <td>${escapeHtml(meta.domain)}</td>
                <td>${a.predictedCorrectly ? '<span style="color:#157347;font-weight:700;">Aligned</span>' : `<span style="color:#C83E2B;font-weight:700;">${escapeHtml(misc?.shortLabel || "Conflict")}</span>`}</td>
                <td class="mono">${a.confidence}%</td>
                <td class="mono" style="font-size:11px;">${escapeHtml(a.empirical?.summary || (a.predictedCorrectly ? "Matched ground truth" : "Diverged from simulation"))}</td>
                <td>${a.transferPassed ? '<span class="pill-ok">VERIFIED MASTERED</span>' : '<span class="pill-pend">TRANSFER PENDING</span>'}</td>
              </tr>`;
            })
            .join("");

    return `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>AxiomLens — Classroom Evidence Certificate</title>
  <link href="https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@400;600;700&family=Newsreader:ital,opsz,wght@0,6..72,500;0,6..72,700;1,6..72,400&family=Plus+Jakarta+Sans:wght@400;600;700&display=swap" rel="stylesheet" />
  <style>
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 28px;
      background: #F7F4EC;
      color: #141923;
      font-family: "Plus Jakarta Sans", -apple-system, sans-serif;
      line-height: 1.5;
    }
    .sheet {
      max-width: 900px;
      margin: 0 auto;
      background: #FFFDF8;
      border: 2px solid #9A6B2F;
      border-radius: 8px;
      padding: 32px 36px;
      box-shadow: 0 8px 30px rgba(20,25,35,0.08);
    }
    .topbar-cert {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      border-bottom: 2px double rgba(20,25,35,0.22);
      padding-bottom: 16px;
      margin-bottom: 20px;
    }
    h1, h2, h3 { font-family: "Newsreader", Georgia, serif; margin: 0; }
    .mono { font-family: "IBM Plex Mono", monospace; }
    .eyebrow {
      font-family: "IBM Plex Mono", monospace;
      font-size: 11px;
      letter-spacing: 0.08em;
      text-transform: uppercase;
      color: #9A6B2F;
      font-weight: 700;
    }
    .kpi-row {
      display: grid;
      grid-template-columns: repeat(4, 1fr);
      gap: 10px;
      margin: 18px 0;
    }
    .kpi {
      background: #FAF7F0;
      border: 1px solid rgba(20,25,35,0.14);
      border-radius: 6px;
      padding: 10px 12px;
    }
    .kpi-l { font-family: "IBM Plex Mono", monospace; font-size: 10px; text-transform: uppercase; color: #6C7484; font-weight: 700; }
    .kpi-v { font-family: "IBM Plex Mono", monospace; font-size: 20px; font-weight: 700; margin-top: 2px; }
    .split { display: grid; grid-template-columns: 1fr 1fr; gap: 18px; align-items: center; margin: 18px 0; }
    table { width: 100%; border-collapse: collapse; margin-top: 14px; font-size: 12.5px; }
    th {
      text-align: left;
      font-family: "IBM Plex Mono", monospace;
      font-size: 10.5px;
      text-transform: uppercase;
      color: #444D5D;
      border-bottom: 1.5px solid #141923;
      padding: 8px 6px;
    }
    td { border-bottom: 1px solid rgba(20,25,35,0.12); padding: 9px 6px; vertical-align: top; }
    .pill-ok {
      display: inline-block; padding: 2px 7px; border-radius: 4px;
      background: rgba(21,115,71,0.12); color: #157347; border: 1px solid rgba(21,115,71,0.35);
      font-family: "IBM Plex Mono", monospace; font-size: 10px; font-weight: 700;
    }
    .pill-pend {
      display: inline-block; padding: 2px 7px; border-radius: 4px;
      background: rgba(200,62,43,0.10); color: #C83E2B; border: 1px solid rgba(200,62,43,0.35);
      font-family: "IBM Plex Mono", monospace; font-size: 10px; font-weight: 700;
    }
    .sig-row {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 32px;
      margin-top: 28px;
      padding-top: 16px;
      border-top: 1px dashed rgba(20,25,35,0.25);
      font-size: 11.5px;
      color: #444D5D;
    }
    .print-bar {
      max-width: 900px;
      margin: 0 auto 14px;
      display: flex;
      justify-content: flex-end;
      gap: 10px;
    }
    .print-btn {
      background: #1B55C2;
      color: #fff;
      border: none;
      border-radius: 6px;
      padding: 9px 16px;
      font-weight: 600;
      cursor: pointer;
    }
    @media print {
      body { background: #fff; padding: 0; }
      .print-bar { display: none; }
      .sheet { box-shadow: none; border-width: 1.5px; }
    }
  </style>
</head>
<body>
  <div class="print-bar">
    <button class="print-btn" onclick="window.print()">Print / Save as PDF</button>
  </div>
  <div class="sheet">
    <div class="topbar-cert">
      <div>
        <div class="eyebrow">AxiomLens · Counterfactual STEM Monograph Observatory</div>
        <h1 style="font-size:28px;margin-top:4px;">Classroom Conceptual Change Evidence Certificate</h1>
        <div style="font-size:13px;color:#444D5D;margin-top:4px;">
          <strong>Learner / Cohort:</strong> ${escapeHtml(learnerName)} &nbsp;·&nbsp; <strong>Course:</strong> ${escapeHtml(courseName)}
        </div>
      </div>
      <div class="mono" style="text-align:right;font-size:11px;color:#444D5D;">
        <div><strong>Issued:</strong> ${escapeHtml(today)}</div>
        <div><strong>Protocol:</strong> Predict–Observe–Diagnose–Transfer</div>
        <div><strong>Privacy:</strong> 100% Local Client Telemetry</div>
      </div>
    </div>

    <div class="kpi-row">
      <div class="kpi">
        <div class="kpi-l">Hake Normalized Gain (g)</div>
        <div class="kpi-v" style="color:#157347;">${hakeGain !== null ? hakeGain.toFixed(2) : "—"}</div>
        <div style="font-size:10.5px;color:#6C7484;">Hake (1998) IE Target &ge; 0.48</div>
      </div>
      <div class="kpi">
        <div class="kpi-l">Brier Calibration Score</div>
        <div class="kpi-v" style="color:#1B55C2;">${brier !== null ? brier.toFixed(3) : "—"}</div>
        <div style="font-size:10.5px;color:#6C7484;">Lower is better (0.000 ideal)</div>
      </div>
      <div class="kpi">
        <div class="kpi-l">Labs Mastered</div>
        <div class="kpi-v">${postMastered} / ${totalLabs}</div>
        <div style="font-size:10.5px;color:#6C7484;">Verified via novel transfer</div>
      </div>
      <div class="kpi">
        <div class="kpi-l">Conflicts Dismantled</div>
        <div class="kpi-v" style="color:#C83E2B;">${dismantled} / ${totalConflicts}</div>
        <div style="font-size:10.5px;color:#6C7484;">High-conf traps (&ge;70%): ${highConfMisc}</div>
      </div>
    </div>

    <div class="split">
      <div>
        <h3 style="font-size:18px;margin-bottom:6px;">Brier Metacognitive Calibration Curve</h3>
        <p style="font-size:12.5px;color:#444D5D;margin:0 0 8px;">
          Plots stated pre-observation confidence against empirical alignment across STEM plates. Points in the lower-right vermilion region expose high-confidence misconceptions ("Illusion of Competence") prior to counterfactual simulation.
        </p>
        <p style="font-size:11.5px;color:#6C7484;margin:0;">
          <strong>Literature Benchmarks:</strong> Hestenes, Wells &amp; Swackhamer (1992, FCI); Hake (1998, <em>n</em> = 6,542, Passive <em>g</em> = 0.23 vs. IE <em>g</em> = 0.48); Eddy (1982); Sorva (2013).
        </p>
      </div>
      <div style="border:1px solid rgba(20,25,35,0.14);border-radius:6px;overflow:hidden;">
        ${brierSvgPrint}
      </div>
    </div>

    <h3 style="font-size:18px;margin-top:10px;">Empirical Misconception &amp; Transfer Verification Ledger</h3>
    <table>
      <thead>
        <tr>
          <th>Instrument Plate</th>
          <th>Domain</th>
          <th>Initial Diagnosis</th>
          <th>Conf.</th>
          <th>Predicted vs. Empirical Divergence</th>
          <th>Transfer Status</th>
        </tr>
      </thead>
      <tbody>
        ${rowsHtml}
      </tbody>
    </table>

    <div class="sig-row">
      <div>
        <div style="border-bottom:1px solid #444D5D;height:24px;margin-bottom:5px;"></div>
        Instructor / Reviewer Verification
      </div>
      <div>
        <div style="border-bottom:1px solid #444D5D;height:24px;margin-bottom:5px;"></div>
        Date &amp; Classroom Section
      </div>
    </div>
  </div>
</body>
</html>`;
  };

  const handlePrintCertificate = () => {
    soundEngine.playChime();
    const html = buildPrintableCertificateHtml();
    const win = window.open("", "_blank", "width=980,height=780");
    if (win) {
      win.document.open();
      win.document.write(html);
      win.document.close();
      win.focus();
    } else {
      // Fallback if browser blocks popups: trigger direct HTML certificate download!
      const blob = new Blob([html], { type: "text/html;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "axiomlens-classroom-evidence-certificate.html";
      a.click();
      URL.revokeObjectURL(url);
    }
  };

  const brierInlineSvg = buildBrierSvgMarkup(list, {
    bg: pal.bg,
    grid: pal.gridMajor,
    ink: pal.ink,
    inkMuted: pal.inkMuted,
    cobalt: pal.cobalt,
    emerald: pal.emerald,
    vermilion: pal.vermilion,
    brass: pal.brass,
  });

  return (
    <div className="panel">
      <div className="panel-header">
        <div>
          <h3 className="panel-title">Learning Science Telemetry &amp; Classroom Evidence Certificate</h3>
          <div className="panel-subtitle">
            Privacy-first local instrumentation computing Hake&apos;s Normalized Gain (g), Brier Calibration Score,
            and printable instructor-ready diagnostic certificates.
          </div>
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button className="btn btn-primary" onClick={handlePrintCertificate}>
            <Printer size={15} /> Print Classroom Evidence Certificate
          </button>
          <button className="btn btn-secondary" onClick={exportJson}>
            <Download size={15} /> Export Pilot JSON
          </button>
        </div>
      </div>

      {/* Optional Local Certificate Metadata */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "1fr 1fr",
          gap: 10,
          marginBottom: 14,
          padding: "10px 12px",
          background: "var(--bg-subtle)",
          borderRadius: 8,
          border: "1px solid var(--border)",
        }}
      >
        <div>
          <label className="kpi-label" style={{ display: "block", marginBottom: 4 }}>
            Certificate Learner / Cohort Name (Local Only)
          </label>
          <input
            className="input-field"
            style={{ marginBottom: 0 }}
            value={learnerName}
            onChange={(e) => setLearnerName(e.target.value)}
          />
        </div>
        <div>
          <label className="kpi-label" style={{ display: "block", marginBottom: 4 }}>
            Course / Section Label
          </label>
          <input
            className="input-field"
            style={{ marginBottom: 0 }}
            value={courseName}
            onChange={(e) => setCourseName(e.target.value)}
          />
        </div>
      </div>

      {/* 4 Core Psychometric KPIs */}
      <div className="telemetry-grid">
        <div className="kpi-box">
          <div className="kpi-label">Hake Gain (g)</div>
          <div className="kpi-value" style={{ color: "var(--emerald)" }}>
            {hakeGain !== null ? hakeGain.toFixed(2) : "—"}
          </div>
          <div className="kpi-hint">Hake (1998) IE Target &ge; 0.48</div>
        </div>
        <div className="kpi-box">
          <div className="kpi-label">Brier Calibration</div>
          <div className="kpi-value" style={{ color: "var(--cobalt)" }}>
            {brier !== null ? brier.toFixed(3) : "—"}
          </div>
          <div className="kpi-hint">Lower is better (0.000 ideal)</div>
        </div>
        <div className="kpi-box">
          <div className="kpi-label">High-Conf Traps</div>
          <div className="kpi-value" style={{ color: "var(--vermilion)" }}>
            {highConfMisc}
          </div>
          <div className="kpi-hint">Wrong predictions with &ge;70% conf</div>
        </div>
        <div className="kpi-box">
          <div className="kpi-label">Misconceptions Dismantled</div>
          <div className="kpi-value">
            {dismantled} / {totalConflicts}
          </div>
          <div className="kpi-hint">Resolved via novel-context transfer</div>
        </div>
      </div>

      {/* Split Layout: Diagnostic Log + Brier Calibration Curve SVG */}
      <div className="telemetry-split">
        <div>
          <h4 className="serif" style={{ margin: "0 0 8px", fontSize: 18 }}>
            Empirical Diagnostic Ledger
          </h4>
          {list.length === 0 ? (
            <div
              style={{
                padding: "18px 14px",
                borderRadius: 8,
                background: "var(--bg-subtle)",
                border: "1px dashed var(--border-strong)",
                color: "var(--ink-muted)",
                fontSize: 13,
              }}
            >
              Complete at least one laboratory prediction to populate live empirical divergence metrics, Brier
              calibration points, and your printable Classroom Evidence Certificate.
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {list.map((a) => (
                <div
                  key={a.labId}
                  style={{
                    padding: "11px 14px",
                    borderRadius: 8,
                    background: "var(--bg-subtle)",
                    border: "1px solid var(--border)",
                    fontSize: 12.5,
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      flexWrap: "wrap",
                      justifyContent: "space-between",
                      alignItems: "center",
                      gap: 8,
                    }}
                  >
                    <div>
                      <strong className="mono" style={{ textTransform: "uppercase" }}>
                        {a.labId}
                      </strong>{" "}
                      · Initial: <strong>{a.predictedCorrectly ? "Aligned" : "Conflict"}</strong> ({a.confidence}% conf)
                      {a.diagnosedMisconceptionId && (
                        <span style={{ color: "var(--vermilion)", marginLeft: 8, fontWeight: 600 }}>
                          [{MISCONCEPTIONS[a.diagnosedMisconceptionId]?.shortLabel}]
                        </span>
                      )}
                    </div>
                    <span className={`status-dot ${a.transferPassed ? "mastered" : "misconception"}`}>
                      {a.transferPassed ? "Transfer Mastered" : "Transfer Pending"}
                    </span>
                  </div>
                  {a.empirical && (
                    <div
                      className="mono"
                      style={{ marginTop: 5, fontSize: 11.5, color: "var(--ink-secondary)" }}
                    >
                      {a.empirical.summary}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}

          <div className="per-benchmark" style={{ marginTop: 12 }}>
            <Award size={14} style={{ verticalAlign: "-2px", marginRight: 5, color: "var(--brass)" }} />
            <strong>Research Reference Anchors:</strong> Hake (1998) documented{" "}
            <span className="mono">g = 0.23 ± 0.04</span> for traditional passive instruction vs.{" "}
            <span className="mono">g = 0.48 ± 0.14</span> for Interactive Engagement across 6,542 introductory
            physics students. Clicking <em>Print Classroom Evidence Certificate</em> produces an archival summary
            directly usable in STEM lab portfolios.
          </div>
        </div>

        <div>
          <h4 className="serif" style={{ margin: "0 0 8px", fontSize: 18 }}>
            Brier Calibration Reliability Curve
          </h4>
          <div
            className="canvas-frame"
            style={{ padding: 6 }}
            dangerouslySetInnerHTML={{ __html: brierInlineSvg }}
          />
          <div style={{ fontSize: 11.5, color: "var(--ink-muted)", marginTop: 6, lineHeight: 1.45 }}>
            Points closer to the dashed cobalt diagonal indicate well-calibrated metacognition; lower-right
            vermilion points reveal overconfident misconceptions surfaced before simulation.
          </div>
        </div>
      </div>
    </div>
  );
};
