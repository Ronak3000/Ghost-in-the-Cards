// Automatic Corner_Marker detection (Requirements 3.1, 3.3, 3.11, 3.12) and the Answer_Grid tap test (4.23).
// Pure: reads the PreparedImage and never writes to it. Knows nothing about the file name or the Input_Source.
//
// Works on a grid that samples the Working_Image once per step x step block (at most GRID_MAX_SIDE samples on the
// longer side). Task 10.16 changed three things, each for a reproduced failure:
// - Darkness is relative to the local paper level, with the shared rule `isDark(luma, paper)` from sampling.ts.
//   `paper` comes from a coarse map: the 90th percentile of each block of cells, then the maximum over the 3 x 3
//   neighboring blocks, a window several marker sizes wide. A fixed threshold marked most of a dim photo dark.
// - A dark region that touches the photo edge is never a marker, so a cut-off marker gives no alignment (3.11).
// - The square test is rotation invariant: second moments give the elongation and the area a filled square or
//   rectangle of the same moments would have. An axis-aligned bounding-box fill test rejected rotated markers.
// Only an unambiguous group of four similar squares, matching the card geometry and passing validateCorners with
// the top indicator confirmed, is accepted.

import { CARD_LAYOUT } from '../card/cardLayout';
import { isDark, luminance } from '../image/sampling';
import { toOriginal } from '../image/scale';
import type { OriginalPoint, PreparedImage, Quad, WorkingPoint } from '../types';
import { validateCorners } from './cornerValidation';
import { AlignmentError, applyHomography, solveHomography, type XY } from './homography';

/** Longest side of the detection grid, in samples. */
const GRID_MAX_SIDE = 600;
/** A sample with alpha at or below this is never dark. */
const MIN_ALPHA = 200;
/** Paper map: blocks along the longer grid side, and the percentile of a block that stands for its paper. */
const PAPER_BLOCKS = 24;
const PAPER_PERCENTILE = 0.9;
/** Candidate squares: size limits in grid cells, as before task 10.16. */
const MIN_CELLS = 16;
const MAX_CELL_SHARE = 0.009;
/** sqrt(major / minor second moment): the side ratio of a rectangle. 1.55 was the old bounding-box aspect limit. */
const MAX_ELONGATION = 1.55;
/** Cells / (12 sqrt(det of the covariance)): 1 for a filled square or rectangle at any rotation, less for a ring or an L. */
const MIN_SOLIDITY = 0.85;
/** Group consistency, unchanged: too many candidates is ambiguous; a group holds four squares of similar size. */
const MAX_CANDIDATES = 100;
const SIMILAR_MIN = 0.55;
const SIMILAR_MAX = 1.8;

const names = ['top_left', 'top_right', 'bottom_right', 'bottom_left'] as const;
const unitCorners = names.map((name) => CARD_LAYOUT.alignmentPoint(name));

interface Grid {
  step: number;
  width: number;
  height: number;
  /** Luminance 0..255 of each sample. */
  luma: Uint8Array;
  /** 1 when the sample's alpha is above MIN_ALPHA. */
  opaque: Uint8Array;
}

function sampleGrid(image: PreparedImage): Grid {
  const pixels = image.working;
  const step = Math.max(1, Math.ceil(Math.max(pixels.width, pixels.height) / GRID_MAX_SIDE));
  const width = Math.ceil(pixels.width / step);
  const height = Math.ceil(pixels.height / step);
  const luma = new Uint8Array(width * height);
  const opaque = new Uint8Array(width * height);
  const rgb = pixels.data;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const offset = 4 * (y * step * pixels.width + x * step);
      luma[y * width + x] = Math.round(luminance(rgb[offset]!, rgb[offset + 1]!, rgb[offset + 2]!));
      opaque[y * width + x] = rgb[offset + 3]! > MIN_ALPHA ? 1 : 0;
    }
  }
  return { step, width, height, luma, opaque };
}

/** Local paper level of every grid cell (see the file comment). */
function paperLevels(grid: Grid): Float32Array {
  const { width, height, luma, opaque } = grid;
  const block = Math.max(1, Math.ceil(Math.max(width, height) / PAPER_BLOCKS));
  const bw = Math.ceil(width / block);
  const bh = Math.ceil(height / block);
  const level = new Float32Array(bw * bh);
  const hist = new Uint32Array(256);
  for (let by = 0; by < bh; by++) {
    for (let bx = 0; bx < bw; bx++) {
      hist.fill(0);
      let n = 0;
      for (let y = by * block; y < Math.min(height, (by + 1) * block); y++) {
        for (let x = bx * block; x < Math.min(width, (bx + 1) * block); x++) {
          if (opaque[y * width + x]) {
            const v = luma[y * width + x]!;
            hist[v] = hist[v]! + 1;
            n++;
          }
        }
      }
      if (n === 0) continue;
      // The value at rank floor(p * n) in ascending order, as estimatePaperLuminance in sampling.ts.
      const rank = Math.min(n - 1, Math.floor(PAPER_PERCENTILE * n));
      let seen = 0;
      let v = 0;
      while (v < 255 && seen + hist[v]! <= rank) seen += hist[v++]!;
      level[by * bw + bx] = v;
    }
  }
  const paper = new Float32Array(width * height);
  for (let by = 0; by < bh; by++) {
    for (let bx = 0; bx < bw; bx++) {
      let best = 0;
      for (let j = Math.max(0, by - 1); j <= Math.min(bh - 1, by + 1); j++) {
        for (let i = Math.max(0, bx - 1); i <= Math.min(bw - 1, bx + 1); i++) best = Math.max(best, level[j * bw + i]!);
      }
      for (let y = by * block; y < Math.min(height, (by + 1) * block); y++) {
        for (let x = bx * block; x < Math.min(width, (bx + 1) * block); x++) paper[y * width + x] = best;
      }
    }
  }
  return paper;
}

/** Shape measures of one 4-connected dark region, from its cell count and second moments. */
export interface RegionShape {
  cells: number;
  touchesEdge: boolean;
  /** sqrt(major / minor eigenvalue of the covariance). */
  elongation: number;
  /** cells / (12 sqrt(det of the covariance)). */
  solidity: number;
}

/** True when a dark region can be a Corner_Marker on a grid of `gridCells` samples. */
export function isMarkerShape(s: RegionShape, gridCells: number): boolean {
  return (
    s.cells >= MIN_CELLS &&
    s.cells <= gridCells * MAX_CELL_SHARE &&
    !s.touchesEdge &&
    s.elongation <= MAX_ELONGATION &&
    s.solidity >= MIN_SOLIDITY
  );
}

/** One 4-connected region of dark grid cells. */
export interface DarkRegion extends RegionShape {
  /** Centroid, in grid cells. */
  center: XY;
  /** Grid cell indices (y * width + x) of the region. */
  points: Int32Array;
}

export interface DarkRegions {
  /** Working pixels per grid cell along each axis, and the grid size. */
  step: number;
  width: number;
  height: number;
  /** Share of grid cells that are dark. */
  darkShare: number;
  /** Every region of at least MIN_CELLS cells, in scan order of its first cell. */
  regions: DarkRegion[];
}

/** The dark regions of the detection grid, with the shape measures the marker test uses. Pure. */
export function darkRegions(image: PreparedImage): DarkRegions {
  const grid = sampleGrid(image);
  const { step, width, height } = grid;
  const cells = width * height;
  const paper = paperLevels(grid);
  const dark = new Uint8Array(cells);
  let darkCells = 0;
  for (let i = 0; i < cells; i++) {
    dark[i] = grid.opaque[i] && isDark(grid.luma[i]!, paper[i]!) ? 1 : 0;
    darkCells += dark[i]!;
  }
  const queue = new Int32Array(cells);
  const regions: DarkRegion[] = [];
  for (let seed = 0; seed < cells; seed++) {
    if (!dark[seed]) continue;
    dark[seed] = 0;
    queue[0] = seed;
    let count = 1;
    let touchesEdge = false;
    // Moments relative to the seed cell keep the sums small.
    const ox = seed % width;
    const oy = (seed - ox) / width;
    let sx = 0, sy = 0, sxx = 0, syy = 0, sxy = 0;
    for (let pos = 0; pos < count; pos++) {
      const index = queue[pos]!;
      const x = index % width;
      const y = (index - x) / width;
      const dx = x - ox;
      const dy = y - oy;
      sx += dx; sy += dy; sxx += dx * dx; syy += dy * dy; sxy += dx * dy;
      if (x === 0 || y === 0 || x === width - 1 || y === height - 1) touchesEdge = true;
      if (x > 0 && dark[index - 1]) { dark[index - 1] = 0; queue[count++] = index - 1; }
      if (x + 1 < width && dark[index + 1]) { dark[index + 1] = 0; queue[count++] = index + 1; }
      if (y > 0 && dark[index - width]) { dark[index - width] = 0; queue[count++] = index - width; }
      if (y + 1 < height && dark[index + width]) { dark[index + width] = 0; queue[count++] = index + width; }
    }
    if (count < MIN_CELLS) continue;
    const mx = sx / count;
    const my = sy / count;
    // Covariance of the region as a union of unit cells (each cell adds 1/12 of its own spread on each axis).
    const cxx = sxx / count - mx * mx + 1 / 12;
    const cyy = syy / count - my * my + 1 / 12;
    const cxy = sxy / count - mx * my;
    const det = cxx * cyy - cxy * cxy;
    const half = (cxx + cyy) / 2;
    const spread = Math.sqrt(Math.max(0, half * half - det));
    regions.push({
      cells: count,
      touchesEdge,
      elongation: Math.sqrt((half + spread) / (half - spread)),
      solidity: count / (12 * Math.sqrt(det)),
      center: { x: ox + mx, y: oy + my },
      points: queue.slice(0, count),
    });
  }
  return { step, width, height, darkShare: darkCells / cells, regions };
}

/** Find isolated filled squares on the grid. Ambiguous photos keep the manual workflow. */
export function findMarkers(image: PreparedImage): Quad<OriginalPoint> | undefined {
  const grid = darkRegions(image);
  const { step, width } = grid;
  const squares = grid.regions.filter((r) => isMarkerShape(r, grid.width * grid.height));

  // A cluttered background can contain other squares. Only accept an unambiguous group of four.
  const markerRatio = CARD_LAYOUT.markerSizeMm / CARD_LAYOUT.scanAreaSideMm;
  const groups = new Set<string>();
  if (squares.length > MAX_CANDIDATES) return undefined;
  for (const square of squares) {
    const similar = squares.flatMap((s, i) => {
      const ratio = s.points.length / square.points.length;
      return ratio >= SIMILAR_MIN && ratio <= SIMILAR_MAX ? [i] : [];
    });
    if (similar.length === 4) groups.add(similar.join(','));
  }
  let found: Quad<OriginalPoint> | undefined;
  for (const group of groups) {
    const four = group.split(',').map((i) => squares[Number(i)]!);
    const cx = four.reduce((sum, s) => sum + s.center.x / 4, 0);
    const cy = four.reduce((sum, s) => sum + s.center.y / 4, 0);
    const angle = (p: XY) => Math.atan2(p.y - cy, p.x - cx);
    four.sort((a, b) => angle(a.center) - angle(b.center));
    // Outer corner of each marker: its cell furthest from the group center along the center-to-marker direction.
    const corners = four.map(({ points, center }) => {
      let best = points[0]!;
      let max = -Infinity;
      for (const index of points) {
        const score = ((index % width) - cx) * (center.x - cx) + (Math.floor(index / width) - cy) * (center.y - cy);
        if (score > max) {
          max = score;
          best = index;
        }
      }
      return toOriginal({ x: (best % width) * step + 0.5, y: Math.floor(best / width) * step + 0.5 } as WorkingPoint, image.scale);
    }) as Quad<OriginalPoint>;
    const area = four.reduce((sum, s, i) => {
      const next = four[(i + 1) % 4]!.center;
      return sum + (s.center.x * next.y - next.x * s.center.y) / 2;
    }, 0);
    const expected = area * (markerRatio / (1 - markerRatio)) ** 2;
    if (four.some((s) => s.points.length < expected * SIMILAR_MIN || s.points.length > expected * SIMILAR_MAX)) continue;
    const check = validateCorners(corners, image);
    if (check.status === 'passed' && check.topIndicator !== 'confirmed') continue;
    if (check.status === 'rejected' && check.reason !== 'wrong_start_corner') continue;
    if (found) return undefined;
    const first = check.status === 'rejected' ? check.startFrom.tappedIndex : 0;
    found = [...corners.slice(first), ...corners.slice(0, first)] as Quad<OriginalPoint>;
  }
  return found;
}

/** Requirement 4.23 (assumed threshold): about 9 mm on the 170 mm card. */
export const GRID_TAP_TOLERANCE = 0.055;

/**
 * Requirement 4.23: each tap lies within 0.055 of the Scan_Area side of the matching outer corner of the
 * Answer_Grid, measured in Card_Coordinates through the mapping from the detected markers. Taps and markers are
 * in original pixels, in the order TL, TR, BR, BL. False when the markers give no mapping.
 */
export function tapsEncloseGrid(taps: Quad<OriginalPoint>, markers: Quad<OriginalPoint>): boolean {
  const first = CARD_LAYOUT.choiceRegion(0, 0);
  const last = CARD_LAYOUT.choiceRegion(5, 3);
  const right = last.x + last.width, bottom = last.y + last.height;
  const target = [[first.x, first.y], [right, first.y], [right, bottom], [first.x, bottom]];
  let map: ReturnType<typeof solveHomography>;
  try {
    map = solveHomography(markers, unitCorners);
  } catch (e) {
    if (e instanceof AlignmentError) return false;
    throw e;
  }
  return taps.every((tap, i) => {
    const p = applyHomography(map, tap);
    return Math.hypot(p.x - target[i]![0]!, p.y - target[i]![1]!) <= GRID_TAP_TOLERANCE;
  });
}
