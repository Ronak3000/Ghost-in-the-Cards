// Diagnostic_Screen (Requirement 6): the decoded program first, then any row that needs attention, the primary
// action, the original photograph with outlines for all 24 Choices and the four corner points, and the six-row
// details. Shown for valid and invalid cards alike.
// The photograph is drawn onto our own canvas at full original resolution and scaled by CSS (object-fit: contain),
// so the original bitmap is never modified and every overlay is an OriginalPoint.
// All styling lives in src/styles/app.css (classes prefixed gic-results).
import { useEffect, useRef, useState } from 'react';
import type { CSSProperties, ReactElement } from 'react';
import { CARD_LAYOUT } from '../card/cardLayout';
import type { ChoiceIndex } from '../card/cardLayout';
import { DASH_PATTERNS, OUTLINE_LABELS, drawChoiceOutline, drawCorners } from '../decode/highlighter';
import type { OutlineKind, OverlayContext } from '../decode/highlighter';
import type { LoadedImage } from '../image/loadImage';
import { cardPoint } from '../types';
import type { DecodedCard, OriginalPoint, Quad, RowResult } from '../types';
import {
  INSTRUCTION_TEXT,
  attentionRows,
  cardHeadline,
  isEmptyCardResult,
  outlineKindFor,
  programSteps,
  rowSummaryText,
  secondaryProblemsText,
} from './diagnosticSummary';

export interface ScreenAction {
  label: string;
  onClick: () => void;
}

export interface DiagnosticScreenProps {
  image: Pick<LoadedImage, 'original' | 'width' | 'height'>;
  card: DecodedCard;
  corners: Quad<OriginalPoint>;
  /** Non-blocking notice, e.g. "top indicator could not be confirmed". */
  notice?: string;
  /** Text from `changeNoticeText`, shown when this card was compared with a previously decoded one. */
  changeNotice?: string;
  checkAlignment: boolean;
  /** The one clear primary action. */
  primaryAction: ScreenAction;
  /** Secondary actions, shown after the primary one. */
  secondaryActions: readonly ScreenAction[];
}

const RECTIFIED_SIDE_PX = 340;

/** Draws the photo and every overlay. `selectedRow` and rows with a problem get thicker outlines. */
export function drawDiagnostics(
  ctx: CanvasRenderingContext2D,
  image: DiagnosticScreenProps['image'],
  card: DecodedCard,
  corners: Quad<OriginalPoint>,
  selectedRow: number | null,
): void {
  ctx.drawImage(image.original, 0, 0, image.width, image.height);
  const octx = ctx as unknown as OverlayContext;
  // Plain rows first, emphasized rows last so they sit on top.
  const order = [...card.rows].sort((a, b) => Number(isEmphasized(a, selectedRow)) - Number(isEmphasized(b, selectedRow)));
  for (const row of order) {
    const emphasized = isEmphasized(row, selectedRow);
    for (const choice of row.choices) {
      const kind = outlineKindFor(choice.classification);
      drawChoiceOutline(octx, card.mapping, choice.region, {
        kind,
        emphasized,
        label: `R${row.rowIndex + 1} ${OUTLINE_LABELS[kind]}`,
      });
    }
  }
  drawCorners(octx, corners);
}

function isEmphasized(row: RowResult, selectedRow: number | null): boolean {
  return row.rowIndex === selectedRow || row.primaryProblem !== undefined;
}

/** Samples the original photo through the card mapping into a square canvas (nearest neighbour). */
function drawRectified(canvas: HTMLCanvasElement, image: DiagnosticScreenProps['image'], card: DecodedCard): void {
  const side = RECTIFIED_SIDE_PX;
  canvas.width = side;
  canvas.height = side;
  const out = canvas.getContext('2d');
  if (out === null) return;
  const src = document.createElement('canvas');
  src.width = image.width;
  src.height = image.height;
  const sctx = src.getContext('2d', { willReadFrequently: true });
  if (sctx === null) return;
  sctx.drawImage(image.original, 0, 0, image.width, image.height);
  const pixels = sctx.getImageData(0, 0, image.width, image.height).data;
  const dest = out.createImageData(side, side);
  for (let j = 0; j < side; j++) {
    for (let i = 0; i < side; i++) {
      const p = card.mapping.toImage(cardPoint((i + 0.5) / side, (j + 0.5) / side));
      const sx = Math.floor(p.x);
      const sy = Math.floor(p.y);
      const o = (j * side + i) * 4;
      if (sx < 0 || sy < 0 || sx >= image.width || sy >= image.height) {
        dest.data.set([255, 255, 255, 255], o);
      } else {
        const s = (sy * image.width + sx) * 4;
        dest.data[o] = pixels[s] ?? 255;
        dest.data[o + 1] = pixels[s + 1] ?? 255;
        dest.data[o + 2] = pixels[s + 2] ?? 255;
        dest.data[o + 3] = 255;
      }
    }
  }
  out.putImageData(dest, 0, 0);
  // Outline each row's Choices in card space so the rectified view can be checked against the photo.
  out.strokeStyle = '#000000';
  out.lineWidth = 1;
  for (let r = 0; r < CARD_LAYOUT.rows; r++) {
    for (let c = 0; c < CARD_LAYOUT.choicesPerRow; c++) {
      const g = CARD_LAYOUT.choiceRegion(r, c as ChoiceIndex);
      out.strokeRect(g.x * side, g.y * side, g.width * side, g.height * side);
    }
  }
}

const LEGEND: readonly { kind: OutlineKind; text: string }[] = [
  { kind: 'marked', text: 'solid line' },
  { kind: 'uncertain', text: 'long dashes' },
  { kind: 'blank', text: 'dots' },
];

export function DiagnosticScreen(props: DiagnosticScreenProps): ReactElement {
  const { image, card, corners, notice, changeNotice, primaryAction, secondaryActions } = props;
  const [selectedRow, setSelectedRow] = useState<number | null>(null);
  const [showRectified, setShowRectified] = useState(false);
  const photoRef = useRef<HTMLCanvasElement>(null);
  const rectRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = photoRef.current;
    if (canvas === null) return;
    canvas.width = image.width;
    canvas.height = image.height;
    const ctx = canvas.getContext('2d');
    if (ctx === null) return;
    drawDiagnostics(ctx, image, card, corners, selectedRow);
  }, [image, card, corners, selectedRow]);

  useEffect(() => {
    if (showRectified && rectRef.current !== null) drawRectified(rectRef.current, image, card);
  }, [showRectified, image, card]);

  const empty = isEmptyCardResult(card);
  const selected = selectedRow === null ? undefined : card.rows[selectedRow];
  const problemRows = attentionRows(card);
  const steps = programSteps(card);
  const photoRatio = { '--gic-photo-ratio': `${image.width} / ${image.height}` } as CSSProperties;

  return (
    <section className="gic-results" aria-label="Diagnostic screen">
      <div className="gic-results__summary">
        <h2>{props.checkAlignment ? 'Check the four corner markers' : 'Decoded program'}</h2>
        <p className="gic-results__headline" role="status">
          {props.checkAlignment
            ? 'The scanner could not confirm the top bar, and several rows are unclear. Choose Re-tap corners to find the markers automatically or tap the outside tip of each black square around the answer grid.'
            : cardHeadline(card)}
        </p>
        {steps.length > 0 && (
          <ol className="gic-program" aria-label="Decoded program, in order">
            {steps.map((s) => (
              <li key={s.step} className="gic-program__step">
                {s.step} {s.text}
              </li>
            ))}
          </ol>
        )}
        {empty && (
          <p className="gic-results__detail">
            Empty card: no row is shaded, so there are no instructions to run. This is not a card-reading problem.
          </p>
        )}
        {card.status === 'invalid' && !props.checkAlignment && (
          <div className="gic-attention" aria-label="Rows that need attention">
            <h3>Needs attention</h3>
            <ul>
              {problemRows.map((row) => (
                <li key={row.rowIndex} className="gic-results__detail">
                  <strong>{rowSummaryText(row)}</strong>
                  <p>{row.explanation}</p>
                  {row.secondaryProblems.length > 0 && <p>Other problems in this row: {secondaryProblemsText(row)}.</p>}
                </li>
              ))}
            </ul>
          </div>
        )}
        {changeNotice !== undefined && (
          <p className="gic-results__change" role="status">
            {changeNotice}
          </p>
        )}
        {notice !== undefined && !props.checkAlignment && (
          <p className="gic-results__notice" role="status">
            Notice: {notice}
          </p>
        )}
      </div>

      <div className="gic-results__actions">
        <button type="button" className="gic-primary" onClick={primaryAction.onClick}>
          {primaryAction.label}
        </button>
        {secondaryActions.map((a) => (
          <button key={a.label} type="button" onClick={a.onClick}>
            {a.label}
          </button>
        ))}
        <button type="button" aria-pressed={showRectified} onClick={() => setShowRectified((v) => !v)}>
          {showRectified ? 'Hide rectified card' : 'Show rectified card'}
        </button>
      </div>

      <div className="gic-results__photo">
        <canvas
          ref={photoRef}
          className="gic-results__canvas"
          style={photoRatio}
          role="img"
            aria-label="Your photograph with an outline around each of the 24 boxes and the four corners used for alignment. Use the row list to read the same information as text."
        />
        <p className="gic-results__legend">
          Outlines: {LEGEND.map((l) => `${OUTLINE_LABELS[l.kind]} = ${l.text} (${DASH_PATTERNS[l.kind].length === 0 ? 'solid' : 'dashed'})`).join('; ')}.
          Rows with a card-reading problem and the selected row have thicker lines.
        </p>
        {showRectified && (
          <>
            <canvas
              ref={rectRef}
              className="gic-results__canvas gic-results__rectified"
              role="img"
              aria-label="The card after alignment, straightened to a square, with the 24 boxes outlined."
            />
            <p className="gic-results__legend">Rectified card (the photograph sampled through the alignment).</p>
          </>
        )}
      </div>

      <div className="gic-results__rows">
        <h3>Row details</h3>
        <ul className="gic-rowlist" aria-label="Rows">
          {card.rows.map((row) => {
            const isSel = row.rowIndex === selectedRow;
            return (
              <li key={row.rowIndex}>
                <button
                  type="button"
                  className="gic-rowlist__button"
                  aria-pressed={isSel}
                  onClick={() => setSelectedRow(isSel ? null : row.rowIndex)}
                >
                  {isSel ? '[Selected] ' : ''}
                  {rowSummaryText(row)}
                </button>
              </li>
            );
          })}
        </ul>
        {selected !== undefined && selected.primaryProblem === undefined && selected.instruction !== undefined && (
          <p className="gic-results__detail">Row {selected.rowIndex + 1} reads as {INSTRUCTION_TEXT[selected.instruction]}.</p>
        )}
        {selected?.primaryProblem !== undefined && (
          <p className="gic-results__detail">{selected.explanation}</p>
        )}
        {problemRows.length === 0 && !empty && <p className="gic-results__detail">No card-reading problems found.</p>}
      </div>
    </section>
  );
}
