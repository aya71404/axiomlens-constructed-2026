// Analytical 2x2 Hessian, eigenvalue, condition-number, and local curvature analyzer
// for arbitrary 2D loss surfaces f(x, y) evaluated via central finite differences.

export type CurvatureClass = "Convex Bowl" | "Saddle Point" | "Concave Peak" | "Flat";

export interface CurvatureAnalysis {
  x: number;
  y: number;
  value: number;
  gradient: [number, number];
  gradNorm: number;
  hessian: [[number, number], [number, number]];
  eigenvalues: [number, number]; // [lambda1, lambda2] with lambda1 >= lambda2
  eigenvectors: [[number, number], [number, number]]; // unit principal axes [v1, v2]
  trace: number;
  determinant: number;
  conditionNumber: number; // |lambda_max| / |lambda_min|, Infinity if singular non-flat, 1 if flat
  maxStableLr: number; // 2 / L where L = max(|lambda1|, |lambda2|)
  classification: CurvatureClass;
  isNearStationary: boolean;
}

const H_GRAD = 1e-4;
const H_HESS = 5e-4;
const FLAT_EPS = 1e-3;
const SINGULAR_EPS = 1e-7;

function sanitizeNum(v: number): number {
  return Number.isFinite(v) ? v : 0;
}

/**
 * Computes central-difference gradient ∇f(x, y), symmetric 2x2 Hessian H(x, y),
 * exact closed-form eigenvalues λ₁ ≥ λ₂, principal eigenvectors, condition number κ,
 * local gradient-descent stability bound η_max = 2/L, and curvature classification.
 */
export function analyzeCurvature(
  evaluate: (x: number, y: number) => number,
  x: number,
  y: number
): CurvatureAnalysis {
  const f0 = sanitizeNum(evaluate(x, y));

  // Central-difference gradient
  const fxPlus = sanitizeNum(evaluate(x + H_GRAD, y));
  const fxMinus = sanitizeNum(evaluate(x - H_GRAD, y));
  const fyPlus = sanitizeNum(evaluate(x, y + H_GRAD));
  const fyMinus = sanitizeNum(evaluate(x, y - H_GRAD));

  const gx = sanitizeNum((fxPlus - fxMinus) / (2 * H_GRAD));
  const gy = sanitizeNum((fyPlus - fyMinus) / (2 * H_GRAD));
  const gradNorm = Math.hypot(gx, gy);

  // Central-difference 2nd partial derivatives for symmetric 2x2 Hessian
  const h = H_HESS;
  const h2 = h * h;

  const fxp = sanitizeNum(evaluate(x + h, y));
  const fxm = sanitizeNum(evaluate(x - h, y));
  const fyp = sanitizeNum(evaluate(x, y + h));
  const fym = sanitizeNum(evaluate(x, y - h));

  const fpp = sanitizeNum(evaluate(x + h, y + h));
  const fpm = sanitizeNum(evaluate(x + h, y - h));
  const fmp = sanitizeNum(evaluate(x - h, y + h));
  const fmm = sanitizeNum(evaluate(x - h, y - h));

  const fxx = sanitizeNum((fxp - 2 * f0 + fxm) / h2);
  const fyy = sanitizeNum((fyp - 2 * f0 + fym) / h2);
  const fxy = sanitizeNum((fpp - fpm - fmp + fmm) / (4 * h2));

  // Analytical eigenvalues of symmetric 2x2 matrix [[a, b], [b, c]]
  const a = fxx;
  const b = fxy;
  const c = fyy;
  const trace = a + c;
  const determinant = a * c - b * b;
  const diff = a - c;
  const disc = Math.sqrt(Math.max(0, diff * diff + 4 * b * b));

  const lambda1 = 0.5 * (trace + disc);
  const lambda2 = 0.5 * (trace - disc);

  // Unit principal eigenvectors
  let v1: [number, number];
  let v2: [number, number];
  if (Math.abs(b) > 1e-10) {
    const nx = lambda1 - c;
    const ny = b;
    const nLen = Math.hypot(nx, ny) || 1;
    v1 = [nx / nLen, ny / nLen];
    v2 = [-v1[1], v1[0]];
  } else if (a >= c) {
    v1 = [1, 0];
    v2 = [0, 1];
  } else {
    v1 = [0, 1];
    v2 = [1, 0];
  }

  const abs1 = Math.abs(lambda1);
  const abs2 = Math.abs(lambda2);
  const absMax = Math.max(abs1, abs2);
  const absMin = Math.min(abs1, abs2);

  let conditionNumber: number;
  if (absMax < FLAT_EPS) {
    conditionNumber = 1;
  } else if (absMin < SINGULAR_EPS) {
    conditionNumber = Infinity;
  } else {
    conditionNumber = absMax / absMin;
  }

  const maxStableLr = absMax > FLAT_EPS ? 2 / absMax : Infinity;

  let classification: CurvatureClass;
  if (abs1 < FLAT_EPS && abs2 < FLAT_EPS) {
    classification = "Flat";
  } else if (lambda1 > FLAT_EPS && lambda2 > FLAT_EPS) {
    classification = "Convex Bowl";
  } else if (lambda1 < -FLAT_EPS && lambda2 < -FLAT_EPS) {
    classification = "Concave Peak";
  } else if (lambda1 > FLAT_EPS && lambda2 < -FLAT_EPS) {
    classification = "Saddle Point";
  } else if (lambda1 > FLAT_EPS && Math.abs(lambda2) <= FLAT_EPS) {
    // Degenerate upward trough
    classification = "Convex Bowl";
  } else if (lambda2 < -FLAT_EPS && Math.abs(lambda1) <= FLAT_EPS) {
    // Degenerate downward ridge
    classification = "Concave Peak";
  } else {
    classification = "Flat";
  }

  return {
    x,
    y,
    value: f0,
    gradient: [gx, gy],
    gradNorm,
    hessian: [
      [fxx, fxy],
      [fxy, fyy],
    ],
    eigenvalues: [lambda1, lambda2],
    eigenvectors: [v1, v2],
    trace,
    determinant,
    conditionNumber,
    maxStableLr,
    classification,
    isNearStationary: gradNorm < 0.12,
  };
}
