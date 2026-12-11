import React, { useEffect, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, Pause, Play, Sliders, Sparkles } from "lucide-react";
import { EmpiricalMetrics } from "../data/curriculum";
import { soundEngine } from "../utils/soundEngine";
import { CANVAS_PALETTES, ThemeMode } from "../utils/theme";

interface Props {
  onPredictCommit: (
    predictedCorrectly: boolean,
    confidence: number,
    misconceptionId: string | null,
    empirical?: EmpiricalMetrics
  ) => void;
  hasCommitted: boolean;
  theme: ThemeMode;
}

type TrapMode = "factorial" | "fibonacci" | "bsearch";

interface FrameRecord {
  id: number;
  call: string;
  addr: string;
  locals: string;
  pending: string;
  status: "active" | "paused" | "returning" | "redundant" | "cached";
}

interface TreeNode {
  id: number;
  parentId: number | null;
  label: string;
  argKey: number;
  depth: number;
  state: "active" | "done" | "redundant" | "cached";
  retVal?: number;
  isRedundant?: boolean;
  isCacheHit?: boolean;
}

interface TraceStep {
  step: number;
  line: number;
  caption: string;
  depth: number;
  isReturning: boolean;
  frames: FrameRecord[];
  treeNodes: TreeNode[];
  memoSnapshot?: Record<number, number>;
  bsearchBounds?: { arr: number[]; target: number; lo: number; hi: number; mid: number };
  outputSoFar: string;
  totalCallsSoFar: number;
  redundantCallsSoFar: number;
}

const BSEARCH_ARR = [3, 8, 14, 21, 29, 34, 42, 57, 68, 79, 91];

function buildFactorialTrace(nInput: number): TraceStep[] {
  const steps: TraceStep[] = [];
  const stack: FrameRecord[] = [];
  const tree: TreeNode[] = [];
  let nextId = 1;
  let stepNo = 1;

  const snap = (line: number, caption: string, isReturning: boolean, outputSoFar: string) => {
    steps.push({
      step: stepNo++,
      line,
      caption,
      depth: Math.max(0, stack.length - 1),
      isReturning,
      frames: stack.map((f) => ({ ...f })),
      treeNodes: tree.map((t) => ({ ...t })),
      outputSoFar,
      totalCallsSoFar: tree.length,
      redundantCallsSoFar: 0,
    });
  };

  function run(n: number, parentId: number | null): number {
    const id = nextId++;
    const addr = `0x${(0x1040 + stack.length * 0x40).toString(16).toUpperCase()}`;
    if (stack.length > 0) stack[stack.length - 1].status = "paused";
    const frame: FrameRecord = {
      id,
      call: `fact(${n})`,
      addr,
      locals: `n = ${n}`,
      pending: n <= 1 ? "base case check" : `waiting: ${n} × fact(${n - 1})`,
      status: "active",
    };
    stack.push(frame);
    const node: TreeNode = { id, parentId, label: `fact(${n})`, argKey: n, depth: stack.length - 1, state: "active" };
    tree.push(node);

    snap(
      1,
      `Push Frame #${stack.length} (${addr}): allocates private local n = ${n} (caller's n stays untouched below).`,
      false,
      "—"
    );

    if (n <= 1) {
      frame.pending = "return 1 (base case)";
      frame.status = "returning";
      node.state = "done";
      node.retVal = 1;
      snap(2, `Base case reached in fact(1) at ${addr}. Returns 1 strictly to its caller one frame below.`, true, "1 → caller");
      stack.pop();
      return 1;
    }

    const sub = run(n - 1, id);
    const res = n * sub;
    frame.status = "returning";
    frame.pending = `${n} × ${sub} = ${res} → return ${res}`;
    node.state = "done";
    node.retVal = res;
    snap(
      4,
      `Unwind Frame #${stack.length} (${addr}): uses its OWN preserved n = ${n} → ${n} × ${sub} = ${res}.`,
      true,
      stack.length === 1 ? `Final = ${res}` : `${res} → caller`
    );
    stack.pop();
    return res;
  }

  run(nInput, null);
  return steps;
}

function buildFibTrace(nInput: number, useMemo: boolean): TraceStep[] {
  const steps: TraceStep[] = [];
  const stack: FrameRecord[] = [];
  const tree: TreeNode[] = [];
  const seenCounts: Record<number, number> = {};
  const memo: Record<number, number> = {};
  let nextId = 1;
  let stepNo = 1;
  let redundantTotal = 0;

  const snap = (line: number, caption: string, isReturning: boolean, outputSoFar: string) => {
    steps.push({
      step: stepNo++,
      line,
      caption,
      depth: Math.max(0, stack.length - 1),
      isReturning,
      frames: stack.map((f) => ({ ...f })),
      treeNodes: tree.map((t) => ({ ...t })),
      memoSnapshot: useMemo ? { ...memo } : undefined,
      outputSoFar,
      totalCallsSoFar: tree.length,
      redundantCallsSoFar: redundantTotal,
    });
  };

  function run(n: number, parentId: number | null): number {
    const id = nextId++;
    const addr = `0x${(0x2000 + stack.length * 0x40).toString(16).toUpperCase()}`;
    if (stack.length > 0) stack[stack.length - 1].status = "paused";

    const alreadyComputed = (seenCounts[n] || 0) >= 1;
    const isCacheHit = useMemo && Object.prototype.hasOwnProperty.call(memo, n);
    const isRedundant = !useMemo && alreadyComputed;
    if (isRedundant) redundantTotal++;

    const frame: FrameRecord = {
      id,
      call: `fib(${n})`,
      addr,
      locals: `n = ${n}`,
      pending: isCacheHit ? `MEMO HIT → ${memo[n]}` : isRedundant ? `REDUNDANT RECOMPUTE of fib(${n})` : `computing fib(${n})`,
      status: isCacheHit ? "cached" : isRedundant ? "redundant" : "active",
    };
    stack.push(frame);

    const node: TreeNode = {
      id,
      parentId,
      label: `f(${n})`,
      argKey: n,
      depth: stack.length - 1,
      state: isCacheHit ? "cached" : isRedundant ? "redundant" : "active",
      isRedundant,
      isCacheHit,
    };
    tree.push(node);

    if (isCacheHit) {
      node.retVal = memo[n];
      snap(
        2,
        `Cache HIT for fib(${n}) = ${memo[n]}! Memo table skips the entire redundant subtree instantly.`,
        true,
        `memo[${n}] = ${memo[n]}`
      );
      stack.pop();
      return memo[n];
    }

    snap(
      1,
      isRedundant
        ? `REDUNDANT subcall fib(${n}) pushed at ${addr}! Without memoization, identical subtrees recompute exponentially.`
        : `Push fib(${n}) at ${addr} (stack depth ${stack.length}).`,
      false,
      "—"
    );

    if (n <= 1) {
      seenCounts[n] = (seenCounts[n] || 0) + 1;
      if (useMemo) memo[n] = n;
      frame.status = "returning";
      frame.pending = `return ${n} (base case)`;
      node.state = isRedundant ? "redundant" : "done";
      node.retVal = n;
      snap(3, `Base case fib(${n}) returns ${n}.`, true, `${n} → caller`);
      stack.pop();
      return n;
    }

    const left = run(n - 1, id);
    frame.pending = `got f(${n - 1})=${left}, now calling f(${n - 2})`;
    const right = run(n - 2, id);
    const res = left + right;
    seenCounts[n] = (seenCounts[n] || 0) + 1;
    if (useMemo) memo[n] = res;

    frame.status = "returning";
    frame.pending = `${left} + ${right} = ${res} → return ${res}`;
    node.state = isRedundant ? "redundant" : "done";
    node.retVal = res;
    snap(
      4,
      `Unwind fib(${n}): ${left} + ${right} = ${res}${useMemo ? ` (stored in memo[${n}])` : ""}.`,
      true,
      stack.length === 1 ? `Final = ${res}` : `${res} → caller`
    );
    stack.pop();
    return res;
  }

  run(nInput, null);
  return steps;
}

function buildBinarySearchTrace(target: number): TraceStep[] {
  const steps: TraceStep[] = [];
  const stack: FrameRecord[] = [];
  const tree: TreeNode[] = [];
  let nextId = 1;
  let stepNo = 1;

  const snap = (
    line: number,
    caption: string,
    isReturning: boolean,
    bounds: { lo: number; hi: number; mid: number },
    outputSoFar: string
  ) => {
    steps.push({
      step: stepNo++,
      line,
      caption,
      depth: Math.max(0, stack.length - 1),
      isReturning,
      frames: stack.map((f) => ({ ...f })),
      treeNodes: tree.map((t) => ({ ...t })),
      bsearchBounds: { arr: BSEARCH_ARR, target, ...bounds },
      outputSoFar,
      totalCallsSoFar: tree.length,
      redundantCallsSoFar: 0,
    });
  };

  function run(lo: number, hi: number, parentId: number | null): number {
    const id = nextId++;
    const addr = `0x${(0x3000 + stack.length * 0x40).toString(16).toUpperCase()}`;
    if (stack.length > 0) stack[stack.length - 1].status = "paused";
    const mid = Math.floor((lo + hi) / 2);

    const frame: FrameRecord = {
      id,
      call: `bsearch(${lo}, ${hi})`,
      addr,
      locals: `lo=${lo}, hi=${hi}, mid=${mid}`,
      pending: lo > hi ? "empty interval" : `arr[${mid}] = ${BSEARCH_ARR[mid]} vs ${target}`,
      status: "active",
    };
    stack.push(frame);
    const node: TreeNode = { id, parentId, label: `[${lo}..${hi}]`, argKey: mid, depth: stack.length - 1, state: "active" };
    tree.push(node);

    snap(
      2,
      `Frame #${stack.length} (${addr}): inspects midpoint arr[${mid}] = ${BSEARCH_ARR[mid]} inside [${lo}..${hi}].`,
      false,
      { lo, hi, mid },
      "—"
    );

    if (lo > hi) {
      frame.status = "returning";
      frame.pending = "return -1 (not found)";
      node.state = "done";
      node.retVal = -1;
      snap(1, `Empty interval (lo > hi): target ${target} absent, return -1.`, true, { lo, hi, mid }, "-1");
      stack.pop();
      return -1;
    }

    if (BSEARCH_ARR[mid] === target) {
      frame.status = "returning";
      frame.pending = `FOUND at index ${mid} → return ${mid}`;
      node.state = "done";
      node.retVal = mid;
      snap(3, `Match! arr[${mid}] === ${target}. Unwinds index ${mid} back up O(log n) frames.`, true, { lo, hi, mid }, `idx = ${mid}`);
      stack.pop();
      return mid;
    }

    const res =
      BSEARCH_ARR[mid] < target ? run(mid + 1, hi, id) : run(lo, mid - 1, id);

    frame.status = "returning";
    frame.pending = `passes index ${res} back to caller`;
    node.state = "done";
    node.retVal = res;
    snap(4, `Unwind Frame #${stack.length} (${addr}): forwards index ${res} up the stack.`, true, { lo, hi, mid }, `idx = ${res}`);
    stack.pop();
    return res;
  }

  run(0, BSEARCH_ARR.length - 1, null);
  return steps;
}

const CODE_BY_TRAP: Record<TrapMode, string[]> = {
  factorial: [
    "function fact(n) {",
    "  if (n <= 1) return 1;",
    "  const sub = fact(n - 1);",
    "  return n * sub; // Private frame binding `n`!",
    "}",
  ],
  fibonacci: [
    "function fib(n) {",
    "  if (memo && n in memo) return memo[n];",
    "  if (n <= 1) return n;",
    "  return fib(n - 1) + fib(n - 2);",
    "}",
  ],
  bsearch: [
    "function bsearch(arr, target, lo, hi) {",
    "  const mid = (lo + hi) >> 1; // Halves interval",
    "  if (arr[mid] === target) return mid;",
    "  return arr[mid] < target ? bsearch(..., mid+1, hi) : bsearch(..., lo, mid-1);",
    "}",
  ],
};

type RecChoice = "correct_24" | "overwrite_1" | "shortcircuit_1";

export const RecursionLab: React.FC<Props> = ({ onPredictCommit, hasCommitted, theme }) => {
  const [trap, setTrap] = useState<TrapMode>("factorial");
  const [factN, setFactN] = useState<number>(4);
  const [fibN, setFibN] = useState<number>(5);
  const [memoize, setMemoize] = useState<boolean>(false);
  const [targetVal, setTargetVal] = useState<number>(68);

  const [choice, setChoice] = useState<RecChoice | null>(null);
  const [confidence, setConfidence] = useState<number>(75);
  const [stepIdx, setStepIdx] = useState<number>(0);
  const [autoPlaying, setAutoPlaying] = useState<boolean>(false);
  const [revealed, setRevealed] = useState<boolean>(hasCommitted);

  const trace = useMemo(() => {
    if (trap === "factorial") return buildFactorialTrace(factN);
    if (trap === "fibonacci") return buildFibTrace(fibN, memoize);
    return buildBinarySearchTrace(targetVal);
  }, [trap, factN, fibN, memoize, targetVal]);

  const safeStepIdx = Math.min(stepIdx, trace.length - 1);
  const snap = trace[safeStepIdx];

  // Auto-step timer with acoustic harmonic depth pitch!
  useEffect(() => {
    if (!autoPlaying) return;
    if (safeStepIdx >= trace.length - 1) {
      setAutoPlaying(false);
      return;
    }
    const id = window.setTimeout(() => {
      const next = Math.min(trace.length - 1, safeStepIdx + 1);
      setStepIdx(next);
      soundEngine.playPluck(trace[next].depth, trace[next].isReturning);
    }, 520);
    return () => window.clearTimeout(id);
  }, [autoPlaying, safeStepIdx, trace]);

  const jumpStep = (next: number) => {
    const clamped = Math.max(0, Math.min(trace.length - 1, next));
    setStepIdx(clamped);
    soundEngine.playPluck(trace[clamped].depth, trace[clamped].isReturning);
  };

  const switchTrap = (nextTrap: TrapMode) => {
    soundEngine.playDetent(true);
    setTrap(nextTrap);
    setAutoPlaying(false);
    setStepIdx(0);
  };

  const handleCommit = () => {
    if (!choice) return;
    setRevealed(true);
    setTrap("factorial");
    setFactN(4);
    const peakStep = 3; // Peak depth of fact(4)
    setStepIdx(peakStep);

    const correct = choice === "correct_24";
    const miscId =
      choice === "overwrite_1"
        ? "shared-var-overwrite"
        : choice === "shortcircuit_1"
          ? "base-case-shortcircuit"
          : null;

    if (correct) soundEngine.playChime();
    else soundEngine.playConflict();

    onPredictCommit(correct, confidence, miscId, {
      label: correct
        ? "Isolated LIFO Frame Model"
        : choice === "overwrite_1"
          ? "Shared-Variable Loop Overwrite"
          : "Base-Case Immediate Exit",
      summary: correct
        ? "Predicted fact(4) = 24 with isolated frames"
        : choice === "overwrite_1"
          ? "Predicted shared `n` overwritten to 1 (1×1×1×1 = 1)"
          : "Predicted immediate base-case exit returning 1",
      predictedValue: choice === "correct_24" ? "24" : "1",
      groundTruthValue: "24 (4 isolated frames)",
    });
  };

  // Layout SVG Call-Tree positions cleanly using subtree leaf spacing
  const treeLayout = useMemo(() => {
    const nodes = snap.treeNodes;
    if (nodes.length === 0) return { positions: new Map<number, { x: number; y: number }>(), width: 520, height: 150 };

    const childrenMap = new Map<number | null, TreeNode[]>();
    for (const n of nodes) {
      const list = childrenMap.get(n.parentId) || [];
      list.push(n);
      childrenMap.set(n.parentId, list);
    }

    let leafCursor = 0;
    const xMap = new Map<number, number>();
    let maxDepth = 0;

    const assign = (id: number, depth: number): number => {
      if (depth > maxDepth) maxDepth = depth;
      const kids = childrenMap.get(id) || [];
      if (kids.length === 0) {
        const x = leafCursor * 56 + 34;
        leafCursor++;
        xMap.set(id, x);
        return x;
      }
      const kidXs = kids.map((k) => assign(k.id, depth + 1));
      const midX = (kidXs[0] + kidXs[kidXs.length - 1]) / 2;
      xMap.set(id, midX);
      return midX;
    };

    const roots = childrenMap.get(null) || [];
    roots.forEach((r) => assign(r.id, 0));

    const positions = new Map<number, { x: number; y: number }>();
    const rawW = Math.max(520, leafCursor * 56 + 40);
    const offsetX = Math.max(0, (520 - (leafCursor * 56 + 20)) / 2);
    for (const n of nodes) {
      positions.set(n.id, {
        x: (xMap.get(n.id) ?? 40) + offsetX,
        y: 26 + n.depth * 42,
      });
    }
    return { positions, width: rawW, height: Math.max(125, (maxDepth + 1) * 42 + 24) };
  }, [snap.treeNodes]);

  const pal = CANVAS_PALETTES[theme];

  return (
    <div>
      {/* 3 Classic CS1 Misconception Trap Switcher */}
      <div className="preset-strip">
        <button className={`preset-btn ${trap === "factorial" ? "active" : ""}`} onClick={() => switchTrap("factorial")}>
          1. Factorial Stack Frames
        </button>
        <button className={`preset-btn ${trap === "fibonacci" ? "active" : ""}`} onClick={() => switchTrap("fibonacci")}>
          2. Exponential Fibonacci Tree
        </button>
        <button className={`preset-btn ${trap === "bsearch" ? "active" : ""}`} onClick={() => switchTrap("bsearch")}>
          3. Binary Search Half-Interval
        </button>
      </div>

      {/* Synchronized Code Plate */}
      <div className="code-plate" style={{ marginBottom: 10 }}>
        {CODE_BY_TRAP[trap].map((line, i) => {
          const lineNo = i + 1;
          const highlighted = (revealed || trap !== "factorial") && snap.line === lineNo;
          return (
            <div
              key={lineNo}
              style={{
                padding: "1px 8px",
                borderRadius: 4,
                background: highlighted ? "rgba(90, 155, 255, 0.25)" : "transparent",
                borderLeft: highlighted ? "3px solid #5A9BFF" : "3px solid transparent",
              }}
            >
              <span style={{ color: "#788398", marginRight: 12 }}>{lineNo}</span>
              {line}
            </div>
          );
        })}
      </div>

      {/* Interactive Time Machine & Call-Tree + Stack Memory Inspector */}
      {revealed || trap !== "factorial" ? (
        <div>
          {/* Time Machine Transport Controls */}
          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 8,
              marginBottom: 8,
            }}
          >
            <strong className="mono" style={{ fontSize: 12 }}>
              TIME MACHINE · STEP {snap.step}/{trace.length} · DEPTH {snap.frames.length}
            </strong>
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              <button
                className="btn btn-secondary"
                style={{ padding: "5px 9px", fontSize: 12 }}
                disabled={safeStepIdx === 0}
                onClick={() => {
                  setAutoPlaying(false);
                  jumpStep(safeStepIdx - 1);
                }}
              >
                <ChevronLeft size={14} /> Prev
              </button>
              <button
                className="btn btn-brass"
                style={{ padding: "5px 10px", fontSize: 12 }}
                onClick={() => {
                  if (safeStepIdx >= trace.length - 1) setStepIdx(0);
                  setAutoPlaying((a) => !a);
                }}
              >
                {autoPlaying ? <Pause size={13} /> : <Play size={13} />} {autoPlaying ? "Pause" : "Auto-Step"}
              </button>
              <button
                className="btn btn-cobalt"
                style={{ padding: "5px 9px", fontSize: 12 }}
                disabled={safeStepIdx === trace.length - 1}
                onClick={() => {
                  setAutoPlaying(false);
                  jumpStep(safeStepIdx + 1);
                }}
              >
                Next <ChevronRight size={14} />
              </button>
            </div>
          </div>

          {/* Step Scrubber */}
          <input
            type="range"
            min={0}
            max={trace.length - 1}
            value={safeStepIdx}
            onChange={(e) => {
              setAutoPlaying(false);
              jumpStep(Number(e.target.value));
            }}
            style={{ marginBottom: 10 }}
          />

          {/* Fibonacci Call-Tree Visualizer with Redundant Vermilion vs Memoized Emerald! */}
          {trap === "fibonacci" && (
            <div style={{ marginBottom: 10 }}>
              <div
                style={{
                  display: "flex",
                  flexWrap: "wrap",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 8,
                  marginBottom: 6,
                }}
              >
                <div className="mono" style={{ fontSize: 11.5, color: "var(--ink-secondary)" }}>
                  CALLS SO FAR: <strong style={{ color: "var(--ink)" }}>{snap.totalCallsSoFar}</strong> · REDUNDANT:{" "}
                  <strong style={{ color: snap.redundantCallsSoFar > 0 ? "var(--vermilion)" : "var(--emerald)" }}>
                    {snap.redundantCallsSoFar}
                  </strong>
                </div>
                <button
                  className={`btn ${memoize ? "btn-primary" : "btn-secondary"}`}
                  style={{
                    padding: "5px 11px",
                    fontSize: 11.5,
                    background: memoize ? "var(--emerald)" : undefined,
                    borderColor: memoize ? "var(--emerald)" : undefined,
                  }}
                  onClick={() => {
                    soundEngine.playChime();
                    setMemoize((m) => !m);
                    setStepIdx(0);
                    setAutoPlaying(false);
                  }}
                >
                  <Sparkles size={13} /> {memoize ? "Memoization ON (O(n) Emerald)" : "Enable Memoization Cache"}
                </button>
              </div>

              <div className="tree-canvas-wrap">
                <svg
                  viewBox={`0 0 ${treeLayout.width} ${treeLayout.height}`}
                  style={{ width: "100%", height: "auto", minHeight: 130, display: "block" }}
                >
                  {/* Edges */}
                  {snap.treeNodes.map((node) => {
                    if (node.parentId === null) return null;
                    const p = treeLayout.positions.get(node.parentId);
                    const c = treeLayout.positions.get(node.id);
                    if (!p || !c) return null;
                    return (
                      <line
                        key={`e-${node.id}`}
                        x1={p.x}
                        y1={p.y + 13}
                        x2={c.x}
                        y2={c.y - 13}
                        stroke={node.isRedundant ? pal.vermilion : node.isCacheHit ? pal.emerald : pal.inkMuted}
                        strokeWidth={node.isRedundant || node.isCacheHit ? 1.8 : 1.2}
                        strokeDasharray={node.isCacheHit ? "3 3" : undefined}
                      />
                    );
                  })}
                  {/* Nodes */}
                  {snap.treeNodes.map((node) => {
                    const pos = treeLayout.positions.get(node.id);
                    if (!pos) return null;
                    const stroke = node.isCacheHit
                      ? pal.emerald
                      : node.isRedundant
                        ? pal.vermilion
                        : node.state === "active"
                          ? pal.cobalt
                          : pal.inkSoft;
                    const fill = node.isCacheHit
                      ? pal.emeraldSoft
                      : node.isRedundant
                        ? pal.vermilionSoft
                        : node.state === "active"
                          ? pal.cobaltSoft
                          : pal.bg;
                    return (
                      <g key={node.id} transform={`translate(${pos.x}, ${pos.y})`}>
                        <rect x={-23} y={-13} width={46} height={26} rx={6} fill={fill} stroke={stroke} strokeWidth={1.6} />
                        <text
                          textAnchor="middle"
                          y={3}
                          fontSize="10"
                          fontWeight="700"
                          fontFamily="IBM Plex Mono, monospace"
                          fill={stroke}
                        >
                          {node.label}
                          {node.retVal !== undefined ? `=${node.retVal}` : ""}
                        </text>
                      </g>
                    );
                  })}
                </svg>
              </div>

              {memoize && snap.memoSnapshot && (
                <div className="empirical-callout" style={{ marginTop: 6 }}>
                  <strong>memo cache:</strong>{" "}
                  {Object.keys(snap.memoSnapshot).length === 0
                    ? "{ empty }"
                    : `{ ${Object.entries(snap.memoSnapshot)
                        .map(([k, v]) => `${k}: ${v}`)
                        .join(", ")} }`}
                </div>
              )}
            </div>
          )}

          {/* Binary Search Live Sorted Array Half-Interval Strip */}
          {trap === "bsearch" && snap.bsearchBounds && (
            <div style={{ marginBottom: 10 }}>
              <div className="mono" style={{ fontSize: 11, color: "var(--ink-muted)", marginBottom: 5 }}>
                SEARCHING FOR TARGET = {snap.bsearchBounds.target} · ACTIVE INTERVAL [{snap.bsearchBounds.lo}..
                {snap.bsearchBounds.hi}] · MID = {snap.bsearchBounds.mid}
              </div>
              <div style={{ display: "grid", gridTemplateColumns: `repeat(${BSEARCH_ARR.length}, 1fr)`, gap: 4 }}>
                {BSEARCH_ARR.map((val, idx) => {
                  const inRange = idx >= snap.bsearchBounds!.lo && idx <= snap.bsearchBounds!.hi;
                  const isMid = idx === snap.bsearchBounds!.mid;
                  const isFound = isMid && val === snap.bsearchBounds!.target;
                  return (
                    <div
                      key={idx}
                      className="mono"
                      style={{
                        textAlign: "center",
                        padding: "6px 2px",
                        borderRadius: 6,
                        fontSize: 11.5,
                        fontWeight: isMid ? 700 : 500,
                        opacity: inRange ? 1 : 0.3,
                        background: isFound
                          ? "var(--emerald-soft)"
                          : isMid
                            ? "var(--cobalt-soft)"
                            : "var(--bg-subtle)",
                        border: `1.5px solid ${
                          isFound ? "var(--emerald)" : isMid ? "var(--cobalt)" : "var(--border)"
                        }`,
                        color: isFound ? "var(--emerald)" : isMid ? "var(--cobalt)" : "var(--ink)",
                      }}
                    >
                      <div>{val}</div>
                      <div style={{ fontSize: 9, color: "var(--ink-muted)" }}>[{idx}]</div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Call-Stack Memory Frame Inspector */}
          <div className="stack-tower">
            {snap.frames.map((fr, idx) => (
              <div
                key={`${fr.id}-${idx}`}
                className={`stack-frame ${
                  fr.status === "active"
                    ? "active-frame"
                    : fr.status === "returning" || fr.status === "cached"
                      ? "returning-frame"
                      : fr.status === "redundant"
                        ? "redundant-frame"
                        : ""
                }`}
              >
                <div>
                  <div className="mono" style={{ fontWeight: 700, fontSize: 12.5 }}>
                    Frame #{idx + 1}: {fr.call}{" "}
                    <span style={{ fontWeight: 500, color: "var(--ink-muted)", fontSize: 11 }}>@ {fr.addr}</span>
                  </div>
                  <div style={{ fontSize: 11.5, color: "var(--ink-secondary)" }}>{fr.pending}</div>
                </div>
                <div
                  className="mono"
                  style={{
                    padding: "3px 9px",
                    borderRadius: 6,
                    background:
                      fr.status === "redundant"
                        ? "var(--vermilion-soft)"
                        : fr.status === "cached"
                          ? "var(--emerald-soft)"
                          : "var(--cobalt-soft)",
                    border: `1px solid ${
                      fr.status === "redundant"
                        ? "var(--vermilion-border)"
                        : fr.status === "cached"
                          ? "var(--emerald-border)"
                          : "var(--cobalt-border)"
                    }`,
                    color:
                      fr.status === "redundant"
                        ? "var(--vermilion)"
                        : fr.status === "cached"
                          ? "var(--emerald)"
                          : "var(--cobalt)",
                    fontWeight: 700,
                    fontSize: 11.5,
                    whiteSpace: "nowrap",
                  }}
                >
                  {fr.locals}
                </div>
              </div>
            ))}
          </div>

          <div
            style={{
              marginTop: 8,
              padding: "9px 12px",
              borderRadius: 7,
              background: "var(--cobalt-soft)",
              border: "1px solid var(--cobalt-border)",
              fontSize: 12.5,
              display: "flex",
              justifyContent: "space-between",
              gap: 10,
            }}
          >
            <span>{snap.caption}</span>
            <strong className="mono" style={{ whiteSpace: "nowrap", color: "var(--cobalt)" }}>
              {snap.outputSoFar}
            </strong>
          </div>

          <div className="per-benchmark">
            <strong>CS Education Research (Sorva, 2013 — ACM TOCE 13(2)):</strong> Exposing the explicit{" "}
            <em>Notional Machine</em> — isolated activation records with distinct stack addresses and return-time
            unwinding — eliminates the novice "looping / shared-variable overwrite" mental model of recursion.
          </div>
        </div>
      ) : (
        <div
          style={{
            padding: "16px 14px",
            background: "var(--bg-subtle)",
            border: "1px dashed var(--border-strong)",
            borderRadius: 8,
            marginBottom: 10,
            fontSize: 13,
            color: "var(--ink-secondary)",
          }}
        >
          Commit your mental model of <code className="mono">fact(4)</code> below to unlock the acoustic Call-Stack
          Time Machine — or switch tabs above to inspect the live Exponential Fibonacci Call-Tree and Binary Search
          notional machine.
        </div>
      )}

      {/* Diagnostic Prediction Prompt */}
      <div style={{ marginTop: 12 }}>
        <strong style={{ fontSize: 13.5 }}>
          Predict what <code className="mono">fact(4)</code> returns AND what happens to Frame #1&apos;s local{" "}
          <code className="mono">n</code> once <code className="mono">fact(1)</code> finishes:
        </strong>
        <div className="choice-list">
          <button
            className={`choice-btn ${choice === "overwrite_1" ? "selected" : ""}`}
            onClick={() => {
              soundEngine.playDetent();
              setChoice("overwrite_1");
            }}
          >
            <strong>A. Returns 1 (Shared Variable Overwrite)</strong> — Deeper calls mutate the single variable{" "}
            <code className="mono">n</code> down to 1, so unwinding multiplies <code className="mono">1 × 1 × 1 × 1</code>.
          </button>
          <button
            className={`choice-btn ${choice === "shortcircuit_1" ? "selected" : ""}`}
            onClick={() => {
              soundEngine.playDetent();
              setChoice("shortcircuit_1");
            }}
          >
            <strong>B. Returns 1 (Base-Case Exit)</strong> — Once <code className="mono">n &lt;= 1</code> triggers{" "}
            <code className="mono">return 1</code>, the whole function immediately terminates with 1.
          </button>
          <button
            className={`choice-btn ${choice === "correct_24" ? "selected" : ""}`}
            onClick={() => {
              soundEngine.playDetent();
              setChoice("correct_24");
            }}
          >
            <strong>C. Returns 24 (Isolated Stack Frames)</strong> — Four separate stack frames preserve{" "}
            <code className="mono">n = 4, 3, 2, 1</code> at distinct addresses and unwind{" "}
            <code className="mono">1 → 2 → 6 → 24</code>.
          </button>
        </div>

        <div className="slider-block">
          <div className="slider-row">
            <span>Confidence Calibration (Brier Telemetry)</span>
            <span className="mono" style={{ color: "var(--cobalt)" }}>
              {confidence}%
            </span>
          </div>
          <input
            type="range"
            min={10}
            max={100}
            step={5}
            value={confidence}
            onChange={(e) => {
              soundEngine.playDetent();
              setConfidence(Number(e.target.value));
            }}
          />
        </div>

        <button className="btn btn-primary" disabled={!choice} onClick={handleCommit}>
          <Play size={15} /> {revealed ? "Re-verify Mental Model" : "Launch Call-Stack Time Machine"}
        </button>
      </div>

      {/* Build Your Own Counterexample — Input Sandbox */}
      <div className="sandbox-box">
        <div className="sandbox-title">
          <span>
            <Sliders size={12} style={{ verticalAlign: "-1px", marginRight: 5 }} />
            Counterexample Sandbox — Vary Input Depth &amp; Memoization
          </span>
          <span className="mono">Acoustic Pitch = Stack Depth</span>
        </div>

        {trap === "factorial" && (
          <div>
            <div className="slider-row">
              <span>Input n for fact(n)</span>
              <span className="mono">n = {factN}</span>
            </div>
            <input
              type="range"
              min={2}
              max={6}
              step={1}
              value={factN}
              onChange={(e) => {
                soundEngine.playDetent();
                setFactN(Number(e.target.value));
                setStepIdx(0);
              }}
            />
          </div>
        )}

        {trap === "fibonacci" && (
          <div>
            <div className="slider-row">
              <span>Input n for fib(n)</span>
              <span className="mono">
                n = {fibN} ({trace[trace.length - 1]?.totalCallsSoFar} calls total)
              </span>
            </div>
            <input
              type="range"
              min={3}
              max={6}
              step={1}
              value={fibN}
              onChange={(e) => {
                soundEngine.playDetent();
                setFibN(Number(e.target.value));
                setStepIdx(0);
              }}
            />
          </div>
        )}

        {trap === "bsearch" && (
          <div>
            <div className="slider-row">
              <span>Target Element to Search</span>
              <span className="mono">target = {targetVal}</span>
            </div>
            <div className="preset-strip" style={{ marginBottom: 0 }}>
              {[3, 14, 42, 68, 91, 50].map((v) => (
                <button
                  key={v}
                  className={`preset-btn ${targetVal === v ? "active" : ""}`}
                  onClick={() => {
                    soundEngine.playDetent();
                    setTargetVal(v);
                    setStepIdx(0);
                  }}
                >
                  {v === 50 ? "50 (Miss)" : v}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
