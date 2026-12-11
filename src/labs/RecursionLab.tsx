import React, { useEffect, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, Minus, Pause, Play, Plus, Sparkles } from "lucide-react";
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
  confidence: number;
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

    snap(1, `Push Frame #${stack.length} (${addr}): allocates private local n = ${n}.`, false, "—");

    if (n <= 1) {
      frame.pending = "return 1 (base case)";
      frame.status = "returning";
      node.state = "done";
      node.retVal = 1;
      snap(2, `Base case reached at ${addr}. Returns 1 strictly to caller below.`, true, "1 → caller");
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
      `Unwind Frame #${stack.length} (${addr}): preserved local n = ${n} → ${n} × ${sub} = ${res}.`,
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
      pending: isCacheHit ? `MEMO HIT → ${memo[n]}` : isRedundant ? `REDUNDANT recompute` : `computing fib(${n})`,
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
      snap(2, `Cache HIT for fib(${n}) = ${memo[n]} — skips redundant subtree in O(1).`, true, `memo[${n}] = ${memo[n]}`);
      stack.pop();
      return memo[n];
    }

    snap(
      1,
      isRedundant
        ? `REDUNDANT subcall fib(${n}) at ${addr} — recomputing an identical subtree.`
        : `Push fib(${n}) at ${addr} (depth ${stack.length}).`,
      false,
      "—"
    );

    if (n <= 1) {
      seenCounts[n] = (seenCounts[n] || 0) + 1;
      if (useMemo) memo[n] = n;
      frame.status = "returning";
      frame.pending = `return ${n}`;
      node.state = isRedundant ? "redundant" : "done";
      node.retVal = n;
      snap(3, `Base case fib(${n}) returns ${n}.`, true, `${n} → caller`);
      stack.pop();
      return n;
    }

    const left = run(n - 1, id);
    frame.pending = `f(${n - 1})=${left}, calling f(${n - 2})`;
    const right = run(n - 2, id);
    const res = left + right;
    seenCounts[n] = (seenCounts[n] || 0) + 1;
    if (useMemo) memo[n] = res;

    frame.status = "returning";
    frame.pending = `${left} + ${right} = ${res}`;
    node.state = isRedundant ? "redundant" : "done";
    node.retVal = res;
    snap(
      4,
      `Unwind fib(${n}): ${left} + ${right} = ${res}${useMemo ? ` (cached)` : ""}.`,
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
      locals: `lo=${lo} hi=${hi} mid=${mid}`,
      pending: lo > hi ? "empty interval" : `arr[${mid}] = ${BSEARCH_ARR[mid]} vs ${target}`,
      status: "active",
    };
    stack.push(frame);
    const node: TreeNode = { id, parentId, label: `[${lo}..${hi}]`, argKey: mid, depth: stack.length - 1, state: "active" };
    tree.push(node);

    snap(2, `Inspect midpoint arr[${mid}] = ${BSEARCH_ARR[mid]} inside [${lo}..${hi}].`, false, { lo, hi, mid }, "—");

    if (lo > hi) {
      frame.status = "returning";
      frame.pending = "return -1 (absent)";
      node.state = "done";
      node.retVal = -1;
      snap(1, `Empty interval (lo > hi): target ${target} not found.`, true, { lo, hi, mid }, "-1");
      stack.pop();
      return -1;
    }

    if (BSEARCH_ARR[mid] === target) {
      frame.status = "returning";
      frame.pending = `FOUND at [${mid}] → return ${mid}`;
      node.state = "done";
      node.retVal = mid;
      snap(3, `Match! arr[${mid}] === ${target}. Unwinds index ${mid} in O(log n).`, true, { lo, hi, mid }, `idx = ${mid}`);
      stack.pop();
      return mid;
    }

    const res = BSEARCH_ARR[mid] < target ? run(mid + 1, hi, id) : run(lo, mid - 1, id);

    frame.status = "returning";
    frame.pending = `forwards index ${res}`;
    node.state = "done";
    node.retVal = res;
    snap(4, `Unwind Frame #${stack.length}: forwards index ${res} to caller.`, true, { lo, hi, mid }, `idx = ${res}`);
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
    "  return n * sub; // Private frame n",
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
    "function bsearch(arr, t, lo, hi) {",
    "  const mid = (lo + hi) >> 1;",
    "  if (arr[mid] === t) return mid;",
    "  return arr[mid] < t ? bsearch(..., mid+1, hi)",
    "                      : bsearch(..., lo, mid-1);",
  ],
};

type RecChoice = "correct_24" | "overwrite_1" | "shortcircuit_1";

export const RecursionLab: React.FC<Props> = ({ onPredictCommit, hasCommitted, confidence, theme }) => {
  const [trap, setTrap] = useState<TrapMode>("factorial");
  const [factN, setFactN] = useState<number>(4);
  const [fibN, setFibN] = useState<number>(5);
  const [memoize, setMemoize] = useState<boolean>(false);
  const [targetVal, setTargetVal] = useState<number>(68);

  const [choice, setChoice] = useState<RecChoice | null>(null);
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
  const interactiveUnlocked = revealed || trap !== "factorial";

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
    // Start Fibonacci at full tree or near-peak step so visual contrast is immediate!
    if (nextTrap === "fibonacci") {
      setStepIdx(999);
    } else {
      setStepIdx(0);
    }
  };

  const handleCommit = () => {
    if (!choice) return;
    setRevealed(true);
    setTrap("factorial");
    setFactN(4);
    setStepIdx(3); // Peak depth of fact(4)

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
          ? "Shared-Variable Overwrite"
          : "Base-Case Immediate Exit",
      summary: correct
        ? "Predicted fact(4) = 24 across 4 isolated frames"
        : choice === "overwrite_1"
          ? "Predicted shared n overwritten to 1 (1×1×1×1)"
          : "Predicted base case exits immediately with 1",
      predictedValue: choice === "correct_24" ? "24" : "1",
      groundTruthValue: "24 (4 isolated frames)",
    });
  };

  const treeLayout = useMemo(() => {
    const nodes = snap.treeNodes;
    if (nodes.length === 0) return { positions: new Map<number, { x: number; y: number }>(), width: 640, height: 175 };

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
        const x = leafCursor * 58 + 36;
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
    const contentW = leafCursor * 58 + 20;
    const rawW = Math.max(640, contentW + 32);
    const offsetX = Math.max(0, (rawW - contentW) / 2);
    for (const n of nodes) {
      positions.set(n.id, {
        x: (xMap.get(n.id) ?? 40) + offsetX,
        y: 26 + n.depth * 42,
      });
    }
    return { positions, width: rawW, height: Math.max(175, (maxDepth + 1) * 42 + 24) };
  }, [snap.treeNodes]);

  const pal = CANVAS_PALETTES[theme];

  return (
    <>
      {/* Clean 1-Row Mode & Parameter Switcher */}
      <div className="bench-bar">
        <div className="preset-strip">
          <button className={`preset-btn ${trap === "factorial" ? "active" : ""}`} onClick={() => switchTrap("factorial")}>
            Factorial
          </button>
          <button className={`preset-btn ${trap === "fibonacci" ? "active" : ""}`} onClick={() => switchTrap("fibonacci")}>
            Fibonacci + Memoize
          </button>
          <button className={`preset-btn ${trap === "bsearch" ? "active" : ""}`} onClick={() => switchTrap("bsearch")}>
            Binary Search
          </button>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          {trap === "factorial" && (
            <div className="preset-strip">
              <span className="mono" style={{ fontSize: 11, color: "var(--ink-muted)" }}>n = {factN}</span>
              <button
                className="btn btn-sm btn-ghost"
                style={{ padding: "3px 6px" }}
                disabled={factN <= 2}
                onClick={() => {
                  soundEngine.playDetent();
                  setFactN((n) => Math.max(2, n - 1));
                  setStepIdx(0);
                }}
                aria-label="Decrease n"
              >
                <Minus size={12} />
              </button>
              <button
                className="btn btn-sm btn-ghost"
                style={{ padding: "3px 6px" }}
                disabled={factN >= 6}
                onClick={() => {
                  soundEngine.playDetent();
                  setFactN((n) => Math.min(6, n + 1));
                  setStepIdx(0);
                }}
                aria-label="Increase n"
              >
                <Plus size={12} />
              </button>
            </div>
          )}

          {trap === "fibonacci" && (
            <>
              <div className="preset-strip">
                <span className="mono" style={{ fontSize: 11, color: "var(--ink-muted)" }}>n = {fibN}</span>
                <button
                  className="btn btn-sm btn-ghost"
                  style={{ padding: "3px 6px" }}
                  disabled={fibN <= 3}
                  onClick={() => {
                    soundEngine.playDetent();
                    setFibN((n) => Math.max(3, n - 1));
                    setStepIdx(999);
                  }}
                  aria-label="Decrease Fibonacci n"
                >
                  <Minus size={12} />
                </button>
                <button
                  className="btn btn-sm btn-ghost"
                  style={{ padding: "3px 6px" }}
                  disabled={fibN >= 6}
                  onClick={() => {
                    soundEngine.playDetent();
                    setFibN((n) => Math.min(6, n + 1));
                    setStepIdx(999);
                  }}
                  aria-label="Increase Fibonacci n"
                >
                  <Plus size={12} />
                </button>
              </div>

              <button
                className={`btn btn-sm ${memoize ? "btn-emerald" : "btn-secondary"}`}
                onClick={() => {
                  soundEngine.playChime();
                  setMemoize((m) => !m);
                  setStepIdx(999);
                  setAutoPlaying(false);
                }}
              >
                <Sparkles size={12} /> {memoize ? "Memoize ON · O(n)" : "Enable Memoize"}
              </button>
            </>
          )}

          {trap === "bsearch" && (
            <div className="preset-strip">
              <span className="mono" style={{ fontSize: 10.5, color: "var(--ink-muted)" }}>Target:</span>
              {[14, 42, 68, 50].map((v) => (
                <button
                  key={v}
                  className={`preset-btn ${targetVal === v ? "active" : ""}`}
                  style={{ padding: "3px 8px", fontSize: 11 }}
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
          )}
        </div>
      </div>

      {/* Spacious Visual Instrument Stage */}
      <div className="stack-visual-stage">
        {/* Fibonacci Live Call-Tree (Crimson Redundant vs Emerald Memo Hit) */}
        {trap === "fibonacci" && (
          <div>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 6 }}>
              <div className="mono" style={{ fontSize: 11, color: "var(--ink-secondary)", display: "flex", gap: 12 }}>
                <span>
                  Calls: <strong style={{ color: "var(--ink)" }}>{snap.totalCallsSoFar}</strong>
                </span>
                <span>
                  Redundant:{" "}
                  <strong style={{ color: snap.redundantCallsSoFar > 0 ? "var(--vermilion)" : "var(--emerald)" }}>
                    {snap.redundantCallsSoFar}
                  </strong>
                </span>
              </div>
              <div className="mono" style={{ fontSize: 10.5, display: "flex", gap: 10, color: "var(--ink-muted)" }}>
                <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                  <span className="swatch" style={{ background: "var(--vermilion)" }} /> Redundant
                </span>
                <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                  <span className="swatch" style={{ background: "var(--emerald)" }} /> Memo Hit
                </span>
              </div>
            </div>

            <div className="tree-canvas-wrap">
              <svg
                viewBox={`0 0 ${treeLayout.width} ${treeLayout.height}`}
                style={{ width: "100%", height: "auto", minHeight: 196, display: "block" }}
              >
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
                      strokeWidth={node.isRedundant || node.isCacheHit ? 2 : 1.2}
                      strokeDasharray={node.isCacheHit ? "4 3" : undefined}
                    />
                  );
                })}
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
                      <rect x={-25} y={-13} width={50} height={26} rx={6} fill={fill} stroke={stroke} strokeWidth={1.7} />
                      <text
                        textAnchor="middle"
                        y={3.5}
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
          </div>
        )}

        {/* Binary Search Live Half-Interval Array Strip */}
        {trap === "bsearch" && snap.bsearchBounds && (
          <div>
            <div className="mono" style={{ fontSize: 11, color: "var(--ink-muted)", marginBottom: 6 }}>
              INTERVAL [{snap.bsearchBounds.lo}..{snap.bsearchBounds.hi}] · MID = {snap.bsearchBounds.mid} · TARGET ={" "}
              <strong style={{ color: "var(--ink)" }}>{snap.bsearchBounds.target}</strong>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: `repeat(${BSEARCH_ARR.length}, 1fr)`, gap: 5 }}>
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
                      padding: "8px 2px",
                      borderRadius: 7,
                      fontSize: 12,
                      fontWeight: isMid ? 700 : 500,
                      opacity: inRange ? 1 : 0.28,
                      background: isFound
                        ? "var(--emerald-soft)"
                        : isMid
                          ? "var(--cobalt-soft)"
                          : "var(--bg-card)",
                      border: `1.5px solid ${isFound ? "var(--emerald)" : isMid ? "var(--cobalt)" : "var(--border)"}`,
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

        {/* Synchronized Code Plate + Stack-Frame Memory Tower */}
        <div className="stack-split">
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <div className="code-plate" style={{ flex: 1 }}>
              {CODE_BY_TRAP[trap].map((line, i) => {
                const lineNo = i + 1;
                const highlighted = interactiveUnlocked && snap.line === lineNo;
                return (
                  <div
                    key={lineNo}
                    style={{
                      padding: "2px 8px",
                      borderRadius: 4,
                      background: highlighted ? "rgba(90, 155, 255, 0.24)" : "transparent",
                      borderLeft: highlighted ? "2.5px solid #5A9BFF" : "2.5px solid transparent",
                    }}
                  >
                    <span style={{ color: "#687489", marginRight: 10 }}>{lineNo}</span>
                    {line}
                  </div>
                );
              })}
            </div>

            {trap === "fibonacci" && memoize && snap.memoSnapshot && (
              <div className="trace-caption-bar mono" style={{ fontSize: 11 }}>
                <span style={{ color: "var(--emerald)", fontWeight: 700 }}>memo</span>
                <span>
                  {Object.keys(snap.memoSnapshot).length === 0
                    ? "{ }"
                    : `{ ${Object.entries(snap.memoSnapshot)
                        .map(([k, v]) => `${k}:${v}`)
                        .join(", ")} }`}
                </span>
              </div>
            )}
          </div>

          {/* Isolated Call-Stack Memory Tower */}
          <div className="stack-tower" style={{ minHeight: trap === "fibonacci" ? 136 : 265 }}>
            {interactiveUnlocked ? (
              snap.frames.map((fr, idx) => (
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
                    <div className="mono" style={{ fontWeight: 700, fontSize: 12 }}>
                      #{idx + 1} {fr.call}{" "}
                      <span style={{ fontWeight: 500, color: "var(--ink-muted)", fontSize: 10.5 }}>{fr.addr}</span>
                    </div>
                    <div style={{ fontSize: 11, color: "var(--ink-secondary)" }}>{fr.pending}</div>
                  </div>
                  <div
                    className="mono"
                    style={{
                      padding: "2px 8px",
                      borderRadius: 5,
                      background:
                        fr.status === "redundant"
                          ? "var(--vermilion-soft)"
                          : fr.status === "cached" || fr.status === "returning"
                            ? "var(--emerald-soft)"
                            : "var(--cobalt-soft)",
                      border: `1px solid ${
                        fr.status === "redundant"
                          ? "var(--vermilion-border)"
                          : fr.status === "cached" || fr.status === "returning"
                            ? "var(--emerald-border)"
                            : "var(--cobalt-border)"
                      }`,
                      color:
                        fr.status === "redundant"
                          ? "var(--vermilion)"
                          : fr.status === "cached" || fr.status === "returning"
                            ? "var(--emerald)"
                            : "var(--cobalt)",
                      fontWeight: 700,
                      fontSize: 11,
                      whiteSpace: "nowrap",
                    }}
                  >
                    {fr.locals}
                  </div>
                </div>
              ))
            ) : (
              <div
                style={{
                  margin: "auto",
                  textAlign: "center",
                  padding: "16px 18px",
                  maxWidth: 320,
                }}
              >
                <div className="serif" style={{ fontSize: 17, fontWeight: 600, color: "var(--ink)", marginBottom: 6 }}>
                  Call-Stack Memory Bench
                </div>
                <div style={{ fontSize: 12, color: "var(--ink-muted)", lineHeight: 1.5 }}>
                  Commit your mental model for <code className="mono">fact(4)</code> below to watch isolated frames
                  push and unwind — or open <strong>Fibonacci + Memoize</strong> above immediately.
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Live Single-Line Execution Readout */}
        {interactiveUnlocked && (
          <div className="trace-caption-bar">
            <span>{snap.caption}</span>
            <strong className="mono" style={{ whiteSpace: "nowrap", color: "var(--cobalt)", fontSize: 11.5 }}>
              {snap.outputSoFar}
            </strong>
          </div>
        )}
      </div>

      {/* Tactile Play / Step Transport Dock */}
      {interactiveUnlocked && (
        <div className="bench-dock">
          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <button
              className="btn btn-sm btn-secondary"
              disabled={safeStepIdx === 0}
              onClick={() => {
                setAutoPlaying(false);
                jumpStep(safeStepIdx - 1);
              }}
            >
              <ChevronLeft size={13} /> Step
            </button>
            <button
              className="btn btn-sm btn-primary"
              onClick={() => {
                if (safeStepIdx >= trace.length - 1) setStepIdx(0);
                setAutoPlaying((a) => !a);
              }}
            >
              {autoPlaying ? <Pause size={13} /> : <Play size={13} />} {autoPlaying ? "Pause" : "Play"}
            </button>
            <button
              className="btn btn-sm btn-secondary"
              disabled={safeStepIdx === trace.length - 1}
              onClick={() => {
                setAutoPlaying(false);
                jumpStep(safeStepIdx + 1);
              }}
            >
              Step <ChevronRight size={13} />
            </button>
          </div>

          <input
            type="range"
            min={0}
            max={Math.max(0, trace.length - 1)}
            value={safeStepIdx}
            aria-label="Execution step scrubber"
            style={{ flex: 1, minWidth: 140 }}
            onChange={(e) => {
              setAutoPlaying(false);
              jumpStep(Number(e.target.value));
            }}
          />

          <span className="mono" style={{ fontSize: 11, color: "var(--ink-muted)", whiteSpace: "nowrap" }}>
            Step {snap.step}/{trace.length} · Depth {snap.frames.length}
          </span>
        </div>
      )}

      {/* Compact 3-Option Prediction Strip */}
      <div className="bench-subdock">
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, marginBottom: 8 }}>
          <span style={{ fontSize: 12, fontWeight: 600, color: "var(--ink)" }}>
            Predict <code className="mono">fact(4)</code> return value &amp; Frame #1&apos;s <code className="mono">n</code>:
          </span>
          <button className="btn btn-sm btn-primary" disabled={!choice} onClick={handleCommit}>
            <Play size={12} /> {revealed ? "Re-verify Stack" : "Verify & Run Stack"}
          </button>
        </div>

        <div className="predict-row">
          <button
            className={`predict-card ${choice === "overwrite_1" ? "selected" : ""}`}
            onClick={() => {
              soundEngine.playDetent();
              setChoice("overwrite_1");
            }}
          >
            <strong>A. Returns 1 (Shared n)</strong>
            Deeper calls overwrite <code className="mono">n</code> down to 1.
          </button>
          <button
            className={`predict-card ${choice === "shortcircuit_1" ? "selected" : ""}`}
            onClick={() => {
              soundEngine.playDetent();
              setChoice("shortcircuit_1");
            }}
          >
            <strong>B. Returns 1 (Base Exit)</strong>
            Hitting <code className="mono">return 1</code> exits everything.
          </button>
          <button
            className={`predict-card ${choice === "correct_24" ? "selected" : ""}`}
            onClick={() => {
              soundEngine.playDetent();
              setChoice("correct_24");
            }}
          >
            <strong>C. Returns 24 (Isolated)</strong>
            4 private frames unwind <code className="mono">1→2→6→24</code>.
          </button>
        </div>
      </div>
    </>
  );
};
