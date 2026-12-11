import React from "react";
import { CONCEPT_EDGES, CONCEPT_NODES, ConceptStatus, LabAttempt, LabId } from "../data/curriculum";

interface Props {
  attempts: Record<LabId, LabAttempt | undefined>;
  onSelectLab: (labId: LabId) => void;
}

export const KnowledgeGraphView: React.FC<Props> = ({ attempts, onSelectLab }) => {
  const getNodeStatus = (labId: LabId, misconceptionId: string): ConceptStatus => {
    const att = attempts[labId];
    if (!att) return "unexplored";
    if (att.transferPassed) return "mastered";
    if (att.diagnosedMisconceptionId === misconceptionId || !att.predictedCorrectly) return "misconception";
    return "reconstructing";
  };

  const nodeMap = Object.fromEntries(CONCEPT_NODES.map((n) => [n.id, n]));

  const statusColor = (s: ConceptStatus) => {
    if (s === "mastered") return { fill: "#ecfdf5", stroke: "#059669", text: "#065f46", badge: "MASTERED" };
    if (s === "misconception") return { fill: "#fff1f2", stroke: "#e11d48", text: "#9f1239", badge: "CONFLICT" };
    if (s === "reconstructing") return { fill: "#eff6ff", stroke: "#1d4ed8", text: "#1e3a8a", badge: "VERIFYING" };
    return { fill: "#ffffff", stroke: "#cbd5e1", text: "#475569", badge: "UNEXPLORED" };
  };

  return (
    <div className="panel">
      <div className="panel-header">
        <div>
          <h3 className="panel-title">Live Concept &amp; Misconception Knowledge Graph</h3>
          <div style={{ fontSize: 13, color: "var(--ink-secondary)" }}>
            Maps cross-domain conceptual dependencies (notice how Newtonian Inertia transfers directly to Gradient Momentum!). Click any node to open its lab.
          </div>
        </div>
      </div>

      <div className="graph-wrap">
        <svg viewBox="0 0 980 330" style={{ width: "100%", height: "auto", display: "block" }}>
          <defs>
            <marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
              <path d="M 0 0 L 10 5 L 0 10 z" fill="#94a3b8" />
            </marker>
          </defs>

          {/* Edges */}
          {CONCEPT_EDGES.map((e, i) => {
            const a = nodeMap[e.from];
            const b = nodeMap[e.to];
            const mx = (a.x + b.x) / 2;
            const my = (a.y + b.y) / 2 - (a.y === b.y ? 22 : 0);
            return (
              <g key={i}>
                <path
                  d={`M ${a.x} ${a.y} Q ${mx} ${my} ${b.x} ${b.y}`}
                  fill="none"
                  stroke="#cbd5e1"
                  strokeWidth="2"
                  strokeDasharray="5 4"
                  markerEnd="url(#arrow)"
                />
                <text
                  x={mx}
                  y={my + (a.y === b.y ? 8 : -4)}
                  textAnchor="middle"
                  fontSize="10"
                  fontFamily="JetBrains Mono, monospace"
                  fill="#64748b"
                >
                  {e.relation}
                </text>
              </g>
            );
          })}

          {/* Nodes */}
          {CONCEPT_NODES.map((n) => {
            const st = getNodeStatus(n.labId, n.misconceptionId);
            const c = statusColor(st);
            return (
              <g
                key={n.id}
                transform={`translate(${n.x - 86}, ${n.y - 38})`}
                style={{ cursor: "pointer" }}
                onClick={() => onSelectLab(n.labId)}
              >
                <rect
                  width="172"
                  height="76"
                  rx="12"
                  fill={c.fill}
                  stroke={c.stroke}
                  strokeWidth="2"
                />
                <text x="12" y="20" fontSize="9.5" fontWeight="700" fontFamily="JetBrains Mono, monospace" fill={c.stroke}>
                  {n.domain.toUpperCase()} · {c.badge}
                </text>
                <text x="12" y="42" fontSize="13.5" fontWeight="700" fontFamily="Newsreader, Georgia, serif" fill="#141923">
                  {n.label}
                </text>
                <text x="12" y="60" fontSize="10" fontFamily="Plus Jakarta Sans, sans-serif" fill="#475569">
                  Click to enter lab →
                </text>
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
};
