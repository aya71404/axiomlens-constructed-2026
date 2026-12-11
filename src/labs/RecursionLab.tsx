import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Check, ChevronLeft, ChevronRight, Link2, Minus, Pause, Play, Plus, RotateCcw, Sparkles } from "lucide-react";
import { EmpiricalMetrics } from "../data/curriculum";
import { RecursionShareConfig, SharePayload } from "../utils/shareCodec";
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
  initialConfig?: Partial<RecursionShareConfig>;
  onConfigChange?: (cfg: RecursionShareConfig) => void;
  onShareProblem?: (payload: SharePayload) => void;
  shareCopied?: boolean;
  hotkeySignal?: { kind: "run" | "reset"; seq: number } | null;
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
  addr: string;
  argKey: number;
  depth: number;
  state: "active" | "done" | "redundant" | "cached";
  retVal?: number;
  isRedundant?: boolean;
  isCacheHit?: boolean;
  pushStepIdx: number;
  returnStepIdx?: number;
}

interface TraceStep {
  step: number;
  line: number;
  caption: string;
  depth: number;
  isReturning: boolean;
  activeNodeId: number;
  frames: FrameRecord[];
  treeNodes: TreeNode[];
  memoSnapshot?: Record<number, number>;
  bsearchBounds?: { arr: number[]; target: number; lo: number; hi: number; mid: number };
  outputSoFar: string;
  totalCallsSoFar: number;
  redundantCallsSoFar: number;
}

const BSEARCH_ARR = [3, 8, 14, 21, 29, 34, 42, 57, 68, 79, 91];
const BSEARCH_TARGETS = [8, 14, 42, 68, 91, 50];

/** Realistic downward-growing stack-frame memory addresses anchored at 0x7FF0. */
function stackAddr(depth: number): string {
  return `0x${(0x7ff0 - depth * 0x40).toString(16).toUpperCase()}`;
}

function buildFactorialTrace(nInput: number): TraceStep[] {
  const steps: TraceStep[] = [];
  const stack: FrameRecord[] = [];
  const tree: TreeNode[] = [];
  let nextId = 1;
  let stepNo = 1;

  const snap = (line: number, caption: string, isReturning: boolean, activeNodeId: number, outputSoFar: string) => {
    steps.push({
      step: stepNo++,
      line,
      caption,
      depth: Math.max(0, stack.length - 1),
      isReturning,
      activeNodeId,
      frames: stack.map((f) => ({ ...f })),
      treeNodes: tree.map((t) => ({ ...t })),
      outputSoFar,
      totalCallsSoFar: tree.length,
      redundantCallsSoFar: 0,
    });
  };

  function run(n: number, parentId: number | null): number {
    const id = nextId++;
    const depth = stack.length;
    const addr = stackAddr(depth);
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
    const pushStepIdx = steps.length;
    const node: TreeNode = {
      id,
      parentId,
      label: `fact(${n})`,
      addr,
      argKey: n,
      depth,
      state: "active",
      pushStepIdx,
    };
    tree.push(node);

    snap(1, `Push Frame #${stack.length} (${addr}): allocates private local n = ${n}.`, false, id, "—");

    if (n <= 1) {
      frame.pending = "return 1 (base case)";
      frame.status = "returning";
      node.state = "done";
      node.retVal = 1;
      node.returnStepIdx = steps.length;
      snap(2, `Base case reached at ${addr}. Returns 1 strictly to caller below.`, true, id, "1 → caller");
      stack.pop();
      return 1;
    }

    const sub = run(n - 1, id);
    const res = n * sub;
    frame.status = "returning";
    frame.pending = `${n} × ${sub} = ${res} → return ${res}`;
    node.state = "done";
    node.retVal = res;
    node.returnStepIdx = steps.length;
    snap(
      4,
      `Unwind Frame #${stack.length} (${addr}): preserved local n = ${n} → ${n} × ${sub} = ${res}.`,
      true,
      id,
      stack.length === 1 ? `Final = ${res}` : `${res} → caller`
    );
    stack.pop();
    return res;
  }

  run(nInput, null);
  // Backfill returnStepIdx onto all snapshots so clicking any rendered node knows its push & return steps
  const returnMap = new Map(tree.map((t) => [t.id, t.returnStepIdx]));
  for (const s of steps) {
    for (const tn of s.treeNodes) {
      tn.returnStepIdx = returnMap.get(tn.id);
    }
  }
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

  const snap = (line: number, caption: string, isReturning: boolean, activeNodeId: number, outputSoFar: string) => {
    steps.push({
      step: stepNo++,
      line,
      caption,
      depth: Math.max(0, stack.length - 1),
      isReturning,
      activeNodeId,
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
    const depth = stack.length;
    const addr = stackAddr(depth);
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

    const pushStepIdx = steps.length;
    const node: TreeNode = {
      id,
      parentId,
      label: `f(${n})`,
      addr,
      argKey: n,
      depth,
      state: isCacheHit ? "cached" : isRedundant ? "redundant" : "active",
      isRedundant,
      isCacheHit,
      pushStepIdx,
    };
    tree.push(node);

    if (isCacheHit) {
      node.retVal = memo[n];
      node.returnStepIdx = steps.length;
      snap(
        2,
        `Cache HIT for fib(${n}) = ${memo[n]} at ${addr} — skips redundant subtree in O(1).`,
        true,
        id,
        `memo[${n}] = ${memo[n]}`
      );
      stack.pop();
      return memo[n];
    }

    snap(
      1,
      isRedundant
        ? `REDUNDANT subcall fib(${n}) at ${addr} — recomputing an identical subtree.`
        : `Push fib(${n}) at ${addr} (depth ${stack.length}).`,
      false,
      id,
      "—"
    );

    if (n <= 1) {
      seenCounts[n] = (seenCounts[n] || 0) + 1;
      if (useMemo) memo[n] = n;
      frame.status = "returning";
      frame.pending = `return ${n}`;
      node.state = isRedundant ? "redundant" : "done";
      node.retVal = n;
      node.returnStepIdx = steps.length;
      snap(3, `Base case fib(${n}) at ${addr} returns ${n}.`, true, id, `${n} → caller`);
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
    node.returnStepIdx = steps.length;
    snap(
      4,
      `Unwind fib(${n}) at ${addr}: ${left} + ${right} = ${res}${useMemo ? ` (cached)` : ""}.`,
      true,
      id,
      stack.length === 1 ? `Final = ${res}` : `${res} → caller`
    );
    stack.pop();
    return res;
  }

  run(nInput, null);
  const returnMap = new Map(tree.map((t) => [t.id, t.returnStepIdx]));
  for (const s of steps) {
    for (const tn of s.treeNodes) {
      tn.returnStepIdx = returnMap.get(tn.id);
    }
  }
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
    activeNodeId: number,
    bounds: { lo: number; hi: number; mid: number },
    outputSoFar: string
  ) => {
    steps.push({
      step: stepNo++,
      line,
      caption,
      depth: Math.max(0, stack.length - 1),
      isReturning,
      activeNodeId,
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
    const depth = stack.length;
    const addr = stackAddr(depth);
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
    const pushStepIdx = steps.length;
    const node: TreeNode = {
      id,
      parentId,
      label: `[${lo}..${hi}]`,
      addr,
      argKey: mid,
      depth,
      state: "active",
      pushStepIdx,
    };
    tree.push(node);

    snap(
      2,
      `Frame ${addr}: inspect midpoint arr[${mid}] = ${BSEARCH_ARR[mid]} inside [${lo}..${hi}].`,
      false,
      id,
      { lo, hi, mid },
      "—"
    );

    if (lo > hi) {
      frame.status = "returning";
      frame.pending = "return -1 (absent)";
      node.state = "done";
      node.retVal = -1;
      node.returnStepIdx = steps.length;
      snap(1, `Empty interval (lo > hi) at ${addr}: target ${target} not found.`, true, id, { lo, hi, mid }, "-1");
      stack.pop();
      return -1;
    }

    if (BSEARCH_ARR[mid] === target) {
      frame.status = "returning";
      frame.pending = `FOUND at [${mid}] → return ${mid}`;
      node.state = "done";
      node.retVal = mid;
      node.returnStepIdx = steps.length;
      snap(
        3,
        `Match at ${addr}! arr[${mid}] === ${target}. Unwinds index ${mid} in O(log n).`,
        true,
        id,
        { lo, hi, mid },
        `idx = ${mid}`
      );
      stack.pop();
      return mid;
    }

    const res = BSEARCH_ARR[mid] < target ? run(mid + 1, hi, id) : run(lo, mid - 1, id);

    frame.status = "returning";
    frame.pending = `forwards index ${res}`;
    node.state = "done";
    node.retVal = res;
    node.returnStepIdx = steps.length;
    snap(
      4,
      `Unwind Frame #${stack.length} (${addr}): forwards index ${res} to caller.`,
      true,
      id,
      { lo, hi, mid },
      `idx = ${res}`
    );
    stack.pop();
    return res;
  }

  run(0, BSEARCH_ARR.length - 1, null);
  const returnMap = new Map(tree.map((t) => [t.id, t.returnStepIdx]));
  for (const s of steps) {
    for (const tn of s.treeNodes) {
      tn.returnStepIdx = returnMap.get(tn.id);
    }
  }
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

export const RecursionLab: React.FC<Props> = ({
  onPredictCommit,
  hasCommitted,
  confidence,
  theme,
  initialConfig,
  onConfigChange,
  onShareProblem,
  shareCopied,
  hotkeySignal,
}) => {
  const [trap, setTrap] = useState<TrapMode>(() => initialConfig?.trap ?? "factorial");
  const [factN, setFactN] = useState<number>(() => Math.max(3, Math.min(6, initialConfig?.factN ?? 4)));
  const [fibN, setFibN] = useState<number>(() => Math.max(3, Math.min(7, initialConfig?.fibN ?? 5)));
  const [memoize, setMemoize] = useState<boolean>(() => initialConfig?.memoize ?? false);
  const [targetVal, setTargetVal] = useState<number>(() => initialConfig?.targetVal ?? 68);

  const [choice, setChoice] = useState<RecChoice | null>(null);
  const [stepIdx, setStepIdx] = useState<number>(() => (initialConfig?.trap === "fibonacci" ? 999 : 0));
  const [selectedNodeId, setSelectedNodeId] = useState<number | null>(null);
  const [autoPlaying, setAutoPlaying] = useState<boolean>(false);
  const [revealed, setRevealed] = useState<boolean>(hasCommitted);

  useEffect(() => {
    if (!initialConfig) return;
    if (initialConfig.trap !== undefined) setTrap(initialConfig.trap);
    if (initialConfig.factN !== undefined) setFactN(Math.max(3, Math.min(6, initialConfig.factN)));
    if (initialConfig.fibN !== undefined) setFibN(Math.max(3, Math.min(7, initialConfig.fibN)));
    if (initialConfig.memoize !== undefined) setMemoize(initialConfig.memoize);
    if (initialConfig.targetVal !== undefined) setTargetVal(initialConfig.targetVal);
  }, [initialConfig?.trap, initialConfig?.factN, initialConfig?.fibN, initialConfig?.memoize, initialConfig?.targetVal]);

  useEffect(() => {
    onConfigChange?.({ trap, factN, fibN, memoize, targetVal });
  }, [trap, factN, fibN, memoize, targetVal, onConfigChange]);

  const trace = useMemo(() => {
    if (trap === "factorial") return buildFactorialTrace(factN);
    if (trap === "fibonacci") return buildFibTrace(fibN, memoize);
    return buildBinarySearchTrace(targetVal);
  }, [trap, factN, fibN, memoize, targetVal]);

  // Exact O(2^n) vs O(n) memoized call-count comparison for current fibN
  const fibSavings = useMemo(() => {
    const naiveTrace = buildFibTrace(fibN, false);
    const memoTrace = buildFibTrace(fibN, true);
    const naiveCalls = naiveTrace[naiveTrace.length - 1]?.totalCallsSoFar ?? 0;
    const memoCalls = memoTrace[memoTrace.length - 1]?.totalCallsSoFar ?? 0;
    const saved = Math.max(0, naiveCalls - memoCalls);
    const savedPct = naiveCalls > 0 ? Math.round((saved / naiveCalls) * 100) : 0;
    return { naiveCalls, memoCalls, saved, savedPct };
  }, [fibN]);

  const safeStepIdx = Math.min(stepIdx, trace.length - 1);
  const snap = trace[safeStepIdx];
  const interactiveUnlocked = revealed || trap !== "factorial";

  // Full call-tree nodes for clickable inspection (for Fibonacci we show the full tree up to current step, or all nodes once inspected!)
  const fullTraceNodes = trace[trace.length - 1]?.treeNodes ?? snap.treeNodes;
  const visibleNodes = trap === "fibonacci" ? snap.treeNodes : fullTraceNodes;

  useEffect(() => {
    if (!autoPlaying) return;
    if (safeStepIdx >= trace.length - 1) {
      setAutoPlaying(false);
      return;
    }
    const id = window.setTimeout(() => {
      const next = Math.min(trace.length - 1, safeStepIdx + 1);
      setStepIdx(next);
      setSelectedNodeId(trace[next].activeNodeId);
      soundEngine.playPluck(trace[next].depth, trace[next].isReturning);
    }, 500);
    return () => window.clearTimeout(id);
  }, [autoPlaying, safeStepIdx, trace]);

  const jumpStep = useCallback(
    (next: number, focusNodeId?: number) => {
      const clamped = Math.max(0, Math.min(trace.length - 1, next));
      setStepIdx(clamped);
      setSelectedNodeId(focusNodeId ?? trace[clamped].activeNodeId);
      soundEngine.playPluck(trace[clamped].depth, trace[clamped].isReturning);
    },
    [trace]
  );

  const handleNodeClick = (node: TreeNode) => {
    setAutoPlaying(false);
    // If already viewing this node's push step and it has a distinct return step, toggle to return step!
    const targetStep =
      safeStepIdx === node.pushStepIdx && node.returnStepIdx !== undefined && node.returnStepIdx !== node.pushStepIdx
        ? node.returnStepIdx
        : node.pushStepIdx;
    jumpStep(targetStep, node.id);
  };

  const switchTrap = (nextTrap: TrapMode) => {
    soundEngine.playDetent(true);
    setTrap(nextTrap);
    setAutoPlaying(false);
    setSelectedNodeId(null);
    if (nextTrap === "fibonacci") {
      setStepIdx(999);
    } else {
      setStepIdx(0);
    }
  };

  const handleCommit = useCallback(() => {
    if (!choice) return;
    setRevealed(true);
    setTrap("factorial");
    setFactN(4);
    setStepIdx(3); // Peak depth of fact(4)
    setSelectedNodeId(4);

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
        ? "Predicted fact(4) = 24 across 4 isolated frames (0x7FF0–0x7F30)"
        : choice === "overwrite_1"
          ? "Predicted shared n overwritten to 1 (1×1×1×1)"
          : "Predicted base case exits immediately with 1",
      predictedValue: choice === "correct_24" ? "24" : "1",
      groundTruthValue: "24 (4 isolated frames)",
    });
  }, [choice, confidence, onPredictCommit]);

  const handleReset = useCallback(() => {
    soundEngine.playDetent(true);
    setAutoPlaying(false);
    setStepIdx(0);
    setSelectedNodeId(null);
  }, []);

  const lastHotkeySeqRef = useRef<number>(0);
  useEffect(() => {
    if (!hotkeySignal || hotkeySignal.seq === lastHotkeySeqRef.current) return;
    lastHotkeySeqRef.current = hotkeySignal.seq;
    if (hotkeySignal.kind === "reset") {
      handleReset();
    } else if (hotkeySignal.kind === "run") {
      if (interactiveUnlocked) {
        if (safeStepIdx >= trace.length - 1) setStepIdx(0);
        setAutoPlaying((a) => !a);
      } else if (choice) {
        handleCommit();
      }
    }
  }, [hotkeySignal, interactiveUnlocked, safeStepIdx, trace.length, choice, handleCommit, handleReset]);

  const treeLayout = useMemo(() => {
    const nodes = visibleNodes;
    if (nodes.length === 0) {
      return { positions: new Map<number, { x: number; y: number }>(), width: 640, height: 175, nodeW: 50 };
    }

    const childrenMap = new Map<number | null, TreeNode[]>();
    for (const n of nodes) {
      const list = childrenMap.get(n.parentId) || [];
      list.push(n);
      childrenMap.set(n.parentId, list);
    }

    // Count leaves first to tune spacing cleanly for fib(7) (21 leaves)
    const countLeaves = (id: number): number => {
      const kids = childrenMap.get(id) || [];
      if (kids.length === 0) return 1;
      return kids.reduce((acc, k) => acc + countLeaves(k.id), 0);
    };
    const roots = childrenMap.get(null) || [];
    const totalLeaves = roots.reduce((acc, r) => acc + countLeaves(r.id), 0);
    const leafStep = totalLeaves > 14 ? 46 : totalLeaves > 8 ? 54 : 62;
    const nodeW = totalLeaves > 14 ? 44 : 52;

    let leafCursor = 0;
    const xMap = new Map<number, number>();
    let maxDepth = 0;

    const assign = (id: number, depth: number): number => {
      if (depth > maxDepth) maxDepth = depth;
      const kids = childrenMap.get(id) || [];
      if (kids.length === 0) {
        const x = leafCursor * leafStep + 34;
        leafCursor++;
        xMap.set(id, x);
        return x;
      }
      const kidXs = kids.map((k) => assign(k.id, depth + 1));
      const midX = (kidXs[0] + kidXs[kidXs.length - 1]) / 2;
      xMap.set(id, midX);
      return midX;
    };

    roots.forEach((r) => assign(r.id, 0));

    const positions = new Map<number, { x: number; y: number }>();
    const contentW = leafCursor * leafStep + 24;
    const rawW = Math.max(640, contentW + 30);
    const offsetX = Math.max(0, (rawW - contentW) / 2);
    const rowGap = maxDepth >= 5 ? 36 : 42;
    for (const n of nodes) {
      positions.set(n.id, {
        x: (xMap.get(n.id) ?? 40) + offsetX,
        y: 24 + n.depth * rowGap,
      });
    }
    return {
      positions,
      width: rawW,
      height: Math.max(176, (maxDepth + 1) * rowGap + 24),
      nodeW,
    };
  }, [visibleNodes]);

  const pal = CANVAS_PALETTES[theme];
  const activeFrameIds = useMemo(() => new Set(snap.frames.map((f) => f.id)), [snap.frames]);
  const highlightedNodeId = selectedNodeId ?? snap.activeNodeId;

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
                disabled={factN <= 3}
                onClick={() => {
                  soundEngine.playDetent();
                  setFactN((n) => Math.max(3, n - 1));
                  setStepIdx(0);
                  setSelectedNodeId(null);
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
                  setSelectedNodeId(null);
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
                    setSelectedNodeId(null);
                  }}
                  aria-label="Decrease Fibonacci n"
                >
                  <Minus size={12} />
                </button>
                <button
                  className="btn btn-sm btn-ghost"
                  style={{ padding: "3px 6px" }}
                  disabled={fibN >= 7}
                  onClick={() => {
                    soundEngine.playDetent();
                    setFibN((n) => Math.min(7, n + 1));
                    setStepIdx(999);
                    setSelectedNodeId(null);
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
                  setSelectedNodeId(null);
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
              {BSEARCH_TARGETS.map((v) => (
                <button
                  key={v}
                  className={`preset-btn ${targetVal === v ? "active" : ""}`}
                  style={{ padding: "3px 7px", fontSize: 11 }}
                  onClick={() => {
                    soundEngine.playDetent();
                    setTargetVal(v);
                    setStepIdx(0);
                    setSelectedNodeId(null);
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
        {/* Fibonacci Live Clickable Bezier Call-Tree + O(2^n) vs O(n) Comparison Badge */}
        {trap === "fibonacci" && (
          <div>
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
              <div className="mono" style={{ fontSize: 11, color: "var(--ink-secondary)", display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
                <span>
                  Calls: <strong style={{ color: "var(--ink)" }}>{snap.totalCallsSoFar}</strong>
                </span>
                <span>
                  Redundant:{" "}
                  <strong style={{ color: snap.redundantCallsSoFar > 0 ? "var(--vermilion)" : "var(--emerald)" }}>
                    {snap.redundantCallsSoFar}
                  </strong>
                </span>
                <span className="complexity-badge" title="Total calls at current n: naive exponential vs memoized linear">
                  O(2ⁿ) <strong>{fibSavings.naiveCalls}</strong> vs O(n) <strong>{fibSavings.memoCalls}</strong>{" "}
                  <span style={{ color: "var(--emerald)" }}>−{fibSavings.savedPct}%</span>
                </span>
              </div>
              <div className="mono" style={{ fontSize: 10, display: "flex", gap: 10, color: "var(--ink-muted)" }}>
                <span>Click any node → jump frame</span>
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
                {/* Crisp Cubic Bezier Call-Tree Edges */}
                {visibleNodes.map((node) => {
                  if (node.parentId === null) return null;
                  const p = treeLayout.positions.get(node.parentId);
                  const c = treeLayout.positions.get(node.id);
                  if (!p || !c) return null;
                  const y1 = p.y + 13;
                  const y2 = c.y - 13;
                  const midY = (y1 + y2) * 0.5;
                  const isOnActivePath = activeFrameIds.has(node.id) && activeFrameIds.has(node.parentId);
                  const stroke = isOnActivePath
                    ? pal.cobalt
                    : node.isRedundant
                      ? pal.vermilion
                      : node.isCacheHit
                        ? pal.emerald
                        : pal.inkMuted;
                  return (
                    <path
                      key={`e-${node.id}`}
                      d={`M ${p.x} ${y1} C ${p.x} ${midY}, ${c.x} ${midY}, ${c.x} ${y2}`}
                      fill="none"
                      stroke={stroke}
                      strokeOpacity={isOnActivePath ? 0.95 : node.isRedundant || node.isCacheHit ? 0.85 : 0.45}
                      strokeWidth={isOnActivePath ? 2.4 : node.isRedundant || node.isCacheHit ? 1.85 : 1.2}
                      strokeDasharray={node.isCacheHit ? "4 3" : undefined}
                      strokeLinecap="round"
                    />
                  );
                })}
                {/* Interactive Clickable Tree Nodes synced with 0x7FF0 Stack Frames */}
                {visibleNodes.map((node) => {
                  const pos = treeLayout.positions.get(node.id);
                  if (!pos) return null;
                  const isSelected = highlightedNodeId === node.id;
                  const isOnStack = activeFrameIds.has(node.id);
                  const stroke = isSelected
                    ? pal.cobalt
                    : node.isCacheHit
                      ? pal.emerald
                      : node.isRedundant
                        ? pal.vermilion
                        : isOnStack
                          ? pal.cobalt
                          : pal.inkSoft;
                  const fill = isSelected
                    ? pal.cobaltSoft
                    : node.isCacheHit
                      ? pal.emeraldSoft
                      : node.isRedundant
                        ? pal.vermilionSoft
                        : isOnStack
                          ? pal.cobaltSoft
                          : pal.bg;
                  const halfW = treeLayout.nodeW / 2;
                  return (
                    <g
                      key={node.id}
                      transform={`translate(${pos.x}, ${pos.y})`}
                      style={{ cursor: "pointer" }}
                      onClick={() => handleNodeClick(node)}
                      role="button"
                      tabIndex={0}
                      aria-label={`Inspect ${node.label} at stack address ${node.addr}`}
                    >
                      <title>{`${node.label} · Frame ${node.addr} · Click to inspect stack`}</title>
                      {isSelected && (
                        <rect
                          x={-halfW - 3}
                          y={-16}
                          width={treeLayout.nodeW + 6}
                          height={32}
                          rx={8}
                          fill="none"
                          stroke={pal.cobalt}
                          strokeWidth={1.6}
                          strokeOpacity={0.55}
                        />
                      )}
                      <rect
                        x={-halfW}
                        y={-13}
                        width={treeLayout.nodeW}
                        height={26}
                        rx={6}
                        fill={fill}
                        stroke={stroke}
                        strokeWidth={isSelected ? 2.2 : 1.6}
                      />
                      <text
                        textAnchor="middle"
                        y={3.5}
                        fontSize={treeLayout.nodeW < 48 ? "9" : "10"}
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

        {/* Factorial Clickable Call-Chain Strip once unlocked (syncs with 0x7FF0 frames) */}
        {trap === "factorial" && interactiveUnlocked && (
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 6,
              flexWrap: "wrap",
              padding: "6px 10px",
              borderRadius: 8,
              background: "var(--bg-card)",
              border: "1px solid var(--border)",
            }}
          >
            <span className="mono" style={{ fontSize: 10, color: "var(--ink-muted)", marginRight: 4 }}>
              CALL CHAIN (click node):
            </span>
            {fullTraceNodes.map((node, idx) => {
              const isSelected = highlightedNodeId === node.id;
              const isOnStack = activeFrameIds.has(node.id);
              return (
                <React.Fragment key={node.id}>
                  {idx > 0 && <span className="mono" style={{ color: "var(--ink-muted)", fontSize: 11 }}>→</span>}
                  <button
                    className={`preset-btn ${isSelected ? "active" : ""}`}
                    style={{
                      padding: "3px 8px",
                      fontSize: 11,
                      fontFamily: "var(--font-mono)",
                      borderColor: isOnStack && !isSelected ? "var(--cobalt-border)" : undefined,
                    }}
                    onClick={() => handleNodeClick(node)}
                  >
                    {node.label} <span style={{ opacity: 0.72, fontSize: 9.5 }}>{node.addr}</span>
                  </button>
                </React.Fragment>
              );
            })}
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

        {/* Synchronized Code Plate + Stack-Frame Memory Tower (0x7FF0) */}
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

          {/* Isolated Call-Stack Memory Tower anchored at 0x7FF0 */}
          <div className="stack-tower" style={{ minHeight: trap === "fibonacci" ? 136 : 248 }}>
            {interactiveUnlocked ? (
              snap.frames.map((fr, idx) => {
                const isSelected = highlightedNodeId === fr.id;
                return (
                  <div
                    key={`${fr.id}-${idx}`}
                    onClick={() => {
                      soundEngine.playDetent();
                      setSelectedNodeId(fr.id);
                    }}
                    style={{ cursor: "pointer" }}
                    className={`stack-frame ${
                      fr.status === "active"
                        ? "active-frame"
                        : fr.status === "returning" || fr.status === "cached"
                          ? "returning-frame"
                          : fr.status === "redundant"
                            ? "redundant-frame"
                            : ""
                    } ${isSelected ? "selected-frame" : ""}`}
                  >
                    <div>
                      <div className="mono" style={{ fontWeight: 700, fontSize: 12 }}>
                        #{idx + 1} {fr.call}{" "}
                        <span style={{ fontWeight: 600, color: "var(--brass)", fontSize: 10.5 }}>{fr.addr}</span>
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
                );
              })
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
                  Call-Stack Memory Bench (0x7FF0)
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
            <button className="btn btn-sm btn-ghost" onClick={handleReset} title="Reset trace">
              <RotateCcw size={12} />
            </button>
          </div>

          <input
            type="range"
            min={0}
            max={Math.max(0, trace.length - 1)}
            value={safeStepIdx}
            aria-label="Execution step scrubber"
            style={{ flex: 1, minWidth: 120 }}
            onChange={(e) => {
              setAutoPlaying(false);
              jumpStep(Number(e.target.value));
            }}
          />

          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <span className="mono" style={{ fontSize: 11, color: "var(--ink-muted)", whiteSpace: "nowrap" }}>
              Step {snap.step}/{trace.length} · Depth {snap.frames.length}
            </span>
            {onShareProblem && (
              <button
                className={`btn btn-sm btn-ghost share-btn ${shareCopied ? "copied" : ""}`}
                onClick={() =>
                  onShareProblem({
                    plate: "recursion",
                    recursion: { trap, factN, fibN, memoize, targetVal },
                  })
                }
                title="Copy shareable teacher problem link"
              >
                {shareCopied ? <Check size={12} /> : <Link2 size={12} />}
                {shareCopied ? "Copied" : "Share"}
              </button>
            )}
          </div>
        </div>
      )}

      {/* Compact 3-Option Prediction Strip */}
      <div className="bench-subdock">
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, marginBottom: 8 }}>
          <span style={{ fontSize: 12, fontWeight: 600, color: "var(--ink)" }}>
            Predict <code className="mono">fact(4)</code> return value &amp; Frame #1&apos;s <code className="mono">n</code>:
          </span>
          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
            {!interactiveUnlocked && onShareProblem && (
              <button
                className={`btn btn-sm btn-ghost share-btn ${shareCopied ? "copied" : ""}`}
                onClick={() =>
                  onShareProblem({
                    plate: "recursion",
                    recursion: { trap, factN, fibN, memoize, targetVal },
                  })
                }
                title="Copy shareable teacher problem link"
              >
                {shareCopied ? <Check size={12} /> : <Link2 size={12} />}
                {shareCopied ? "Copied" : "Share"}
              </button>
            )}
            <button className="btn btn-sm btn-primary" disabled={!choice} onClick={handleCommit}>
              <Play size={12} /> {revealed ? "Re-verify Stack" : "Verify & Run Stack"}
            </button>
          </div>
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
