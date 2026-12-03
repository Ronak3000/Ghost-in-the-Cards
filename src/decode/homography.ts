// Planar homography from four point correspondences (direct linear transform, h22 fixed to 1),
// solved by Gaussian elimination with partial pivoting on the 8x8 system. No runtime dependency.

export type Mat3 = readonly [number, number, number, number, number, number, number, number, number]; // row-major
export type XY = { readonly x: number; readonly y: number };

export type AlignmentErrorReason = 'degenerate_corners' | 'non_finite_corners';

/** Thrown when four corners cannot define a usable mapping. Corner_Validation normally rejects these first. */
export class AlignmentError extends Error {
  readonly reason: AlignmentErrorReason;
  constructor(reason: AlignmentErrorReason, message: string) {
    super(message);
    this.name = 'AlignmentError';
    this.reason = reason;
  }
}

const PIVOT_EPSILON = 1e-10;
const DET_EPSILON = 1e-12;

/** Homography H with H * src[i] ~ dst[i] for four correspondences. Throws AlignmentError if degenerate. */
export function solveHomography(src: readonly XY[], dst: readonly XY[]): Mat3 {
  if (src.length !== 4 || dst.length !== 4) throw new Error('solveHomography needs exactly four points');
  for (const p of [...src, ...dst]) {
    if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) {
      throw new AlignmentError('non_finite_corners', 'A corner has a position that is not a finite number.');
    }
  }
  // Rows: [u v 1 0 0 0 -u*x -v*x | x] and [0 0 0 u v 1 -u*y -v*y | y].
  const a: number[][] = [];
  for (let i = 0; i < 4; i++) {
    const { x: u, y: v } = src[i]!;
    const { x, y } = dst[i]!;
    a.push([u, v, 1, 0, 0, 0, -u * x, -v * x, x]);
    a.push([0, 0, 0, u, v, 1, -u * y, -v * y, y]);
  }
  // Scale-aware pivot tolerance so the guard does not depend on pixel units.
  let maxAbs = 0;
  for (const row of a) for (let j = 0; j < 8; j++) maxAbs = Math.max(maxAbs, Math.abs(row[j]!));
  const tol = PIVOT_EPSILON * Math.max(1, maxAbs) * 1e-3;

  for (let col = 0; col < 8; col++) {
    let best = col;
    for (let r = col + 1; r < 8; r++) if (Math.abs(a[r]![col]!) > Math.abs(a[best]![col]!)) best = r;
    if (Math.abs(a[best]![col]!) < tol) {
      throw new AlignmentError('degenerate_corners', 'The four corners do not define a usable card position.');
    }
    [a[col], a[best]] = [a[best]!, a[col]!];
    const pivotRow = a[col]!;
    for (let r = col + 1; r < 8; r++) {
      const row = a[r]!;
      const f = row[col]! / pivotRow[col]!;
      if (f === 0) continue;
      for (let c = col; c < 9; c++) row[c] = row[c]! - f * pivotRow[c]!;
    }
  }
  const h = new Array<number>(8).fill(0);
  for (let r = 7; r >= 0; r--) {
    let s = a[r]![8]!;
    for (let c = r + 1; c < 8; c++) s -= a[r]![c]! * h[c]!;
    h[r] = s / a[r]![r]!;
  }
  const m = [h[0]!, h[1]!, h[2]!, h[3]!, h[4]!, h[5]!, h[6]!, h[7]!, 1] as unknown as Mat3;
  if (!m.every(Number.isFinite) || Math.abs(det3(m)) < DET_EPSILON * Math.max(1, maxNorm(m) ** 3)) {
    throw new AlignmentError('degenerate_corners', 'The four corners do not define a usable card position.');
  }
  return m;
}

export function det3(m: Mat3): number {
  return (
    m[0] * (m[4] * m[8] - m[5] * m[7]) - m[1] * (m[3] * m[8] - m[5] * m[6]) + m[2] * (m[3] * m[7] - m[4] * m[6])
  );
}

function maxNorm(m: Mat3): number {
  return Math.max(...m.map(Math.abs));
}

/** Inverse of a 3x3 matrix (adjugate / determinant). Throws AlignmentError if singular. */
export function invert3(m: Mat3): Mat3 {
  const d = det3(m);
  if (!Number.isFinite(d) || Math.abs(d) < DET_EPSILON * Math.max(1, maxNorm(m) ** 3)) {
    throw new AlignmentError('degenerate_corners', 'The four corners do not define a usable card position.');
  }
  const [a, b, c, d2, e, f, g, h, i] = m;
  return [
    (e * i - f * h) / d,
    (c * h - b * i) / d,
    (b * f - c * e) / d,
    (f * g - d2 * i) / d,
    (a * i - c * g) / d,
    (c * d2 - a * f) / d,
    (d2 * h - e * g) / d,
    (b * g - a * h) / d,
    (a * e - b * d2) / d,
  ];
}

/** Apply a homography to a point (perspective divide). */
export function applyHomography(m: Mat3, p: XY): { x: number; y: number } {
  const w = m[6] * p.x + m[7] * p.y + m[8];
  return { x: (m[0] * p.x + m[1] * p.y + m[2]) / w, y: (m[3] * p.x + m[4] * p.y + m[5]) / w };
}
