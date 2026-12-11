import React, { useState } from "react";
import { BookOpen, CheckCircle2, KeyRound, MessageSquare, Send, Sparkles } from "lucide-react";
import { LabAttempt, MISCONCEPTIONS, MisconceptionDef } from "../data/curriculum";
import { soundEngine } from "../utils/soundEngine";

interface Props {
  attempt: LabAttempt | undefined;
  defaultMisconceptionId: string;
  onTransferPass: () => void;
}

export const DiagnosisSocraticPanel: React.FC<Props> = ({
  attempt,
  defaultMisconceptionId,
  onTransferPass,
}) => {
  const [socraticAnswers, setSocraticAnswers] = useState<Record<number, number>>({});
  const [transferSelected, setTransferSelected] = useState<number | null>(null);

  // Optional BYOK live AI Socratic tutor state
  const [showByok, setShowByok] = useState(false);
  const [apiUrl, setApiUrl] = useState(
    () => localStorage.getItem("axiomlens_api_url") || "https://openrouter.ai/api/v1/chat/completions"
  );
  const [apiKey, setApiKey] = useState(() => localStorage.getItem("axiomlens_api_key") || "");
  const [model, setModel] = useState(() => localStorage.getItem("axiomlens_model") || "openai/gpt-4o-mini");
  const [chatInput, setChatInput] = useState("");
  const [chatLoading, setChatLoading] = useState(false);
  const [chatMessages, setChatMessages] = useState<{ role: "tutor" | "learner"; text: string }[]>([]);

  if (!attempt) {
    return (
      <div className="panel">
        <div className="panel-header">
          <div>
            <h3 className="panel-title">Cognitive Diagnosis Bench</h3>
            <div className="panel-subtitle">Research-grounded conceptual change protocol</div>
          </div>
          <span className="step-chip active">Awaiting Prediction</span>
        </div>
        <p style={{ color: "var(--ink-secondary)", fontSize: 13.5, marginTop: 0 }}>
          AxiomLens never begins with a lecture. Sketch or commit your prediction and confidence level on the
          instrument bench first — the diagnostic engine measures empirical divergence against ground truth,
          classifies any historical cognitive fallacy, and launches Socratic reconstruction.
        </p>
        <div className="kpi-box" style={{ marginTop: 12 }}>
          <div className="kpi-label">Pedagogical Protocol</div>
          <div style={{ fontSize: 13, fontWeight: 700, marginTop: 4, color: "var(--ink)" }}>
            Predict → Observe Conflict → Diagnose Fallacy → Transfer Check
          </div>
          <div className="kpi-hint" style={{ marginTop: 4, lineHeight: 1.45 }}>
            Grounded in Hake (1998, <em>Am. J. Phys.</em> 66:64–74, <em>n</em> = 6,542): forcing explicit
            prediction before interactive observation lifts average normalized gain from{" "}
            <span className="mono">g = 0.23</span> to <span className="mono">g = 0.48</span>.
          </div>
        </div>

        <div className="per-benchmark" style={{ marginTop: 12 }}>
          <strong>Four Published Misconception Taxonomies Loaded:</strong>
          <ul style={{ margin: "6px 0 0", paddingLeft: 18, lineHeight: 1.55 }}>
            <li>Hestenes, Wells &amp; Swackhamer (1992) — Force Concept Inventory</li>
            <li>Eddy (1982) &amp; Gigerenzer (1995) — Base-Rate Natural Frequencies</li>
            <li>Sorva (2013) &amp; Götschi et al. (2003) — CS1 Notional Machines</li>
            <li>Dauphin et al. (2014) — Non-Convex Saddle Optimization</li>
          </ul>
        </div>
      </div>
    );
  }

  const activeMisc: MisconceptionDef =
    MISCONCEPTIONS[attempt.diagnosedMisconceptionId || defaultMisconceptionId] ||
    MISCONCEPTIONS[defaultMisconceptionId];
  const highConfidenceConflict = !attempt.predictedCorrectly && attempt.confidence >= 70;

  const handleSocraticPick = (sIdx: number, cIdx: number, isInsight: boolean) => {
    setSocraticAnswers((prev) => ({ ...prev, [sIdx]: cIdx }));
    if (isInsight) soundEngine.playPluck(6, true);
    else soundEngine.playDetent(true);
  };

  const handleTransferClick = (idx: number, isCorrect: boolean) => {
    setTransferSelected(idx);
    if (isCorrect) {
      soundEngine.playChime();
      onTransferPass();
    } else {
      soundEngine.playConflict();
    }
  };

  const handleAskTutor = async () => {
    const q = chatInput.trim();
    if (!q) return;
    soundEngine.playDetent(true);
    setChatMessages((prev) => [...prev, { role: "learner", text: q }]);
    setChatInput("");

    if (!apiKey.trim()) {
      const reply = `Socratic Probe (Local Deterministic Engine): Let's test your intuition against "${activeMisc.name}". ${activeMisc.counterExamplePrompt} Try altering one parameter in the Counterexample Sandbox and predict what changes before running it.`;
      setChatMessages((prev) => [...prev, { role: "tutor", text: reply }]);
      return;
    }

    localStorage.setItem("axiomlens_api_url", apiUrl);
    localStorage.setItem("axiomlens_api_key", apiKey);
    localStorage.setItem("axiomlens_model", model);

    setChatLoading(true);
    try {
      const resp = await fetch(apiUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model,
          messages: [
            {
              role: "system",
              content: `You are AxiomLens, a concise Socratic STEM tutor. The learner is investigating "${activeMisc.name}" (${activeMisc.whyBrainsBelieveIt}). NEVER lecture or dump the final answer directly. Ask one crisp, probing counter-example question (<= 65 words) referencing the live interactive simulation.`,
            },
            { role: "user", content: q },
          ],
          temperature: 0.4,
        }),
      });
      const data = await resp.json();
      const text =
        data?.choices?.[0]?.message?.content ||
        "Could not parse model reply. Verify your endpoint URL, model slug, and browser CORS support.";
      setChatMessages((prev) => [...prev, { role: "tutor", text }]);
    } catch (err) {
      setChatMessages((prev) => [
        ...prev,
        {
          role: "tutor",
          text: `Network/CORS error calling custom endpoint (${String(err)}). Built-in Socratic engine remains active above.`,
        },
      ]);
    } finally {
      setChatLoading(false);
    }
  };

  return (
    <div className="panel">
      <div className="panel-header">
        <div>
          <h3 className="panel-title">Diagnostic &amp; Socratic Coach</h3>
          <div className="panel-subtitle">Targeted conceptual reconstruction</div>
        </div>
        <span className={`step-chip ${attempt.transferPassed ? "done" : "active"}`}>
          {attempt.transferPassed
            ? "Concept Mastered"
            : attempt.predictedCorrectly
              ? "Verify Transfer"
              : "Conflict Active"}
        </span>
      </div>

      {/* Diagnosis Result Banner */}
      <div className={`diagnosis-card ${attempt.predictedCorrectly ? "aligned" : "conflict"}`}>
        <span className="diagnosis-tag">
          {attempt.predictedCorrectly
            ? "Mental Model Aligned"
            : highConfidenceConflict
              ? `High-Confidence Misconception (${attempt.confidence}%)`
              : "Cognitive Conflict Detected"}
        </span>
        <h4>
          {attempt.predictedCorrectly
            ? `Strong Intuition — Avoided ${activeMisc.shortLabel}`
            : activeMisc.name}
        </h4>
        <div className="lit-ref">
          <BookOpen size={12} style={{ verticalAlign: "-2px", marginRight: 5 }} />
          {activeMisc.literatureRef}
        </div>
        <p style={{ margin: "0 0 6px", fontSize: 13, color: "var(--ink)" }}>
          {attempt.predictedCorrectly
            ? `Your initial prediction matched ground truth at ${attempt.confidence}% confidence. Complete the novel-context Transfer Check below to prove deep conceptual mastery rather than pattern matching.`
            : activeMisc.whyBrainsBelieveIt}
        </p>
        <p style={{ margin: 0, fontSize: 12.5, fontWeight: 600, color: "var(--ink-secondary)" }}>
          Observe: {activeMisc.counterExamplePrompt}
        </p>

        {attempt.empirical && (
          <div className="empirical-callout">
            <strong>Empirical Trace:</strong> {attempt.empirical.summary}
          </div>
        )}
      </div>

      {/* Step-by-Step Socratic Reconstruction */}
      <div className="socratic-box">
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 6,
            fontWeight: 700,
            fontSize: 13.5,
            marginBottom: 9,
            color: "var(--ink)",
          }}
        >
          <Sparkles size={15} color="var(--cobalt)" /> Socratic Reconstruction (Zero-Key Interactive)
        </div>
        {activeMisc.socraticSteps.map((st, sIdx) => {
          const picked = socraticAnswers[sIdx];
          return (
            <div key={sIdx} style={{ marginBottom: 12 }}>
              <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 6, color: "var(--ink)" }}>
                Q{sIdx + 1}. {st.question}
              </div>
              <div className="choice-list" style={{ margin: "5px 0" }}>
                {st.choices.map((ch, cIdx) => (
                  <button
                    key={cIdx}
                    className={`choice-btn ${picked === cIdx ? "selected" : ""}`}
                    style={{ padding: "8px 11px", fontSize: 12.5 }}
                    onClick={() => handleSocraticPick(sIdx, cIdx, ch.isInsight)}
                  >
                    {ch.text}
                  </button>
                ))}
              </div>
              {picked !== undefined && (
                <div className={`feedback-note ${st.choices[picked].isInsight ? "good" : "nudge"}`}>
                  {st.choices[picked].feedback}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Transfer Verification Challenge */}
      <div className="socratic-box">
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 7 }}>
          <strong style={{ fontSize: 13.5, display: "inline-flex", alignItems: "center", gap: 6, color: "var(--ink)" }}>
            <CheckCircle2 size={15} color="var(--emerald)" /> Transfer Verification (New Context)
          </strong>
          {attempt.transferPassed && <span className="status-dot mastered">Verified +1 Mastery</span>}
        </div>
        <p style={{ margin: "0 0 8px", fontSize: 13, color: "var(--ink-secondary)" }}>
          {activeMisc.transferQuestion.prompt}
        </p>
        <div className="choice-list" style={{ margin: "5px 0" }}>
          {activeMisc.transferQuestion.options.map((opt, oIdx) => (
            <button
              key={oIdx}
              className={`choice-btn ${transferSelected === oIdx ? "selected" : ""}`}
              style={{ padding: "8px 11px", fontSize: 12.5 }}
              onClick={() => handleTransferClick(oIdx, opt.isCorrect)}
            >
              {opt.label}
            </button>
          ))}
        </div>
        {transferSelected !== null && (
          <div
            className={`feedback-note ${
              activeMisc.transferQuestion.options[transferSelected].isCorrect ? "good" : "nudge"
            }`}
          >
            {activeMisc.transferQuestion.options[transferSelected].explanation}
          </div>
        )}
      </div>

      {/* Optional Free-Form Socratic AI Drawer (BYOK or Offline) */}
      <div className="byok-panel">
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 8 }}>
          <strong style={{ fontSize: 12.5, display: "inline-flex", alignItems: "center", gap: 6, color: "var(--ink)" }}>
            <MessageSquare size={14} /> Ask a Socratic Follow-Up
          </strong>
          <button
            className="btn btn-secondary"
            style={{ padding: "4px 9px", fontSize: 11.5 }}
            onClick={() => setShowByok((s) => !s)}
          >
            <KeyRound size={12} /> {showByok ? "Hide BYOK" : "Optional LLM Key"}
          </button>
        </div>

        {showByok && (
          <div style={{ marginBottom: 9 }}>
            <div style={{ fontSize: 11, color: "var(--ink-muted)", marginBottom: 6 }}>
              API keys remain strictly in your browser localStorage. Works 100% offline with zero key.
            </div>
            <input
              className="input-field"
              value={apiUrl}
              onChange={(e) => setApiUrl(e.target.value)}
              placeholder="OpenAI-compatible endpoint URL"
            />
            <input
              className="input-field"
              value={model}
              onChange={(e) => setModel(e.target.value)}
              placeholder="Model (e.g., openai/gpt-4o-mini)"
            />
            <input
              className="input-field"
              type="password"
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              placeholder="Optional API key (leave empty for local Socratic probe)"
            />
          </div>
        )}

        {chatMessages.length > 0 && (
          <div className="chat-log">
            {chatMessages.map((m, i) => (
              <div key={i} className={`chat-msg ${m.role}`}>
                {m.text}
              </div>
            ))}
          </div>
        )}

        <div style={{ display: "flex", gap: 7 }}>
          <input
            className="input-field"
            style={{ marginBottom: 0 }}
            value={chatInput}
            onChange={(e) => setChatInput(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && handleAskTutor()}
            placeholder="Ask why the simulation behaves this way..."
          />
          <button
            className="btn btn-cobalt"
            disabled={chatLoading}
            onClick={handleAskTutor}
            style={{ padding: "7px 13px" }}
            aria-label="Send follow-up question"
          >
            <Send size={14} />
          </button>
        </div>
      </div>
    </div>
  );
};
