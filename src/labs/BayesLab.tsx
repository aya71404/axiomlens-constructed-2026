import React, { useMemo, useState } from "react";
import { Play } from "lucide-react";

interface Props {
  onPredictCommit: (predictedCorrectly: boolean, confidence: number, misconceptionId: string | null) => void;
  hasCommitted: boolean;
}

export const BayesLab: React.FC<Props> = ({ onPredictCommit, hasCommitted }) => {
  const [predPosterior, setPredPosterior] = useState<number>(85);
  const [confidence, setConfidence] = useState<number>(80);

  // Live counterfactual sliders (unlocked after committing initial prediction!)
  const [prevalencePct, setPrevalencePct] = useState<number>(1.0);
  const [sensitivityPct, setSensitivityPct] = useState<number>(95.0);
  const [falsePosPct, setFalsePosPct] = useState<number>(5.0);

  const stats = useMemo(() => {
    const N = 1000;
    const sick = Math.max(1, Math.round((prevalencePct / 100) * N));
    const healthy = N - sick;
    const tp = Math.round((sensitivityPct / 100) * sick);
    const fn = sick - tp;
    const fp = Math.round((falsePosPct / 100) * healthy);
    const tn = healthy - fp;
    const ppv = tp + fp > 0 ? (tp / (tp + fp)) * 100 : 0;
    return { N, sick, healthy, tp, fn, fp, tn, ppv };
  }, [prevalencePct, sensitivityPct, falsePosPct]);

  const dots = useMemo(() => {
    const arr: ("tp" | "fp" | "fn" | "tn")[] = [];
    for (let i = 0; i < stats.tp; i++) arr.push("tp");
    for (let i = 0; i < stats.fp; i++) arr.push("fp");
    for (let i = 0; i < stats.fn; i++) arr.push("fn");
    for (let i = 0; i < stats.tn; i++) arr.push("tn");
    return arr;
  }, [stats]);

  const handleCommit = () => {
    // True baseline posterior at 1% prev / 95% sens / 5% fp is ~16.1%
    const truePpv = stats.ppv;
    const diff = Math.abs(predPosterior - truePpv);
    const correct = diff <= 12;
    let miscId: string | null = null;
    if (!correct) {
      miscId = predPosterior >= 50 ? "base-rate-neglect" : "prosecutor-fallacy";
    }
    onPredictCommit(correct, confidence, miscId);
  };

  return (
    <div>
      <div
        style={{
          background: "#fdfcf9",
          border: "1px solid var(--border)",
          borderRadius: 12,
          padding: 14,
          marginBottom: 12,
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: 8 }}>
          <strong style={{ fontSize: 13.5 }}>1,000-Person Population Frequency Matrix</strong>
          <span className="mono" style={{ fontSize: 12, color: "var(--ink-muted)" }}>
            1 square = 1 person
          </span>
        </div>

        {hasCommitted ? (
          <>
            <div className="pop-grid">
              {dots.map((cls, idx) => (
                <div key={idx} className={`pop-dot ${cls}`} title={cls.toUpperCase()} />
              ))}
            </div>
            <div className="legend-bar" style={{ marginTop: 12 }}>
              <span className="legend-item">
                <span className="swatch" style={{ background: "var(--emerald)" }} /> True Positive: <strong className="mono">{stats.tp}</strong>
              </span>
              <span className="legend-item">
                <span className="swatch" style={{ background: "var(--vermilion)" }} /> False Positive: <strong className="mono">{stats.fp}</strong>
              </span>
              <span className="legend-item">
                <span className="swatch" style={{ background: "var(--amber)" }} /> False Negative: <strong className="mono">{stats.fn}</strong>
              </span>
              <span className="legend-item">
                <span className="swatch" style={{ background: "#e2dfd6" }} /> True Negative: <strong className="mono">{stats.tn}</strong>
              </span>
            </div>
            <div
              style={{
                marginTop: 12,
                display: "grid",
                gridTemplateColumns: "1fr 1fr",
                gap: 10,
                background: "var(--bg-subtle)",
                padding: 12,
                borderRadius: 10,
              }}
            >
              <div>
                <div className="kpi-label">Your Prediction</div>
                <div className="kpi-value" style={{ color: "var(--vermilion)" }}>
                  {predPosterior}%
                </div>
              </div>
              <div>
                <div className="kpi-label">Exact Bayesian Posterior P(Sick | +)</div>
                <div className="kpi-value" style={{ color: "var(--cobalt)" }}>
                  {stats.ppv.toFixed(1)}%
                </div>
                <div className="kpi-hint mono">
                  {stats.tp} / ({stats.tp} + {stats.fp}) positives are actually sick
                </div>
              </div>
            </div>
          </>
        ) : (
          <div style={{ padding: "36px 16px", textAlign: "center", color: "var(--ink-secondary)", fontSize: 13.5 }}>
            Commit your probability estimate below to reveal the live 1,000-person natural frequency breakdown.
          </div>
        )}
      </div>

      <strong style={{ fontSize: 14 }}>
        Scenario: A rare condition affects <span className="mono">1%</span> of people. A rapid test detects <span className="mono">95%</span> of sick people (sensitivity), but falsely flags <span className="mono">5%</span> of healthy people. You test POSITIVE. What is the probability you actually have the condition?
      </strong>

      <div className="slider-block">
        <div className="slider-row">
          <span>Your Estimate: P(Disease | Positive Test)</span>
          <span className="mono" style={{ color: "var(--cobalt)", fontSize: 16 }}>
            {predPosterior}%
          </span>
        </div>
        <input type="range" min={1} max={99} value={predPosterior} onChange={(e) => setPredPosterior(Number(e.target.value))} />
      </div>

      <div className="slider-block">
        <div className="slider-row">
          <span>Confidence Calibration</span>
          <span className="mono">{confidence}%</span>
        </div>
        <input type="range" min={10} max={100} step={5} value={confidence} onChange={(e) => setConfidence(Number(e.target.value))} />
      </div>

      <button className="btn btn-primary" onClick={handleCommit}>
        <Play size={16} /> {hasCommitted ? "Re-check Estimate" : "Reveal Population Partition"}
      </button>

      {hasCommitted && (
        <div className="slider-block" style={{ marginTop: 14, background: "#fff" }}>
          <div style={{ fontWeight: 700, fontSize: 13, marginBottom: 8, color: "var(--cobalt)" }}>
            Counterfactual Sandbox — Drag Priors & Spec Rates Live:
          </div>
          <div className="slider-row">
            <span>Base Prevalence</span>
            <span className="mono">{prevalencePct.toFixed(1)}%</span>
          </div>
          <input type="range" min={0.2} max={25} step={0.2} value={prevalencePct} onChange={(e) => setPrevalencePct(Number(e.target.value))} />

          <div className="slider-row" style={{ marginTop: 8 }}>
            <span>False-Positive Rate</span>
            <span className="mono">{falsePosPct.toFixed(1)}%</span>
          </div>
          <input type="range" min={0.5} max={15} step={0.5} value={falsePosPct} onChange={(e) => setFalsePosPct(Number(e.target.value))} />

          <div className="slider-row" style={{ marginTop: 8 }}>
            <span>Sensitivity (True Positive Rate)</span>
            <span className="mono">{sensitivityPct.toFixed(1)}%</span>
          </div>
          <input type="range" min={70} max={99.5} step={0.5} value={sensitivityPct} onChange={(e) => setSensitivityPct(Number(e.target.value))} />
        </div>
      )}
    </div>
  );
};
