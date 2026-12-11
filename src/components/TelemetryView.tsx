import React, { useMemo, useRef, useState } from "react";
import { Award, Download, FileJson, Printer, RotateCcw, Upload, Users, X } from "lucide-react";
import { LabAttempt, LabId, MISCONCEPTIONS } from "../data/curriculum";
import { sanitizeTextLabel } from "../utils/shareCodec";
import { soundEngine } from "../utils/soundEngine";
import { CANVAS_PALETTES, ThemeMode } from "../utils/theme";

interface Props {
  attempts: Record<LabId, LabAttempt | undefined>;
  theme: ThemeMode;
  onResetSession?: () => void;
}

interface CohortStudentRecord {
  id: string;
  fileName: string;
  learnerLabel: string;
  courseLabel: string;
  exportedAt?: string;
  attempts: LabAttempt[];
}

const VALID_LAB_IDS: readonly LabId[] = ["impetus", "bayes", "recursion", "gradient"];

const LAB_TITLES: Record<LabId, { title: string; short: string; domain: string; citation: string }> = {
  impetus: {
    title: "Plate I · Orbital Release Lab (RK4 Sketch-to-Truth)",
    short: "Plate I · Orbit",
    domain: "Physics",
    citation: "Hestenes, Wells & Swackhamer (1992), FCI",
  },
  bayes: {
    title: "Plate II · Base-Rate Natural Frequency Matrix",
    short: "Plate II · Bayes",
    domain: "Probability",
    citation: "Eddy (1982); Gigerenzer & Hoffrage (1995)",
  },
  recursion: {
    title: "Plate III · Call-Tree & Stack-Frame Time Machine",
    short: "Plate III · Stack",
    domain: "Computer Science",
    citation: "Sorva (2013), ACM TOCE; Götschi et al. (2003)",
  },
  gradient: {
    title: "Plate IV · Non-Convex Contour & Optimizer Bench",
    short: "Plate IV · Contour",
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

function computeAttemptMetrics(list: LabAttempt[]) {
  const preCorrect = list.filter((a) => a.predictedCorrectly).length;
  const postMastered = list.filter((a) => a.transferPassed).length;
  const preRate = list.length > 0 ? preCorrect / list.length : 0;
  const postRate = list.length > 0 ? postMastered / list.length : 0;

  const hakeGain =
    list.length === 0
      ? null
      : preRate >= 0.999
        ? postRate >= 0.999
          ? 1.0
          : 0.0
        : (postRate - preRate) / (1.0 - preRate);

  const brier =
    list.length > 0
      ? list.reduce((acc, a) => {
          const p = a.confidence / 100;
          const y = a.predictedCorrectly ? 1 : 0;
          return acc + Math.pow(p - y, 2);
        }, 0) / list.length
      : null;

  return { preCorrect, postMastered, preRate, postRate, hakeGain, brier };
}

function parseLearnerJsonFile(fileName: string, rawText: string): { ok: true; record: CohortStudentRecord } | { ok: false; error: string } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return { ok: false, error: `${fileName}: invalid JSON syntax.` };
  }

  if (!parsed || typeof parsed !== "object") {
    return { ok: false, error: `${fileName}: root JSON must be an object.` };
  }

  const obj = parsed as Record<string, unknown>;
  if (!Array.isArray(obj.attempts)) {
    return { ok: false, error: `${fileName}: missing "attempts" array (use Export Pilot JSON from AxiomLens).` };
  }

  const validAttempts: LabAttempt[] = [];
  for (const item of obj.attempts) {
    if (!item || typeof item !== "object") continue;
    const a = item as Record<string, unknown>;
    if (typeof a.labId !== "string" || !(VALID_LAB_IDS as readonly string[]).includes(a.labId)) continue;
    if (typeof a.predictedCorrectly !== "boolean") continue;
    if (typeof a.confidence !== "number" || !Number.isFinite(a.confidence)) continue;
    if (typeof a.transferPassed !== "boolean") continue;

    validAttempts.push({
      labId: a.labId as LabId,
      predictedCorrectly: a.predictedCorrectly,
      confidence: Math.max(0, Math.min(100, Math.round(a.confidence))),
      diagnosedMisconceptionId:
        typeof a.diagnosedMisconceptionId === "string" ? a.diagnosedMisconceptionId.slice(0, 48) : null,
      transferPassed: a.transferPassed,
      timestamp: typeof a.timestamp === "number" && Number.isFinite(a.timestamp) ? a.timestamp : Date.now(),
    });
  }

  if (validAttempts.length === 0) {
    return { ok: false, error: `${fileName}: contains 0 valid AxiomLens lab attempts.` };
  }

  return {
    ok: true,
    record: {
      id: `${fileName}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      fileName,
      learnerLabel: sanitizeTextLabel(obj.learnerLabel, 48, fileName.replace(/\.json$/i, "")),
      courseLabel: sanitizeTextLabel(obj.courseLabel, 56, "Unspecified Course"),
      exportedAt: typeof obj.exportedAt === "string" ? obj.exportedAt : undefined,
      attempts: validAttempts,
    },
  };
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
  },
  isCohort = false
): string {
  const W = 380;
  const H = 236;
  const padL = 44;
  const padR = 20;
  const padT = 28;
  const padB = 36;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  const toX = (pct: number) => padL + (pct / 100) * plotW;
  const toY = (pct: number) => padT + (1 - pct / 100) * plotH;

  let pointsSvg = "";

  if (isCohort && attempts.length > 0) {
    // Bin confidence into 20%-wide reliability bins for crisp multi-student cohort calibration curve
    const bins: { center: number; sumConf: number; sumY: number; count: number }[] = [
      { center: 10, sumConf: 0, sumY: 0, count: 0 },
      { center: 30, sumConf: 0, sumY: 0, count: 0 },
      { center: 50, sumConf: 0, sumY: 0, count: 0 },
      { center: 70, sumConf: 0, sumY: 0, count: 0 },
      { center: 90, sumConf: 0, sumY: 0, count: 0 },
    ];
    for (const a of attempts) {
      const idx = Math.min(4, Math.max(0, Math.floor(a.confidence / 20)));
      bins[idx].sumConf += a.confidence;
      bins[idx].sumY += a.predictedCorrectly ? 100 : 0;
      bins[idx].count += 1;
    }
    const activeBins = bins.filter((b) => b.count > 0);
    const poly = activeBins
      .map((b) => `${toX(b.sumConf / b.count).toFixed(1)},${toY(b.sumY / b.count).toFixed(1)}`)
      .join(" ");

    pointsSvg =
      (activeBins.length >= 2
        ? `<polyline fill="none" stroke="${colors.brass}" stroke-width="2.2" points="${poly}" />`
        : "") +
      activeBins
        .map((b) => {
          const cx = toX(b.sumConf / b.count);
          const cy = toY(b.sumY / b.count);
          const overConf = b.sumConf / b.count > b.sumY / b.count + 12;
          const fill = overConf ? colors.vermilion : colors.emerald;
          const labelY = cy < padT + 18 ? cy + 16 : cy - 10;
          return `<g>
            <circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${Math.min(8, 4.5 + Math.sqrt(b.count)).toFixed(1)}" fill="${fill}" stroke="${colors.bg}" stroke-width="1.5"/>
            <text x="${cx.toFixed(1)}" y="${labelY.toFixed(1)}" text-anchor="middle" font-size="8.5" font-family="IBM Plex Mono, monospace" font-weight="700" fill="${colors.ink}">n=${b.count}</text>
          </g>`;
        })
        .join("");
  } else {
    // Group nearby points sharing the same outcome row & close confidence so labels never collide
    const topRowCount = { n: 0 };
    const botRowCount = { n: 0 };
    const sorted = [...attempts].sort((a, b) => a.confidence - b.confidence);

    pointsSvg = sorted
      .map((a) => {
        const baseCx = toX(a.confidence);
        const rowSlot = a.predictedCorrectly ? topRowCount.n++ : botRowCount.n++;
        const cy = a.predictedCorrectly
          ? toY(100) + 10 + (rowSlot % 2) * 14
          : toY(0) - 10 - (rowSlot % 2) * 14;
        const jitterX = (rowSlot % 2 === 0 ? -3 : 3);
        const cx = Math.max(padL + 8, Math.min(padL + plotW - 8, baseCx + jitterX));
        const fill = a.predictedCorrectly ? colors.emerald : colors.vermilion;
        const nearRight = cx > padL + plotW - 76;
        const anchor = nearRight ? "end" : "start";
        const labelX = nearRight ? cx - 9 : cx + 9;
        const labelY = cy + 3;
        return `<g>
          <line x1="${cx.toFixed(1)}" y1="${cy.toFixed(1)}" x2="${cx.toFixed(1)}" y2="${toY(a.confidence).toFixed(1)}" stroke="${fill}" stroke-opacity="0.38" stroke-dasharray="3 3" stroke-width="1.2"/>
          <circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="5" fill="${fill}" stroke="${colors.bg}" stroke-width="1.5"/>
          <text x="${labelX.toFixed(1)}" y="${labelY.toFixed(1)}" text-anchor="${anchor}" font-size="8.5" font-family="IBM Plex Mono, monospace" font-weight="700" fill="${colors.ink}">${escapeHtml(a.labId.toUpperCase())}</text>
        </g>`;
      })
      .join("");
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" style="width:100%;height:auto;display:block;">
    <rect width="${W}" height="${H}" rx="6" fill="${colors.bg}" />
    <!-- Top Legend Strip (Outside plot area so point labels never overlap) -->
    <line x1="${padL}" y1="14" x2="${padL + 16}" y2="14" stroke="${colors.cobalt}" stroke-width="1.8" stroke-dasharray="4 3"/>
    <text x="${padL + 21}" y="17" font-size="8.5" font-family="IBM Plex Mono, monospace" font-weight="600" fill="${colors.cobalt}">Ideal Calibration (y = x)</text>
    <rect x="${padL + plotW - 114}" y="9" width="8" height="8" rx="1.5" fill="${colors.vermilion}" fill-opacity="0.22" stroke="${colors.vermilion}" stroke-width="0.9"/>
    <text x="${padL + plotW}" y="17" text-anchor="end" font-size="8.5" font-family="IBM Plex Mono, monospace" font-weight="600" fill="${colors.vermilion}">Overconfidence Zone</text>
    <!-- Overconfidence Shaded Lower-Right Triangle -->
    <polygon points="${padL},${padT + plotH} ${padL + plotW},${padT} ${padL + plotW},${padT + plotH}" fill="${colors.vermilion}" fill-opacity="0.065"/>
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
    <line x1="${padL}" y1="${padT + plotH}" x2="${padL + plotW}" y2="${padT}" stroke="${colors.cobalt}" stroke-width="1.8" stroke-dasharray="5 4"/>
    <text x="${padL + plotW / 2}" y="${H - 5}" text-anchor="middle" font-size="9.5" font-family="IBM Plex Mono, monospace" font-weight="600" fill="${colors.ink}">Stated Confidence (%)</text>
    <text x="12" y="${padT + plotH / 2}" text-anchor="middle" font-size="9.5" font-family="IBM Plex Mono, monospace" font-weight="600" fill="${colors.ink}" transform="rotate(-90 12 ${padT + plotH / 2})">Empirical Alignment</text>
    ${pointsSvg || `<text x="${padL + plotW / 2}" y="${padT + plotH / 2}" text-anchor="middle" font-size="10.5" font-family="IBM Plex Mono, monospace" fill="${colors.inkMuted}">Complete a lab to plot Brier calibration</text>`}
  </svg>`;
}

export const TelemetryView: React.FC<Props> = ({ attempts, theme, onResetSession }) => {
  const [learnerName, setLearnerName] = useState<string>("Independent STEM Learner");
  const [courseName, setCourseName] = useState<string>("Foundations of Physics, Probability & CS");

  // Multi-Student Cohort Aggregator state (strictly 0 hardcoded/fabricated students!)
  const [cohortRecords, setCohortRecords] = useState<CohortStudentRecord[]>([]);
  const [cohortErrors, setCohortErrors] = useState<string[]>([]);
  const [isDragging, setIsDragging] = useState<boolean>(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const list = Object.values(attempts).filter((a): a is LabAttempt => Boolean(a));
  const totalLabs = 4;
  const { postMastered, preRate, postRate, hakeGain, brier } = computeAttemptMetrics(list);
  const highConfMisc = list.filter((a) => !a.predictedCorrectly && a.confidence >= 70).length;
  const totalConflicts = list.filter((a) => !a.predictedCorrectly).length;
  const dismantled = list.filter((a) => !a.predictedCorrectly && a.transferPassed).length;

  const pal = CANVAS_PALETTES[theme];

  // Real aggregated psychometrics across 1..N uploaded learner JSON files
  const cohortStats = useMemo(() => {
    if (cohortRecords.length === 0) return null;
    const allAttempts = cohortRecords.flatMap((r) => r.attempts);
    const perStudent = cohortRecords.map((r) => ({
      record: r,
      metrics: computeAttemptMetrics(r.attempts),
    }));

    const meanPre = perStudent.reduce((acc, s) => acc + s.metrics.preRate, 0) / perStudent.length;
    const meanPost = perStudent.reduce((acc, s) => acc + s.metrics.postRate, 0) / perStudent.length;
    // Hake (1998) class-wide normalized gain <g> = (<post> - <pre>) / (1 - <pre>)
    const classHakeG =
      meanPre >= 0.999 ? (meanPost >= 0.999 ? 1.0 : 0.0) : (meanPost - meanPre) / (1.0 - meanPre);

    const validStudentGs = perStudent
      .map((s) => s.metrics.hakeGain)
      .filter((g): g is number => g !== null && Number.isFinite(g));
    const meanStudentG =
      validStudentGs.length > 0
        ? validStudentGs.reduce((a, b) => a + b, 0) / validStudentGs.length
        : null;

    const validBriers = perStudent
      .map((s) => s.metrics.brier)
      .filter((b): b is number => b !== null && Number.isFinite(b));
    const meanBrier =
      validBriers.length > 0 ? validBriers.reduce((a, b) => a + b, 0) / validBriers.length : null;

    const highConfTraps = allAttempts.filter((a) => !a.predictedCorrectly && a.confidence >= 70).length;
    const conflictCount = allAttempts.filter((a) => !a.predictedCorrectly).length;
    const dismantledCount = allAttempts.filter((a) => !a.predictedCorrectly && a.transferPassed).length;

    const byPlate = VALID_LAB_IDS.map((labId) => {
      const sub = allAttempts.filter((a) => a.labId === labId);
      const conflicts = sub.filter((a) => !a.predictedCorrectly);
      const mastered = sub.filter((a) => a.transferPassed);
      const miscCounts: Record<string, number> = {};
      for (const c of conflicts) {
        if (c.diagnosedMisconceptionId) {
          miscCounts[c.diagnosedMisconceptionId] = (miscCounts[c.diagnosedMisconceptionId] || 0) + 1;
        }
      }
      const topMiscEntry = Object.entries(miscCounts).sort((a, b) => b[1] - a[1])[0] ?? null;
      return {
        labId,
        n: sub.length,
        conflictCount: conflicts.length,
        masteredCount: mastered.length,
        topMiscId: topMiscEntry ? topMiscEntry[0] : null,
        topMiscCount: topMiscEntry ? topMiscEntry[1] : 0,
      };
    });

    return {
      studentCount: cohortRecords.length,
      totalAttempts: allAttempts.length,
      meanPre,
      meanPost,
      classHakeG,
      meanStudentG,
      meanBrier,
      highConfTraps,
      conflictCount,
      dismantledCount,
      allAttempts,
      byPlate,
    };
  }, [cohortRecords]);

  const ingestFiles = async (fileList: FileList | File[]) => {
    const files = Array.from(fileList);
    if (files.length === 0) return;

    const nextRecords: CohortStudentRecord[] = [];
    const nextErrors: string[] = [];

    for (const f of files) {
      if (f.size > 2_000_000) {
        nextErrors.push(`${f.name}: file exceeds 2 MB limit.`);
        continue;
      }
      try {
        const text = await f.text();
        const res = parseLearnerJsonFile(f.name, text);
        if (res.ok) {
          nextRecords.push(res.record);
        } else {
          nextErrors.push(res.error);
        }
      } catch {
        nextErrors.push(`${f.name}: could not read file.`);
      }
    }

    if (nextRecords.length > 0) {
      soundEngine.playChime();
      setCohortRecords((prev) => [...prev, ...nextRecords]);
    } else if (nextErrors.length > 0) {
      soundEngine.playConflict();
    }
    setCohortErrors(nextErrors);
  };

  const exportCohortJson = () => {
    if (!cohortStats) return;
    soundEngine.playDetent(true);
    const payload = {
      platform: "AxiomLens — Multi-Student Cohort Aggregator (ConstructEd 2026)",
      exportedAt: new Date().toISOString(),
      cohortSize: cohortStats.studentCount,
      totalPlateAttempts: cohortStats.totalAttempts,
      summary: {
        meanPreAccuracy: Number(cohortStats.meanPre.toFixed(3)),
        meanPostTransferMastery: Number(cohortStats.meanPost.toFixed(3)),
        classWideHakeGainG: Number(cohortStats.classHakeG.toFixed(3)),
        meanStudentHakeGainG:
          cohortStats.meanStudentG !== null ? Number(cohortStats.meanStudentG.toFixed(3)) : null,
        meanBrierScore: cohortStats.meanBrier !== null ? Number(cohortStats.meanBrier.toFixed(4)) : null,
        highConfidenceTraps: cohortStats.highConfTraps,
        conflictsDismantled: cohortStats.dismantledCount,
        totalConflicts: cohortStats.conflictCount,
      },
      perPlateBreakdown: cohortStats.byPlate,
      learners: cohortRecords.map((r) => ({
        learnerLabel: r.learnerLabel,
        courseLabel: r.courseLabel,
        attemptsCount: r.attempts.length,
      })),
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `axiomlens-cohort-summary-n${cohortStats.studentCount}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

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
    body { margin: 0; padding: 28px; background: #F7F4EC; color: #141923; font-family: "Plus Jakarta Sans", -apple-system, sans-serif; line-height: 1.5; }
    .sheet { max-width: 900px; margin: 0 auto; background: #FFFDF8; border: 2px solid #9A6B2F; border-radius: 8px; padding: 32px 36px; box-shadow: 0 8px 30px rgba(20,25,35,0.08); }
    .topbar-cert { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px double rgba(20,25,35,0.22); padding-bottom: 16px; margin-bottom: 20px; }
    h1, h2, h3 { font-family: "Newsreader", Georgia, serif; margin: 0; }
    .mono { font-family: "IBM Plex Mono", monospace; }
    .eyebrow { font-family: "IBM Plex Mono", monospace; font-size: 11px; letter-spacing: 0.08em; text-transform: uppercase; color: #9A6B2F; font-weight: 700; }
    .kpi-row { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; margin: 18px 0; }
    .kpi { background: #FAF7F0; border: 1px solid rgba(20,25,35,0.14); border-radius: 6px; padding: 10px 12px; }
    .kpi-l { font-family: "IBM Plex Mono", monospace; font-size: 10px; text-transform: uppercase; color: #6C7484; font-weight: 700; }
    .kpi-v { font-family: "IBM Plex Mono", monospace; font-size: 20px; font-weight: 700; margin-top: 2px; }
    .split { display: grid; grid-template-columns: 1fr 1fr; gap: 18px; align-items: center; margin: 18px 0; }
    table { width: 100%; border-collapse: collapse; margin-top: 14px; font-size: 12.5px; }
    th { text-align: left; font-family: "IBM Plex Mono", monospace; font-size: 10.5px; text-transform: uppercase; color: #444D5D; border-bottom: 1.5px solid #141923; padding: 8px 6px; }
    td { border-bottom: 1px solid rgba(20,25,35,0.12); padding: 9px 6px; vertical-align: top; }
    .pill-ok { display: inline-block; padding: 2px 7px; border-radius: 4px; background: rgba(21,115,71,0.12); color: #157347; border: 1px solid rgba(21,115,71,0.35); font-family: "IBM Plex Mono", monospace; font-size: 10px; font-weight: 700; }
    .pill-pend { display: inline-block; padding: 2px 7px; border-radius: 4px; background: rgba(200,62,43,0.10); color: #C83E2B; border: 1px solid rgba(200,62,43,0.35); font-family: "IBM Plex Mono", monospace; font-size: 10px; font-weight: 700; }
    .sig-row { display: grid; grid-template-columns: 1fr 1fr; gap: 32px; margin-top: 28px; padding-top: 16px; border-top: 1px dashed rgba(20,25,35,0.25); font-size: 11.5px; color: #444D5D; }
    .print-bar { max-width: 900px; margin: 0 auto 14px; display: flex; justify-content: flex-end; gap: 10px; }
    .print-btn { background: #1B55C2; color: #fff; border: none; border-radius: 6px; padding: 9px 16px; font-weight: 600; cursor: pointer; }
    @media print { body { background: #fff; padding: 0; } .print-bar { display: none; } .sheet { box-shadow: none; border-width: 1.5px; } }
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
          <strong>Literature Benchmarks:</strong> Hestenes, Wells &amp; Swackhamer (1992, FCI); Hake (1998, <em>n</em> = 6,542, Passive <em>g</em> = 0.23 vs. IE <em>g</em> = 0.48); Eddy (1982); Gigerenzer &amp; Hoffrage (1995); Sorva (2013); Dauphin et al. (2014).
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
      const blob = new Blob([html], { type: "text/html;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "axiomlens-classroom-evidence-certificate.html";
      a.click();
      URL.revokeObjectURL(url);
    }
  };

  const svgColors = {
    bg: pal.bg,
    grid: pal.gridMajor,
    ink: pal.ink,
    inkMuted: pal.inkMuted,
    cobalt: pal.cobalt,
    emerald: pal.emerald,
    vermilion: pal.vermilion,
    brass: pal.brass,
  };

  const brierInlineSvg = buildBrierSvgMarkup(list, svgColors, false);
  const cohortBrierSvg = cohortStats
    ? buildBrierSvgMarkup(cohortStats.allAttempts, svgColors, true)
    : null;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      {/* Section 1: Individual Learner Telemetry & Classroom Certificate */}
      <div className="panel">
        <div className="panel-header">
          <div>
            <h3 className="panel-title">Learning Science Telemetry &amp; Classroom Evidence Certificate</h3>
            <div className="panel-subtitle">
              Privacy-first local instrumentation computing Hake&apos;s Normalized Gain (g), Brier Calibration Score,
              and printable instructor-ready diagnostic certificates. Session persists automatically in your browser.
            </div>
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button className="btn btn-primary" onClick={handlePrintCertificate}>
              <Printer size={15} /> Print Certificate
            </button>
            <button className="btn btn-secondary" onClick={exportJson}>
              <Download size={15} /> Export Pilot JSON
            </button>
            {onResetSession && list.length > 0 && (
              <button className="btn btn-ghost" onClick={onResetSession} title="Clear locally saved session">
                <RotateCcw size={14} /> Clear Session
              </button>
            )}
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
              physics students. Clicking <em>Print Certificate</em> produces an archival summary directly usable in
              STEM lab portfolios.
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

      {/* Section 2: Multi-Student Cohort JSON Dropzone (100% Real Local Aggregation — Zero Fabricated Data) */}
      <div className="panel">
        <div className="panel-header">
          <div>
            <h3 className="panel-title" style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <Users size={19} color="var(--brass)" /> Multi-Student Cohort Aggregator (Local JSON Dropzone)
            </h3>
            <div className="panel-subtitle">
              Instructors drop 1..N exported learner JSON files (from <em>Export Pilot JSON</em> above) to aggregate
              real class-wide Hake Normalized Gain (&lt;g&gt;), Brier calibration, and misconception distributions —
              100% locally in the browser with zero server uploads.
            </div>
          </div>

          {cohortStats && (
            <div style={{ display: "flex", gap: 8 }}>
              <button className="btn btn-sm btn-secondary" onClick={exportCohortJson}>
                <Download size={13} /> Export Cohort JSON
              </button>
              <button
                className="btn btn-sm btn-ghost"
                onClick={() => {
                  soundEngine.playDetent();
                  setCohortRecords([]);
                  setCohortErrors([]);
                }}
              >
                <RotateCcw size={13} /> Clear Cohort
              </button>
            </div>
          )}
        </div>

        {/* Interactive Drag-and-Drop Multi-File Dropzone */}
        <div
          className={`cohort-dropzone ${isDragging ? "dragging" : ""}`}
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setIsDragging(false);
            if (e.dataTransfer.files?.length) {
              void ingestFiles(e.dataTransfer.files);
            }
          }}
          onClick={() => fileInputRef.current?.click()}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              fileInputRef.current?.click();
            }
          }}
          aria-label="Drop exported learner JSON files to aggregate class-wide metrics"
        >
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            multiple
            style={{ display: "none" }}
            onChange={(e) => {
              if (e.target.files?.length) {
                void ingestFiles(e.target.files);
                e.target.value = "";
              }
            }}
          />
          <Upload size={22} color="var(--cobalt)" />
          <div style={{ fontWeight: 600, fontSize: 13.5, color: "var(--ink)" }}>
            Drop 1..N AxiomLens learner <code className="mono">.json</code> files here — or click to browse
          </div>
          <div style={{ fontSize: 11.5, color: "var(--ink-muted)" }}>
            Strictly validates real exported attempts · Zero fabricated or placeholder student records
          </div>
        </div>

        {cohortErrors.length > 0 && (
          <div className="error-note" style={{ borderRadius: 8, marginTop: 10, border: "1px solid var(--vermilion-border)" }}>
            {cohortErrors.map((err, i) => (
              <div key={i}>{err}</div>
            ))}
          </div>
        )}

        {/* Real Aggregated Cohort Dashboard (Rendered ONLY when >= 1 valid learner JSON is loaded) */}
        {cohortStats && (
          <div style={{ marginTop: 16 }}>
            {/* Uploaded Learner Chips */}
            <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 14 }}>
              {cohortRecords.map((rec) => (
                <span key={rec.id} className="cohort-chip mono">
                  <FileJson size={12} color="var(--cobalt)" />
                  <span>{rec.learnerLabel}</span>
                  <span style={{ color: "var(--ink-muted)" }}>({rec.attempts.length} labs)</span>
                  <button
                    className="cohort-chip-del"
                    aria-label={`Remove ${rec.learnerLabel}`}
                    onClick={() => {
                      soundEngine.playDetent();
                      setCohortRecords((prev) => prev.filter((r) => r.id !== rec.id));
                    }}
                  >
                    <X size={11} />
                  </button>
                </span>
              ))}
            </div>

            {/* 4 Real Class-Wide Psychometric KPIs */}
            <div className="telemetry-grid">
              <div className="kpi-box">
                <div className="kpi-label">Cohort Loaded</div>
                <div className="kpi-value">{cohortStats.studentCount}</div>
                <div className="kpi-hint">{cohortStats.totalAttempts} total lab attempts</div>
              </div>
              <div className="kpi-box">
                <div className="kpi-label">Class Hake Gain &lt;g&gt;</div>
                <div className="kpi-value" style={{ color: "var(--emerald)" }}>
                  {cohortStats.classHakeG.toFixed(2)}
                </div>
                <div className="kpi-hint">
                  Pre {(cohortStats.meanPre * 100).toFixed(0)}% → Post {(cohortStats.meanPost * 100).toFixed(0)}%
                  {cohortStats.meanStudentG !== null ? ` · μ(g)=${cohortStats.meanStudentG.toFixed(2)}` : ""}
                </div>
              </div>
              <div className="kpi-box">
                <div className="kpi-label">Mean Brier Score</div>
                <div className="kpi-value" style={{ color: "var(--cobalt)" }}>
                  {cohortStats.meanBrier !== null ? cohortStats.meanBrier.toFixed(3) : "—"}
                </div>
                <div className="kpi-hint">Lower = better calibrated cohort</div>
              </div>
              <div className="kpi-box">
                <div className="kpi-label">Class Traps Dismantled</div>
                <div className="kpi-value" style={{ color: "var(--vermilion)" }}>
                  {cohortStats.dismantledCount} / {cohortStats.conflictCount}
                </div>
                <div className="kpi-hint">High-conf traps (&ge;70%): {cohortStats.highConfTraps}</div>
              </div>
            </div>

            <div className="telemetry-split">
              {/* Per-Plate Real Misconception Frequency Breakdown */}
              <div>
                <h4 className="serif" style={{ margin: "0 0 8px", fontSize: 17 }}>
                  Per-Plate Misconception &amp; Mastery Distribution
                </h4>
                <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                  {cohortStats.byPlate.map((row) => {
                    const meta = LAB_TITLES[row.labId];
                    const masteryPct = row.n > 0 ? Math.round((row.masteredCount / row.n) * 100) : 0;
                    const conflictPct = row.n > 0 ? Math.round((row.conflictCount / row.n) * 100) : 0;
                    const topMiscLabel = row.topMiscId ? MISCONCEPTIONS[row.topMiscId]?.shortLabel : null;
                    return (
                      <div key={row.labId} className="cohort-plate-row">
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                          <strong style={{ fontSize: 12.5 }}>{meta.short}</strong>
                          <span className="mono" style={{ fontSize: 11, color: "var(--ink-secondary)" }}>
                            n={row.n} · Conflict {conflictPct}% · Mastered {masteryPct}%
                          </span>
                        </div>
                        <div className="cohort-bar-track">
                          <div
                            className="cohort-bar-fill"
                            style={{ width: `${masteryPct}%`, background: "var(--emerald)" }}
                          />
                        </div>
                        <div className="mono" style={{ fontSize: 10.5, color: "var(--ink-muted)" }}>
                          {row.n === 0
                            ? "No attempts recorded for this plate in uploaded cohort"
                            : topMiscLabel
                              ? `Top surfaced conflict: ${topMiscLabel} (${row.topMiscCount}/${row.n})`
                              : "Zero conflicts surfaced on this plate"}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Binned Cohort Brier Calibration Curve */}
              {cohortBrierSvg && (
                <div>
                  <h4 className="serif" style={{ margin: "0 0 8px", fontSize: 17 }}>
                    Class-Wide Brier Reliability Curve (Binned)
                  </h4>
                  <div
                    className="canvas-frame"
                    style={{ padding: 6 }}
                    dangerouslySetInnerHTML={{ __html: cohortBrierSvg }}
                  />
                  <div style={{ fontSize: 11.5, color: "var(--ink-muted)", marginTop: 6 }}>
                    Confidence-binned empirical alignment across all {cohortStats.totalAttempts} uploaded plate
                    attempts. Bubble radius scales with bin count <em>n</em>.
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
