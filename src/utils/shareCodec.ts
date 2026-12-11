// Strict URL-hash teacher problem codec (#plate=...) and localStorage session persistence.
// Zero external dependencies, strict numeric clamping, XSS/control-char stripping,
// and AST formula validation through parseMathExpression.

import { LabAttempt, LabId } from "../data/curriculum";
import { parseMathExpression } from "./mathParser";
import { ThemeMode } from "./theme";

export interface ImpetusShareConfig {
  radius: number;
  speedMul: number;
  releaseDeg: number;
  showVectors: boolean;
}

export interface BayesShareConfig {
  presetId: string;
  conditionName: string;
  prevalencePct: number;
  sensitivityPct: number;
  falsePosPct: number;
}

export interface RecursionShareConfig {
  trap: "factorial" | "fibonacci" | "bsearch";
  factN: number;
  fibN: number;
  memoize: boolean;
  targetVal: number;
}

export interface GradientShareConfig {
  presetId: string;
  formula: string;
  lr: number;
  beta: number;
  drop: [number, number];
}

export interface AllPlateConfigs {
  impetus: ImpetusShareConfig;
  bayes: BayesShareConfig;
  recursion: RecursionShareConfig;
  gradient: GradientShareConfig;
}

export interface SharePayload {
  plate: LabId;
  impetus?: Partial<ImpetusShareConfig>;
  bayes?: Partial<BayesShareConfig>;
  recursion?: Partial<RecursionShareConfig>;
  gradient?: Partial<GradientShareConfig>;
}

export interface PersistedSession {
  version: 2;
  activeLab: LabId;
  theme: ThemeMode;
  confidenceByLab: Record<LabId, number>;
  attempts: Record<LabId, LabAttempt | undefined>;
  configs?: Partial<{
    impetus: Partial<ImpetusShareConfig>;
    bayes: Partial<BayesShareConfig>;
    recursion: Partial<RecursionShareConfig>;
    gradient: Partial<GradientShareConfig>;
  }>;
}

export const DEFAULT_PLATE_CONFIGS: AllPlateConfigs = {
  impetus: {
    radius: 108,
    speedMul: 1.0,
    releaseDeg: 0,
    showVectors: true,
  },
  bayes: {
    presetId: "eddy1982",
    conditionName: "Mammography Screen",
    prevalencePct: 1.0,
    sensitivityPct: 79.2,
    falsePosPct: 9.6,
  },
  recursion: {
    trap: "factorial",
    factN: 4,
    fibN: 5,
    memoize: false,
    targetVal: 68,
  },
  gradient: {
    presetId: "twin-minima",
    formula:
      "0.22*(x^2 + y^2) - 2.2*exp(-((x - 1.35)^2 + (y - 0.25)^2)/0.85) - 0.85*exp(-((x + 1.05)^2 + (y + 0.35)^2)/0.55) + 0.55*exp(-((x - 0.15)^2)/0.18 - ((y + 0.1)^2)/1.8) + 2.6",
    lr: 0.18,
    beta: 0.88,
    drop: [-1.72, -0.45],
  },
};

const VALID_LABS: readonly LabId[] = ["impetus", "bayes", "recursion", "gradient"];
const VALID_TRAPS = ["factorial", "fibonacci", "bsearch"] as const;
const VALID_BSEARCH_TARGETS = [3, 8, 14, 21, 29, 34, 42, 50, 57, 68, 79, 91];
const SESSION_STORAGE_KEY = "axiomlens_session_v2";

function isValidLabId(val: unknown): val is LabId {
  return typeof val === "string" && (VALID_LABS as readonly string[]).includes(val);
}

function clampFinite(raw: unknown, min: number, max: number, fallback: number): number {
  const n = typeof raw === "number" ? raw : typeof raw === "string" && raw.trim() !== "" ? Number(raw) : NaN;
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function normalizeDeg(raw: unknown, fallback: number): number {
  const n = typeof raw === "number" ? raw : typeof raw === "string" && raw.trim() !== "" ? Number(raw) : NaN;
  if (!Number.isFinite(n)) return fallback;
  const wrapped = ((Math.round(n) % 360) + 360) % 360;
  return wrapped;
}

export function sanitizeTextLabel(raw: unknown, maxLen = 48, fallback = "Custom Screen"): string {
  if (typeof raw !== "string") return fallback;
  const cleaned = raw
    .replace(/[<>"'`\\\x00-\x1f\x7f]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLen);
  return cleaned.length > 0 ? cleaned : fallback;
}

function sanitizeIdToken(raw: unknown, fallback: string): string {
  if (typeof raw !== "string") return fallback;
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 28);
  return cleaned.length > 0 ? cleaned : fallback;
}

export function encodeShareHash(payload: SharePayload): string {
  const params = new URLSearchParams();
  const plate: LabId = isValidLabId(payload.plate) ? payload.plate : "impetus";
  params.set("plate", plate);

  if (plate === "impetus" && payload.impetus) {
    const c = payload.impetus;
    if (c.radius !== undefined) params.set("r", String(Math.round(clampFinite(c.radius, 76, 128, 108))));
    if (c.speedMul !== undefined) params.set("v", clampFinite(c.speedMul, 0.6, 1.8, 1.0).toFixed(1));
    if (c.releaseDeg !== undefined) params.set("ang", String(normalizeDeg(c.releaseDeg, 0)));
    if (c.showVectors !== undefined) params.set("vec", c.showVectors ? "1" : "0");
  } else if (plate === "bayes" && payload.bayes) {
    const c = payload.bayes;
    if (c.presetId) params.set("bp", sanitizeIdToken(c.presetId, "custom"));
    if (c.prevalencePct !== undefined) {
      params.set("prev", clampFinite(c.prevalencePct, 0.05, 35, 1.0).toFixed(2));
    }
    if (c.sensitivityPct !== undefined) {
      params.set("sens", clampFinite(c.sensitivityPct, 50, 99.9, 79.2).toFixed(1));
    }
    if (c.falsePosPct !== undefined) {
      params.set("fpr", clampFinite(c.falsePosPct, 0.1, 25, 9.6).toFixed(1));
    }
    if (c.conditionName) {
      params.set("name", sanitizeTextLabel(c.conditionName, 44, "Custom Screen"));
    }
  } else if (plate === "recursion" && payload.recursion) {
    const c = payload.recursion;
    const trap =
      c.trap && (VALID_TRAPS as readonly string[]).includes(c.trap) ? c.trap : "factorial";
    params.set("trap", trap);
    if (trap === "factorial" && c.factN !== undefined) {
      params.set("n", String(Math.round(clampFinite(c.factN, 3, 6, 4))));
    }
    if (trap === "fibonacci") {
      if (c.fibN !== undefined) params.set("n", String(Math.round(clampFinite(c.fibN, 3, 7, 5))));
      if (c.memoize !== undefined) params.set("memo", c.memoize ? "1" : "0");
    }
    if (trap === "bsearch" && c.targetVal !== undefined) {
      const t = VALID_BSEARCH_TARGETS.includes(c.targetVal) ? c.targetVal : 68;
      params.set("t", String(t));
    }
  } else if (plate === "gradient" && payload.gradient) {
    const c = payload.gradient;
    if (c.presetId) params.set("gp", sanitizeIdToken(c.presetId, "custom"));
    if (c.formula) {
      const check = parseMathExpression(c.formula);
      if (check.ok) {
        params.set("f", check.expression);
      }
    }
    if (c.lr !== undefined) params.set("lr", clampFinite(c.lr, 0.04, 1.15, 0.18).toFixed(2));
    if (c.beta !== undefined) params.set("b", clampFinite(c.beta, 0, 0.96, 0.88).toFixed(2));
    if (c.drop) {
      params.set("dx", clampFinite(c.drop[0], -2.36, 2.36, -1.72).toFixed(2));
      params.set("dy", clampFinite(c.drop[1], -1.46, 1.46, -0.45).toFixed(2));
    }
  }

  return `#${params.toString()}`;
}

export function decodeShareHash(rawHash: string): SharePayload | null {
  if (!rawHash || typeof rawHash !== "string") return null;
  const trimmed = rawHash.replace(/^#/, "").trim();
  if (!trimmed || trimmed.length > 800) return null;

  let params: URLSearchParams;
  try {
    params = new URLSearchParams(trimmed);
  } catch {
    return null;
  }

  const plateRaw = params.get("plate");
  if (!isValidLabId(plateRaw)) return null;

  const result: SharePayload = { plate: plateRaw };

  if (plateRaw === "impetus") {
    const cfg: Partial<ImpetusShareConfig> = {};
    if (params.has("r")) cfg.radius = Math.round(clampFinite(params.get("r"), 76, 128, 108));
    if (params.has("v")) cfg.speedMul = Number(clampFinite(params.get("v"), 0.6, 1.8, 1.0).toFixed(1));
    if (params.has("ang")) cfg.releaseDeg = normalizeDeg(params.get("ang"), 0);
    if (params.has("vec")) cfg.showVectors = params.get("vec") !== "0";
    if (Object.keys(cfg).length > 0) result.impetus = cfg;
  } else if (plateRaw === "bayes") {
    const cfg: Partial<BayesShareConfig> = {};
    if (params.has("bp")) cfg.presetId = sanitizeIdToken(params.get("bp"), "custom");
    if (params.has("prev")) cfg.prevalencePct = Number(clampFinite(params.get("prev"), 0.05, 35, 1.0).toFixed(2));
    if (params.has("sens")) cfg.sensitivityPct = Number(clampFinite(params.get("sens"), 50, 99.9, 79.2).toFixed(1));
    if (params.has("fpr")) cfg.falsePosPct = Number(clampFinite(params.get("fpr"), 0.1, 25, 9.6).toFixed(1));
    if (params.has("name")) cfg.conditionName = sanitizeTextLabel(params.get("name"), 44, "Custom Screen");
    if (Object.keys(cfg).length > 0) result.bayes = cfg;
  } else if (plateRaw === "recursion") {
    const cfg: Partial<RecursionShareConfig> = {};
    const trapParam = params.get("trap");
    if (trapParam && (VALID_TRAPS as readonly string[]).includes(trapParam)) {
      cfg.trap = trapParam as RecursionShareConfig["trap"];
    }
    const targetTrap = cfg.trap ?? "factorial";
    if (params.has("n")) {
      if (targetTrap === "fibonacci") {
        cfg.fibN = Math.round(clampFinite(params.get("n"), 3, 7, 5));
      } else {
        cfg.factN = Math.round(clampFinite(params.get("n"), 3, 6, 4));
      }
    }
    if (params.has("memo")) cfg.memoize = params.get("memo") === "1";
    if (params.has("t")) {
      const tVal = Math.round(clampFinite(params.get("t"), 0, 100, 68));
      cfg.targetVal = VALID_BSEARCH_TARGETS.includes(tVal) ? tVal : 68;
    }
    if (Object.keys(cfg).length > 0) result.recursion = cfg;
  } else if (plateRaw === "gradient") {
    const cfg: Partial<GradientShareConfig> = {};
    if (params.has("gp")) cfg.presetId = sanitizeIdToken(params.get("gp"), "custom");
    if (params.has("f")) {
      const fRaw = params.get("f") || "";
      const parsed = parseMathExpression(fRaw);
      if (parsed.ok) {
        cfg.formula = parsed.expression;
      }
    }
    if (params.has("lr")) cfg.lr = Number(clampFinite(params.get("lr"), 0.04, 1.15, 0.18).toFixed(2));
    if (params.has("b")) cfg.beta = Number(clampFinite(params.get("b"), 0, 0.96, 0.88).toFixed(2));
    if (params.has("dx") && params.has("dy")) {
      cfg.drop = [
        Number(clampFinite(params.get("dx"), -2.36, 2.36, -1.72).toFixed(2)),
        Number(clampFinite(params.get("dy"), -1.46, 1.46, -0.45).toFixed(2)),
      ];
    }
    if (Object.keys(cfg).length > 0) result.gradient = cfg;
  }

  return result;
}

export function buildShareUrl(payload: SharePayload, currentHref?: string): string {
  const hash = encodeShareHash(payload);
  const href =
    currentHref ??
    (typeof window !== "undefined" ? window.location.href : "https://aya71404.github.io/axiomlens-constructed-2026/");
  const base = href.split("#")[0];
  return `${base}${hash}`;
}

function sanitizeAttempt(raw: unknown, expectedLab: LabId): LabAttempt | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const r = raw as Record<string, unknown>;
  if (r.labId !== expectedLab) return undefined;
  if (typeof r.predictedCorrectly !== "boolean") return undefined;
  if (typeof r.transferPassed !== "boolean") return undefined;

  const confidence = Math.round(clampFinite(r.confidence, 0, 100, 75));
  const diagnosedMisconceptionId =
    typeof r.diagnosedMisconceptionId === "string"
      ? sanitizeIdToken(r.diagnosedMisconceptionId, "") || null
      : null;
  const timestamp = clampFinite(r.timestamp, 0, Date.now() + 86_400_000, Date.now());

  let empirical: LabAttempt["empirical"];
  if (r.empirical && typeof r.empirical === "object") {
    const e = r.empirical as Record<string, unknown>;
    if (typeof e.label === "string" && typeof e.summary === "string") {
      empirical = {
        label: sanitizeTextLabel(e.label, 64, "Empirical"),
        summary: sanitizeTextLabel(e.summary, 140, ""),
        divergencePx: typeof e.divergencePx === "number" && Number.isFinite(e.divergencePx) ? e.divergencePx : undefined,
        divergencePct: typeof e.divergencePct === "number" && Number.isFinite(e.divergencePct) ? e.divergencePct : undefined,
        predictedValue: typeof e.predictedValue === "string" ? sanitizeTextLabel(e.predictedValue, 64, "") : undefined,
        groundTruthValue: typeof e.groundTruthValue === "string" ? sanitizeTextLabel(e.groundTruthValue, 64, "") : undefined,
      };
    }
  }

  return {
    labId: expectedLab,
    predictedCorrectly: r.predictedCorrectly,
    confidence,
    diagnosedMisconceptionId,
    transferPassed: r.transferPassed,
    timestamp,
    empirical,
  };
}

export function loadSessionState(): PersistedSession | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== "object") return null;

    const activeLab: LabId = isValidLabId(parsed.activeLab) ? parsed.activeLab : "impetus";
    const theme: ThemeMode = parsed.theme === "observatory" ? "observatory" : "paper";

    const confRaw = (parsed.confidenceByLab || {}) as Record<string, unknown>;
    const confidenceByLab: Record<LabId, number> = {
      impetus: Math.round(clampFinite(confRaw.impetus, 10, 100, 80)),
      bayes: Math.round(clampFinite(confRaw.bayes, 10, 100, 80)),
      recursion: Math.round(clampFinite(confRaw.recursion, 10, 100, 75)),
      gradient: Math.round(clampFinite(confRaw.gradient, 10, 100, 75)),
    };

    const attRaw = (parsed.attempts || {}) as Record<string, unknown>;
    const attempts: Record<LabId, LabAttempt | undefined> = {
      impetus: sanitizeAttempt(attRaw.impetus, "impetus"),
      bayes: sanitizeAttempt(attRaw.bayes, "bayes"),
      recursion: sanitizeAttempt(attRaw.recursion, "recursion"),
      gradient: sanitizeAttempt(attRaw.gradient, "gradient"),
    };

    const configs =
      parsed.configs && typeof parsed.configs === "object"
        ? (parsed.configs as PersistedSession["configs"])
        : undefined;

    return {
      version: 2,
      activeLab,
      theme,
      confidenceByLab,
      attempts,
      configs,
    };
  } catch {
    return null;
  }
}

export function saveSessionState(session: PersistedSession): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(session));
  } catch {
    // Ignore quota/private-mode storage failures
  }
}

export function clearSessionState(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(SESSION_STORAGE_KEY);
  } catch {
    // ignore
  }
}
