import React, { useState } from "react";
import { BookOpen, CheckCircle2, KeyRound, MessageSquare, Send, Sparkles } from "lucide-react";
import { LabAttempt, MISCONCEPTIONS, MisconceptionDef } from "../data/curriculum";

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
  const [apiUrl, setApiUrl] = useState(() => localStorage.getItem("axiomlens_api_url") || "https://openrouter.ai/api/v1/chat/completions");
  const [apiKey, setApiKey] = useState(() => localStorage.getItem("axiomlens_api_key") || "");
  const [model, setModel] = useState(() => localStorage.getItem("axiomlens_model") || "openai/gpt-4o-mini");
  const [chatInput, setChatInput] = useState("");
  const [chatLoading, setChatLoading] = useState(false);
  const [chatMessages, setChatMessages] = useState<{ role: "tutor" | "learner"; text: string }[]>([]);

  if (!attempt) {
    return (
      <div className="panel">
        <div className="panel-header">
          <h3 className="panel-title">Cognitive Diagnosis Engine</h3>
          <span className="step-chip active">Awaiting Prediction</span>
        </div>
        <p style={{ color: "var(--ink-secondary)", fontSize: 14, marginTop: 0 }}>
          AxiomLens never starts with a lecture. Commit a prediction and your confidence level on the left first — the diagnostic engine will compare your mental model against the live simulation, classify any underlying misconception, and launch targeted Socratic reconstruction.
        </p>
        <div className="kpi-box" style={{ marginTop: 14 }}>
          <div className="kpi-label">Pedagogical Method</div>
          <div style={{ fontSize: 13.5, fontWeight: 600, marginTop: 4 }}>
            Predict → Observe Conflict → Diagnose Misconception → Transfer Check
          </div>
          <div className="kpi-hint">
            Grounded in Hake (1998) Interactive Engagement &amp; Mazur Peer Instruction: forcing commitment before observation doubles normalized learning gain.
          </div>
        </div>
      </div>
    );
  }

  const activeMisc: MisconceptionDef =
    MISCONCEPTIONS[attempt.diagnosedMisconceptionId || defaultMisconceptionId];
  const highConfidenceConflict = !attempt.predictedCorrectly && attempt.confidence >= 70;

  const handleTransferClick = (idx: number, isCorrect: boolean) => {
    setTransferSelected(idx);
    if (isCorrect) {
      onTransferPass();
    }
  };

  const handleAskTutor = async () => {
    const q = chatInput.trim();
    if (!q) return;
    setChatMessages((prev) => [...prev, { role: "learner", text: q }]);
    setChatInput("");

    if (!apiKey.trim()) {
      // Built-in deterministic Socratic fallback when no API key is configured
      const reply = `Socratic Probe (Offline Engine): Let's test your intuition against "${activeMisc.name}". ${activeMisc.counterExamplePrompt} Before accepting any rule, ask: what single variable in the simulation directly changes when you alter the initial condition?`;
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
        <h3 className="panel-title">Diagnostic &amp; Socratic Coach</h3>
        <span className={`step-chip ${attempt.transferPassed ? "done" : "active"}`}>
          {attempt.transferPassed ? "Concept Mastered" : attempt.predictedCorrectly ? "Verify Transfer" : "Conflict Active"}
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
        <p style={{ margin: "0 0 6px", fontSize: 13.5 }}>
          {attempt.predictedCorrectly
            ? `Your initial prediction matched ground truth at ${attempt.confidence}% confidence. Complete the novel Transfer Check below to confirm deep conceptual understanding rather than surface pattern matching.`
            : activeMisc.whyBrainsBelieveIt}
        </p>
        <p style={{ margin: 0, fontSize: 13, fontWeight: 600 }}>
          Observe: {activeMisc.counterExamplePrompt}
        </p>
      </div>

      {/* Step-by-Step Socratic Reconstruction */}
      <div className="socratic-box">
        <div style={{ display: "flex", alignItems: "center", gap: 6, fontWeight: 700, fontSize: 14, marginBottom: 10 }}>
          <Sparkles size={16} color="var(--cobalt)" /> Socratic Reconstruction (Zero-Key Interactive)
        </div>
        {activeMisc.socraticSteps.map((st, sIdx) => {
          const picked = socraticAnswers[sIdx];
          return (
            <div key={sIdx} style={{ marginBottom: 14 }}>
              <div style={{ fontSize: 13.5, fontWeight: 600, marginBottom: 8 }}>
                Q{sIdx + 1}. {st.question}
              </div>
              <div className="choice-list" style={{ margin: "6px 0" }}>
                {st.choices.map((ch, cIdx) => (
                  <button
                    key={cIdx}
                    className={`choice-btn ${picked === cIdx ? "selected" : ""}`}
                    style={{ padding: "9px 12px", fontSize: 13 }}
                    onClick={() => setSocraticAnswers((prev) => ({ ...prev, [sIdx]: cIdx }))}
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
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 8 }}>
          <strong style={{ fontSize: 14, display: "inline-flex", alignItems: "center", gap: 6 }}>
            <CheckCircle2 size={16} color="var(--emerald)" /> Transfer Verification (New Context)
          </strong>
          {attempt.transferPassed && (
            <span className="status-dot mastered">Verified +1 Mastery</span>
          )}
        </div>
        <p style={{ margin: "0 0 8px", fontSize: 13.5 }}>{activeMisc.transferQuestion.prompt}</p>
        <div className="choice-list" style={{ margin: "6px 0" }}>
          {activeMisc.transferQuestion.options.map((opt, oIdx) => (
            <button
              key={oIdx}
              className={`choice-btn ${transferSelected === oIdx ? "selected" : ""}`}
              style={{ padding: "9px 12px", fontSize: 13 }}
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
          <strong style={{ fontSize: 13, display: "inline-flex", alignItems: "center", gap: 6 }}>
            <MessageSquare size={15} /> Ask a Follow-Up Question
          </strong>
          <button
            className="btn btn-secondary"
            style={{ padding: "4px 10px", fontSize: 12 }}
            onClick={() => setShowByok((s) => !s)}
          >
            <KeyRound size={13} /> {showByok ? "Hide BYOK Settings" : "Optional Live LLM Key"}
          </button>
        </div>

        {showByok && (
          <div style={{ marginBottom: 10 }}>
            <div style={{ fontSize: 11.5, color: "var(--ink-muted)", marginBottom: 6 }}>
              Keys stay in your browser localStorage only. Works offline without any key.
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
              placeholder="Optional API key (leave empty for built-in Socratic probe)"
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

        <div style={{ display: "flex", gap: 8 }}>
          <input
            className="input-field"
            style={{ marginBottom: 0 }}
            value={chatInput}
            onChange={(e) => setChatInput(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && handleAskTutor()}
            placeholder="Ask why the simulation behaves this way..."
          />
          <button className="btn btn-cobalt" disabled={chatLoading} onClick={handleAskTutor} style={{ padding: "8px 14px" }}>
            <Send size={14} />
          </button>
        </div>
      </div>
    </div>
  );
};
