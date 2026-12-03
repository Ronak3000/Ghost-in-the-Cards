// First screen and app state machine (Requirements 2.1, 6.8, 6.11, 7).
// start -> loading -> tapping -> (rejected: message + "Start here" marker, corners kept, stay in tapping | decoded: diagnostic).
// Corner validation runs only when the user presses "Read card" or "Find markers and read card".
// Upload and the bundled sample both produce a LoadedImage in the input layer, then take the same
// Corner_Tap_Fallback -> readCard (src/ui/readCard.ts: findMarkers or taps, then validateCorners, then decode) path.
// Nothing below this file knows the source.

import { useCallback, useEffect, useRef, useState } from 'react';
import type { ChangeEvent, ReactElement } from 'react';
import { CardPrinter } from './card/CardPrinter';
import { ImageLoadError, loadImageFromFile, loadImageFromUrl, imageLoadErrorMessage } from './image/loadImage';
import type { LoadedImage } from './image/loadImage';
import './styles/app.css';
import type { DecodedCard, OriginalPoint, Quad } from './types';
import { CornerTapFallback } from './ui/CornerTapFallback';
import { TOP_INDICATOR_NOTICE } from './ui/cornerFlow';
import type { CornerStartFrom } from './ui/cornerFlow';
import { readCard } from './ui/readCard';
import type { ReadCardResult } from './ui/readCard';
import { DiagnosticScreen } from './ui/DiagnosticScreen';
import type { ScreenAction } from './ui/DiagnosticScreen';
import { changeNoticeText, changedRows, recordDecoded } from './ui/diagnosticSummary';
import type { DecodedHistory } from './ui/diagnosticSummary';

export const SAMPLE_CARD_PATH = 'demo/sample-card.png';
export const CORRECTED_CARD_PATH = 'demo/corrected-card.png';

function assetUrl(path: string, base: string): string {
  return `${base.endsWith('/') ? base : `${base}/`}${path}`;
}

/** URL of the bundled sample card, honoring the Vite base path. */
export function sampleCardUrl(base: string = import.meta.env.BASE_URL): string {
  return assetUrl(SAMPLE_CARD_PATH, base);
}

/** URL of the bundled corrected card (row 2 changed to Turn Right), honoring the Vite base path. */
export function correctedCardUrl(base: string = import.meta.env.BASE_URL): string {
  return assetUrl(CORRECTED_CARD_PATH, base);
}

export type SampleId = 'original' | 'corrected';

interface SampleCard {
  readonly id: SampleId;
  readonly title: string;
  readonly program: string;
  readonly url: (base?: string) => string;
}

export const SAMPLE_CARDS: readonly SampleCard[] = [
  { id: 'original', title: 'Original card', program: 'Forward, Repeat Previous, Forward', url: sampleCardUrl },
  { id: 'corrected', title: 'Corrected card', program: 'Forward, Turn Right, Forward', url: correctedCardUrl },
];

/** Decorative punched-paper cover. The scanner's real worksheet geometry lives in cardLayout. */
function PaperGhost(): ReactElement {
  const stencil = [
    '00011111000', '00111111100', '01111111110', '01100100110',
    '01100100110', '01111111110', '01111111110', '01111111110',
    '01101110110', '01000100010',
  ];
  return (
    <div className="reader-art" aria-hidden="true">
      <div className="reader-ticket">
        <div className="reader-ticket__stencil">
          {stencil.flatMap((row, y) => [...row].map((bit, x) =>
            <i key={y * row.length + x} className={bit === '1' ? 'punched' : undefined} />,
          ))}
        </div>
      </div>
    </div>
  );
}

type Screen =
  | { kind: 'start'; error?: string }
  | { kind: 'loading'; what: string }
  | { kind: 'tapping'; image: LoadedImage; rejection?: string; startFrom?: CornerStartFrom }
  | { kind: 'diagnostic'; image: LoadedImage; card: DecodedCard; corners: Quad<OriginalPoint>; notice?: string; changeNotice?: string };

const PRINT_HASH = '#print';

/** What the user chose to open. Later screens show its name. */
export type ChosenSource =
  | { kind: 'sample'; id: SampleId; title: string; label: string }
  | { kind: 'upload'; fileName: string };

export function sourceShortName(source: ChosenSource): string {
  return source.kind === 'sample' ? source.title : source.fileName;
}

/** Key that identifies a source for comparing results: a sample id or an uploaded file name. */
export function sourceKey(source: ChosenSource): string {
  return source.kind === 'sample' ? `sample:${source.id}` : `upload:${source.fileName}`;
}

/** Display text for a chosen source, used while it opens and on the corner screen. */
export function sourceName(source: ChosenSource): string {
  return source.kind === 'sample' ? source.label : `Your photo: ${source.fileName}`;
}

export function App(): ReactElement {
  const [route, setRoute] = useState(() => window.location.hash);
  const [screen, setScreen] = useState<Screen>({ kind: 'start' });
  const [source, setSource] = useState<ChosenSource | null>(null);
  const requestId = useRef(0);
  const uploadSequence = useRef(0);
  const history = useRef<DecodedHistory>({});
  const fileInput = useRef<HTMLInputElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    const onHash = (): void => setRoute(window.location.hash);
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  // Move focus to the page heading when the screen changes, so keyboard and screen-reader users land at the top.
  // Skipped on first render, so the page does not open with a focus ring around the title.
  const lastKey = useRef<string | null>(null);
  useEffect(() => {
    const key = `${screen.kind}|${route}`;
    if (lastKey.current !== null && lastKey.current !== key) headingRef.current?.focus();
    lastKey.current = key;
  }, [screen.kind, route]);

  const load = useCallback(async (chosen: ChosenSource, loader: () => Promise<LoadedImage>) => {
    const id = ++requestId.current;
    setSource(chosen);
    setScreen({ kind: 'loading', what: sourceName(chosen) });
    try {
      const image = await loader();
      if (id === requestId.current) setScreen({ kind: 'tapping', image });
    } catch (e) {
      if (id !== requestId.current) return;
      const message = e instanceof ImageLoadError ? e.message : imageLoadErrorMessage('undecodable');
      setSource(null);
      setScreen({ kind: 'start', error: message });
    }
  }, []);

  function onFileChosen(e: ChangeEvent<HTMLInputElement>): void {
    const file = e.target.files?.[0];
    e.target.value = ''; // allow choosing the same file again
    if (file) {
      uploadSequence.current++;
      void load({ kind: 'upload', fileName: file.name }, () => loadImageFromFile(file));
    }
  }

  function onSample(card: SampleCard): void {
    const label = `${card.title} — ${card.program}`;
    void load({ kind: 'sample', id: card.id, title: card.title, label }, () => loadImageFromUrl(card.url()));
  }

  /** Renders a read result. The decisions (markers, validation, decode, grid-tap recovery) live in readCard. */
  function showRead(image: LoadedImage, outcome: ReadCardResult): void {
    if (outcome.kind === 'markers_not_found') {
      setScreen({ kind: 'tapping', image, rejection: outcome.message });
    } else if (outcome.kind === 'rejected') {
      // Keep the photo; CornerTapFallback stays mounted, so the tapped corners stay too.
      setScreen({ kind: 'tapping', image, rejection: outcome.message, startFrom: outcome.startFrom });
    } else {
      let changeNotice: string | undefined;
      if (source !== null && outcome.card.status === 'valid') {
        const key = source.kind === 'upload' ? `upload-scan:${uploadSequence.current}` : sourceKey(source);
        history.current = recordDecoded(history.current, { key, name: sourceShortName(source), rows: outcome.card.rows });
        const other = history.current.other;
        if (other !== undefined) changeNotice = changeNoticeText(changedRows(other, outcome.card));
      }
      setScreen({ kind: 'diagnostic', image, card: outcome.card, corners: outcome.corners, notice: outcome.notice, changeNotice });
    }
  }

  function onCorners(image: LoadedImage, corners: Quad<OriginalPoint>): void {
    showRead(image, readCard(image.prepared, { kind: 'tapped_corners', corners }));
  }

  function readWithMarkers(image: LoadedImage): void {
    showRead(image, readCard(image.prepared, { kind: 'find_markers' }));
  }

  /** The user retried (undo, start over, new tap, or adjust): drop the stale error and its "Start here" marker. */
  const clearRejection = useCallback((): void => {
    setScreen((s) =>
      s.kind === 'tapping' && (s.rejection !== undefined || s.startFrom !== undefined) ? { kind: 'tapping', image: s.image } : s,
    );
  }, []);

  function goHome(): void {
    requestId.current++;
    if (window.location.hash !== '') window.location.hash = '';
    setSource(null);
    setScreen({ kind: 'start' });
  }

  let body: ReactElement;
  if (route === PRINT_HASH) {
    body = (
      <>
        <p className="gic-noprint">
          <a href="#" onClick={() => setRoute('')}>
            Back to the scanner
          </a>
        </p>
        <h1 ref={headingRef} tabIndex={-1} className="gic-noprint">
          Print a blank card
        </h1>
        <CardPrinter />
      </>
    );
  } else if (screen.kind === 'start' || screen.kind === 'loading') {
    const busy = screen.kind === 'loading';
    body = (
      <>
        <section className="reader-cover">
          <div className="reader-cover__copy">
            <h1 ref={headingRef} tabIndex={-1}>
              Ghost in the Cards
            </h1>
            <p className="gic-lede">
              Write a program in pencil. Photograph the card to read your instructions, one row at a time.
            </p>
            <div className="gic-secondary">
              <button type="button" disabled={busy} onClick={() => fileInput.current?.click()}>Upload your own photo</button>
              <a href={PRINT_HASH}>Print a blank card</a>
            </div>
            <small>JPEG, PNG or WebP · Your photo stays on this device.</small>
          </div>
          <PaperGhost />
        </section>
        {screen.kind === 'start' && screen.error !== undefined && (
          <p className="gic-problem" role="alert">
            {screen.error}
          </p>
        )}
        {busy && <p role="status">Opening {screen.what}…</p>}
        <h2 className="gic-choose">Try a sample card</h2>
        <div className="gic-cards">
          {SAMPLE_CARDS.map((card) => (
            <button key={card.id} type="button" className="gic-card" disabled={busy} onClick={() => onSample(card)}>
              <span className={`gic-card__preview gic-card__preview--${card.id}`}>
                <img className="gic-card__img" src={card.url()} alt="" width={600} height={600} />
              </span>
              <span className="gic-card__copy">
                <span className="gic-card__name">{card.title}</span>
                <span className="gic-card__program">{card.program}</span>
                <span className="gic-card__cta">Open card <span aria-hidden="true">↗</span></span>
              </span>
            </button>
          ))}
        </div>
      </>
    );
  } else if (screen.kind === 'tapping') {
    const { image, rejection, startFrom } = screen;
    body = (
      <>
        <h1 ref={headingRef} tabIndex={-1}>
          Mark the card corners
        </h1>
        {source !== null && (
          <p className="gic-source">
            Opened: <strong>{sourceName(source)}</strong>
          </p>
        )}
        <p><button type="button" className="gic-primary" onClick={() => readWithMarkers(image)}>Find markers and read card</button></p>
        <CornerTapFallback
          image={image}
          problem={rejection}
          startFrom={startFrom}
          onCornersChanged={clearRejection}
          onComplete={(c) => onCorners(image, c)}
        />
        <p className="gic-back">
          <button type="button" onClick={goHome}>
            Back to card choice
          </button>
        </p>
      </>
    );
  } else {
    const { image, card, corners, notice, changeNotice } = screen;
    const upload: ScreenAction = { label: 'Upload your own photo', onClick: () => fileInput.current?.click() };
    const retap: ScreenAction = { label: 'Re-tap corners', onClick: () => setScreen({ kind: 'tapping', image }) };
    const chooseAnother: ScreenAction = { label: 'Choose another card', onClick: goHome };
    // For a sample, the primary action opens the other sample. It goes through the same load, corner tapping and
    // decode path as any card. An uploaded photo has no counterpart, so its primary action is choosing another card.
    const otherSample =
      source?.kind === 'sample' ? SAMPLE_CARDS.find((c) => c.id !== source.id) : undefined;
    const nextCard: ScreenAction =
      otherSample !== undefined
        ? { label: `Try the ${otherSample.title.toLowerCase()}`, onClick: () => onSample(otherSample) }
        : chooseAnother;
    const checkAlignment = notice === TOP_INDICATOR_NOTICE && card.rows.filter(row => row.primaryProblem === 'uncertain_mark').length >= 3;
    const [primaryAction, alternativeAction] = checkAlignment ? [retap, nextCard] : [nextCard, retap];
    const secondaryActions = otherSample ? [alternativeAction, chooseAnother, upload] : [alternativeAction, upload];
    body = (
      <>
        <h1 ref={headingRef} tabIndex={-1}>
          Ghost in the Cards: results
        </h1>
        {source !== null && (
          <p className="gic-source">
            Showing: <strong>{sourceShortName(source)}</strong>
          </p>
        )}
        <DiagnosticScreen
          image={image}
          card={card}
          corners={corners}
          notice={notice}
          changeNotice={changeNotice}
          checkAlignment={checkAlignment}
          primaryAction={primaryAction}
          secondaryActions={secondaryActions}
        />
      </>
    );
  }

  return (
    <div className="gic-app">
      <main className="gic-main">
        {body}
        {/* One hidden file input for every screen, so "Upload your own photo" works from home and from results. */}
        <input
          ref={fileInput}
          id="gic-upload"
          className="gic-file"
          type="file"
          tabIndex={-1}
          aria-hidden="true"
          accept="image/jpeg,image/png,image/webp"
          onChange={onFileChosen}
          disabled={screen.kind === 'loading'}
        />
      </main>
    </div>
  );
}

export default App;
