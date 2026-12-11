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
    if (s === "mastered") return { fill: "rgba(52, 211, 153, 0.14)", stroke: "#34d399", badge: "MASTERED" };
    if (s === "misconception") return { fill: "rgba(251, 113, 133, 0.14)", stroke: "#fb7185", badge: "CONFLICT" };
    if (s === "reconstructing") return { fill: "rgba(56, 189, 248, 0.14)", stroke: "#38bdf8", badge: "VERIFYING" };
    return { fill: "rgba(15, 23, 42, 0.85)", stroke: "rgba(148, 163, 184, 0.35)", badge: "UNEXPLORED" };
  };

  return (
    <div className="panel">
      <div className="panel-header">
        <div>
          <h3 className="panel-title">Live Cross-Domain Concept Knowledge Graph</h3>
          <div style={{ fontSize: 13, color: "var(--ink-soft)" }}>
            Luminous transfer links show how mastering Newtonian Inertia directly unlocks Gradient Descent Momentum. Click any node to enter its laboratory.
          </div>
        </div>
      </div>

      <div className="graph-wrap">
        <svg viewBox="0 0 980 340" style={{ width: "100%", height: "auto", display: "block" }}>
          <defs>
            <marker id="arrow-obs" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
              <path d="M 0 0 L 10 5 L 0 10 z" fill="#38bdf8" />
            </marker>
            <filter id="glow-obs">
              <feGaussianBlur stdDeviation="3" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
          </defs>

          {CONCEPT_EDGES.map((e, i) => {
            const a = nodeMap[e.from];
            const b = nodeMap[e.to];
            const mx = (a.x + b.x) / 2;
            const my = (a.y + b.y) / 2 - (a.y === b.y ? 28 : 0);
            const pathD = `M ${a.x} ${a.y} Q ${mx} ${my} ${b.x} ${b.y}`;
            return (
              <g key={i}>
                <path d={pathD} fill="none" stroke="rgba(56, 189, 248, 0.32)" strokeWidth="2" strokeDasharray="5 5" markerEnd="url(#arrow-obs)" />
                <circle r="3" fill="#38bdf8" filter="url(#glow-obs)">
                  <animateMotion dur={`${3.2 + i * 0.5}s`} repeatCount="indefinite" path={pathD} />
                </circle>
                <text x={mx} y={my + (a.y === b.y ? 6 : -5)} textAnchor="middle" fontSize="10" fontFamily="JetBrains Mono, monospace" fill="#94a3b8">
                  {e.relation}
                </text>
              </g>
            );
          })}

          {CONCEPT_NODES.map((n) => {
            const st = getNodeStatus(n.labId, n.misconceptionId);
            const c = statusColor(st);
            return (
              <g key={n.id} transform={`translate(${n.x - 88}, ${n.y - 40})`} style={{ cursor: "pointer" }} onClick={() => onSelectLab(n.labId)}>
                <rect width="176" height="80" rx="13" fill={c.fill} stroke={c.stroke} strokeWidth="1.8" />
                <text x="12" y="21" fontSize="9.5" fontWeight="700" fontFamily="JetBrains Mono, monospace" fill={c.stroke}>
                  {n.domain.toUpperCase()} · {c.badge}
                </text>
                <text x="12" y="45" fontSize="14.5" fontWeight="700" fontFamily="Newsreader, Georgia, serif" fill="#f8fafc">
                  {n.label}
                </text>
                <text x="12" y="64" fontSize="10" fontFamily="Space Grotesk, sans-serif" fill="#94a3b8">
                  Launch lab →
                </text>
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
};
