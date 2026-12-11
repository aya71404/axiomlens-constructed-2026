import React from "react";
import { Download } from "lucide-react";
import { LabAttempt, LabId, MISCONCEPTIONS } from "../data/curriculum";

interface Props {
  attempts: Record<LabId, LabAttempt | undefined>;
}

export const TelemetryView: React.FC<Props> = ({ attempts }) => {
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
  const dismantled = list.filter((a) => !a.predictedCorrectly && a.transferPassed).length;

  const exportReport = () => {
    const payload = {
      platform: "AxiomLens (ConstructEd 2026)",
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

  return (
    <div className="panel">
      <div className="panel-header">
        <div>
          <h3 className="panel-title">Learning Science Evaluation &amp; Telemetry</h3>
          <div style={{ fontSize: 13, color: "var(--ink-secondary)" }}>
            Privacy-first local instrumentation for classroom pilot studies — computes Hake&apos;s Normalized Gain (g) and Confidence Calibration (Brier Score).
          </div>
        </div>
        <button className="btn btn-secondary" onClick={exportReport}>
          <Download size={15} /> Export Pilot JSON
        </button>
      </div>

      <div className="kpi-grid" style={{ gridTemplateColumns: "repeat(4, 1fr)", marginBottom: 18 }}>
        <div className="kpi-box">
          <div className="kpi-label">Hake Gain (g)</div>
          <div className="kpi-value" style={{ color: "var(--emerald)" }}>
            {hakeGain !== null ? hakeGain.toFixed(2) : "—"}
          </div>
          <div className="kpi-hint">Target g &ge; 0.48 (Active POE)</div>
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
          <div className="kpi-label">Dismantled</div>
          <div className="kpi-value" style={{ color: "var(--ink-primary)" }}>
            {dismantled} / {list.filter((a) => !a.predictedCorrectly).length}
          </div>
          <div className="kpi-hint">Misconceptions resolved via transfer</div>
        </div>
      </div>

      <h4 className="serif" style={{ margin: "12px 0 8px", fontSize: 18 }}>
        Session Diagnostic Log
      </h4>
      {list.length === 0 ? (
        <p style={{ color: "var(--ink-muted)", fontSize: 13.5 }}>
          Complete at least one lab prediction to populate live classroom telemetry.
        </p>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {list.map((a) => (
            <div
              key={a.labId}
              style={{
                display: "flex",
                flexWrap: "wrap",
                justifyContent: "space-between",
                gap: 10,
                padding: "10px 14px",
                borderRadius: 10,
                background: "var(--bg-subtle)",
                border: "1px solid var(--border)",
                fontSize: 13,
              }}
            >
              <div>
                <strong style={{ textTransform: "uppercase" }} className="mono">
                  {a.labId}
                </strong>{" "}
                · Initial: {a.predictedCorrectly ? "Aligned" : "Conflict"} ({a.confidence}% conf)
                {a.diagnosedMisconceptionId && (
                  <span style={{ color: "var(--vermilion)", marginLeft: 8 }}>
                    [{MISCONCEPTIONS[a.diagnosedMisconceptionId]?.shortLabel}]
                  </span>
                )}
              </div>
              <span className={`status-dot ${a.transferPassed ? "mastered" : "misconception"}`}>
                {a.transferPassed ? "Transfer Mastered" : "Transfer Pending"}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
