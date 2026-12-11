import React from "react";
import { CONCEPT_EDGES, CONCEPT_NODES, ConceptStatus, LabAttempt, LabId } from "../data/curriculum";
import { soundEngine } from "../utils/soundEngine";
import { CANVAS_PALETTES, ThemeMode } from "../utils/theme";

interface Props {
  attempts: Record<LabId, LabAttempt | undefined>;
  onSelectLab: (labId: LabId) => void;
  theme: ThemeMode;
}

export const KnowledgeGraphView: React.FC<Props> = ({ attempts, onSelectLab, theme }) => {
  const pal = CANVAS_PALETTES[theme];

  const getNodeStatus = (labId: LabId, misconceptionId: string): ConceptStatus => {
    const att = attempts[labId];
    if (!att) return "unexplored";
    if (att.transferPassed) return "mastered";
    if (att.diagnosedMisconceptionId === misconceptionId || !att.predictedCorrectly) return "misconception";
    return "reconstructing";
  };

  const nodeMap = Object.fromEntries(CONCEPT_NODES.map((n) => [n.id, n]));

  const statusStyle = (s: ConceptStatus) => {
    if (s === "mastered") return { fill: pal.emeraldSoft, stroke: pal.emerald, badge: "MASTERED" };
    if (s === "misconception") return { fill: pal.vermilionSoft, stroke: pal.vermilion, badge: "CONFLICT" };
    if (s === "reconstructing") return { fill: pal.cobaltSoft, stroke: pal.cobalt, badge: "VERIFYING" };
    return { fill: pal.bg, stroke: pal.inkMuted, badge: "UNEXPLORED" };
  };

  return (
    <div className="panel">
      <div className="panel-header">
        <div>
          <h3 className="panel-title">Cross-Domain Concept &amp; Misconception Atlas</h3>
          <div className="panel-subtitle">
            Engraved dependency links reveal deep structural transfers — e.g., mastering Newtonian Inertia directly
            illuminates Gradient Descent Momentum. Click any plate to open its laboratory.
          </div>
        </div>
      </div>

      <div className="graph-wrap">
        <svg viewBox="0 0 980 340" style={{ width: "100%", height: "auto", display: "block" }}>
          <defs>
            <pattern id="atlas-grid" width="28" height="28" patternUnits="userSpaceOnUse">
              <path d="M 28 0 L 0 0 0 28" fill="none" stroke={pal.gridMinor} strokeWidth="1" />
            </pattern>
            <marker
              id="arrow-monograph"
              viewBox="0 0 10 10"
              refX="9"
              refY="5"
              markerWidth="6"
              markerHeight="6"
              orient="auto-start-reverse"
            >
              <path d="M 0 0 L 10 5 L 0 10 z" fill={pal.brass} />
            </marker>
          </defs>

          <rect width="980" height="340" fill={pal.bg} />
          <rect width="980" height="340" fill="url(#atlas-grid)" />

          {CONCEPT_EDGES.map((e, i) => {
            const a = nodeMap[e.from];
            const b = nodeMap[e.to];
            const mx = (a.x + b.x) / 2;
            const my = (a.y + b.y) / 2 - (a.y === b.y ? 32 : 0);
            const pathD = `M ${a.x} ${a.y} Q ${mx} ${my} ${b.x} ${b.y}`;
            return (
              <g key={i}>
                <path
                  d={pathD}
                  fill="none"
                  stroke={pal.brass}
                  strokeOpacity={0.55}
                  strokeWidth="1.75"
                  strokeDasharray="5 4"
                  markerEnd="url(#arrow-monograph)"
                />
                <circle r="2.8" fill={pal.cobalt}>
                  <animateMotion dur={`${3.6 + i * 0.55}s`} repeatCount="indefinite" path={pathD} />
                </circle>
                <rect
                  x={mx - 58}
                  y={my + (a.y === b.y ? -8 : -16)}
                  width="116"
                  height="16"
                  rx="4"
                  fill={pal.bg}
                  fillOpacity={0.9}
                />
                <text
                  x={mx}
                  y={my + (a.y === b.y ? 3 : -5)}
                  textAnchor="middle"
                  fontSize="9.5"
                  fontFamily="IBM Plex Mono, monospace"
                  fontWeight="600"
                  fill={pal.inkSoft}
                >
                  {e.relation}
                </text>
              </g>
            );
          })}

          {CONCEPT_NODES.map((n) => {
            const st = getNodeStatus(n.labId, n.misconceptionId);
            const c = statusStyle(st);
            return (
              <g
                key={n.id}
                transform={`translate(${n.x - 88}, ${n.y - 40})`}
                style={{ cursor: "pointer" }}
                onClick={() => {
                  soundEngine.playDetent(true);
                  onSelectLab(n.labId);
                }}
              >
                <rect width="176" height="80" rx="8" fill={c.fill} stroke={c.stroke} strokeWidth="1.8" />
                <text
                  x="11"
                  y="20"
                  fontSize="9"
                  fontWeight="700"
                  fontFamily="IBM Plex Mono, monospace"
                  fill={c.stroke}
                >
                  {n.domain.toUpperCase()} · {c.badge}
                </text>
                <text
                  x="11"
                  y="44"
                  fontSize="14.5"
                  fontWeight="700"
                  fontFamily="Newsreader, Georgia, serif"
                  fill={pal.ink}
                >
                  {n.label}
                </text>
                <text
                  x="11"
                  y="64"
                  fontSize="10"
                  fontFamily="Plus Jakarta Sans, sans-serif"
                  fontWeight="600"
                  fill={pal.cobalt}
                >
                  Open plate →
                </text>
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
};
