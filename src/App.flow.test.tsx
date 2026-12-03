// @vitest-environment jsdom
// Task 10.14 regression tests for the whole app flow (Requirements 2.1, 2.2, 4.2, 4.3, 4.6, 4.7, 4.15, 4.16, 6.3, 6.5, 7.2, 7.3).
//
// The real App, CornerTapFallback, validateCorners, decode and DiagnosticScreen run. Stubbed, because jsdom has
// neither: the canvas 2D context, and the image loaders (they decode the real bundled PNG bytes with the local PNG
// decoder; see src/testing/appHarness.ts). Corners are placed with the keyboard because jsdom has no layout.

import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from './App';
import {
  activePoint,
  contextOf,
  fakeLoadFromFile,
  fakeLoadFromUrl,
  fixtureFile,
  fixtureTruth,
  installCanvasStub,
  loadLog,
  resetLoadLog,
} from './testing/appHarness';

vi.mock('./image/loadImage', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./image/loadImage')>();
  const h = await import('./testing/appHarness');
  return { ...actual, loadImageFromUrl: h.fakeLoadFromUrl, loadImageFromFile: h.fakeLoadFromFile };
});

beforeAll(installCanvasStub);
beforeEach(() => {
  resetLoadLog();
  window.location.hash = '';
});
afterEach(cleanup);

// Keep the imports the mock factory needs from being flagged as unused.
void fakeLoadFromFile;
void fakeLoadFromUrl;

const ORIGINAL_BTN = /Original card/;
const CORRECTED_BTN = /Corrected card/;

function cardButton(name: RegExp): HTMLElement {
  return screen.getByRole('button', { name });
}

async function openCard(user: ReturnType<typeof userEvent.setup>, name: RegExp): Promise<void> {
  await user.click(cardButton(name));
  await screen.findByRole('heading', { name: 'Mark the card corners' });
}

function photo(): HTMLElement {
  return screen.getByRole('application');
}

function press(key: string, shiftKey = false, el: HTMLElement = photo()): void {
  fireEvent.keyDown(el, { key, shiftKey });
}

function placeAt(rawTarget: { x: number; y: number }): void {
  // The keyboard moves whole pixels, so aim at the nearest pixel of the (fractional) ground-truth corner.
  const target = { x: Math.round(rawTarget.x), y: Math.round(rawTarget.y) };
  const el = photo(); // looked up once: getByRole is slow
  for (let guard = 0; guard < 400; guard++) {
    const p = activePoint(el);
    const dx = target.x - p.x;
    const dy = target.y - p.y;
    if (dx === 0 && dy === 0) break;
    if (dx !== 0) press(dx > 0 ? 'ArrowRight' : 'ArrowLeft', Math.abs(dx) >= 10, el);
    else press(dy > 0 ? 'ArrowDown' : 'ArrowUp', Math.abs(dy) >= 10, el);
  }
  press('Enter', false, el);
}

/** Places corners in the given order of ground-truth indices (0 = TL, 1 = TR, 2 = BR, 3 = BL). */
function placeCorners(stem: 'sample-card' | 'corrected-card', order: readonly number[]): void {
  const truth = fixtureTruth(stem);
  for (const i of order) placeAt(truth.corners[i]!);
}

function overlayTexts(): string[] {
  const canvases = document.querySelectorAll<HTMLCanvasElement>('.gic-photo canvas');
  return contextOf(canvases[1]!).texts;
}

function readButton(): HTMLButtonElement {
  return screen.getByRole('button', { name: 'Read card' }) as HTMLButtonElement;
}

function programSteps(): string[] {
  return within(screen.getByRole('list', { name: 'Decoded program, in order' }))
    .getAllByRole('listitem')
    .map((li) => li.textContent ?? '');
}

async function readCard(user: ReturnType<typeof userEvent.setup>): Promise<void> {
  await user.click(readButton());
  await screen.findByRole('heading', { name: 'Ghost in the Cards: results' });
}

// This flow places 12 corners by keyboard and reads three times. Under full-suite load it took 4.4 to 5.1 s before
// task 10.16 and timed out at the 5 s default in one of two runs. Task 10.16 runs findMarkers on every tapped read
// (Requirement 4.23), which adds about 0.5 s (2.9 s alone, 4.9 to 5.4 s under load). Hence the explicit timeout.
const LONG_FLOW_TIMEOUT_MS = 15_000;

describe('home: sample cards', () => {
  it('guides a misaligned corrected sample back to the markers and compares only successful reads', { timeout: LONG_FLOW_TIMEOUT_MS }, async () => {
    const user = userEvent.setup();
    render(<App />);
    await openCard(user, ORIGINAL_BTN);
    placeCorners('sample-card', [0, 1, 2, 3]);
    await readCard(user);
    await user.click(screen.getByRole('button', { name: 'Try the corrected card' }));
    await screen.findByRole('application');
    for (let corner = 0; corner < 4; corner++) press('Enter');
    await readCard(user);
    expect(screen.getByRole('heading', { name: 'Check the four corner markers' })).toBeTruthy();
    expect(screen.queryByText(/from the previous card/i)).toBeNull();
    expect(screen.queryByRole('heading', { name: 'Needs attention' })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Re-tap corners' }));
    placeCorners('corrected-card', [0, 1, 2, 3]);
    await readCard(user);
    expect(programSteps()).toEqual(['1 Forward', '2 Turn Right', '3 Forward']);
    expect(screen.getByText(/Changed from the previous card/).textContent).toContain('row 2');
  });
  it('opens the original card by click and shows its name', async () => {
    const user = userEvent.setup();
    render(<App />);
    await openCard(user, ORIGINAL_BTN);
    expect(loadLog).toHaveLength(1);
    expect(loadLog[0]).toMatch(/demo\/sample-card\.png$/);
    expect(screen.getByText(/Opened:/).textContent).toContain('Original card — Forward, Repeat Previous, Forward');
  });

  it('opens the corrected card by click and shows its name', async () => {
    const user = userEvent.setup();
    render(<App />);
    await openCard(user, CORRECTED_BTN);
    expect(loadLog[0]).toMatch(/demo\/corrected-card\.png$/);
    expect(screen.getByText(/Opened:/).textContent).toContain('Corrected card — Forward, Turn Right, Forward');
  });

  it.each([
    ['Original card', ORIGINAL_BTN, /sample-card\.png$/],
    ['Corrected card', CORRECTED_BTN, /corrected-card\.png$/],
  ])('opens the %s with the Enter key', async (_name, button, url) => {
    const user = userEvent.setup();
    render(<App />);
    cardButton(button).focus();
    await user.keyboard('{Enter}');
    await screen.findByRole('heading', { name: 'Mark the card corners' });
    expect(loadLog).toHaveLength(1);
    expect(loadLog[0]).toMatch(url);
  });

  it('opens a card with the Space key', async () => {
    const user = userEvent.setup();
    render(<App />);
    cardButton(CORRECTED_BTN).focus();
    await user.keyboard(' ');
    await screen.findByRole('heading', { name: 'Mark the card corners' });
    expect(loadLog[0]).toMatch(/corrected-card\.png$/);
  });

  it('offers both cards again after going back to the card choice', async () => {
    const user = userEvent.setup();
    render(<App />);
    await openCard(user, ORIGINAL_BTN);
    await user.click(screen.getByRole('button', { name: 'Back to card choice' }));
    expect(cardButton(ORIGINAL_BTN)).toBeTruthy();
    expect(cardButton(CORRECTED_BTN)).toBeTruthy();
    expect(screen.queryByText(/Opened:/)).toBeNull();
    await openCard(user, CORRECTED_BTN);
    expect(screen.getByText(/Opened:/).textContent).toContain('Corrected card');
  });
});

describe('corner flow to results', () => {
  it('reads both photos using detected markers and compares row 2', async () => {
    const user = userEvent.setup();
    render(<App />);
    await openCard(user, ORIGINAL_BTN);
    await user.click(cardButton(/Find markers and read card/));
    expect(programSteps()).toEqual(['1 Forward', '2 Repeat Previous', '3 Forward']);
    await user.click(cardButton(/Try the corrected card/));
    await user.click(await screen.findByRole('button', { name: 'Find markers and read card' }));
    expect(programSteps()).toEqual(['1 Forward', '2 Turn Right', '3 Forward']);
    expect(screen.getByText(/Changed from the previous card/).textContent).toContain('row 2');
  });

  it('recovers from four taps around the corrected answer grid', async () => {
    const user = userEvent.setup();
    render(<App />);
    await openCard(user, CORRECTED_BTN);
    for (const [x, y] of [[310, 460], [942, 390], [992, 880], [370, 956]] as const) placeAt({ x, y });
    await readCard(user);
    expect(programSteps()).toEqual(['1 Forward', '2 Turn Right', '3 Forward']);
    expect(screen.getByText(/Your taps outlined the answer boxes/)).toBeTruthy();
  });
  it('places four distinct corners by keyboard, reads the card, and shows the correct program', async () => {
    const user = userEvent.setup();
    render(<App />);
    await openCard(user, ORIGINAL_BTN);
    expect(readButton().disabled).toBe(true);
    placeCorners('sample-card', [0, 1, 2, 3]);
    expect(readButton().disabled).toBe(false);
    await readCard(user);
    expect(programSteps()).toEqual(['1 Forward', '2 Repeat Previous', '3 Forward']);
    expect(screen.getByText(/Showing:/).textContent).toContain('Original card');
  });

  it('undoes one corner, replaces it, presses Read card, and reaches results', async () => {
    const user = userEvent.setup();
    render(<App />);
    await openCard(user, ORIGINAL_BTN);
    placeCorners('sample-card', [0, 1, 2, 3]);
    await user.click(screen.getByRole('button', { name: 'Undo last corner' }));
    expect(readButton().disabled).toBe(true);
    placeCorners('sample-card', [3]);
    await readCard(user);
    expect(programSteps()).toEqual(['1 Forward', '2 Repeat Previous', '3 Forward']);
  });

  it('switching from the original to the corrected card changes only row 2', async () => {
    const user = userEvent.setup();
    render(<App />);
    await openCard(user, ORIGINAL_BTN);
    placeCorners('sample-card', [0, 1, 2, 3]);
    await readCard(user);
    await user.click(screen.getByRole('button', { name: 'Try the corrected card' }));
    await screen.findByRole('heading', { name: 'Mark the card corners' });
    expect(screen.getByText(/Opened:/).textContent).toContain('Corrected card');
    placeCorners('corrected-card', [0, 1, 2, 3]);
    await readCard(user);
    expect(programSteps()).toEqual(['1 Forward', '2 Turn Right', '3 Forward']);
    expect(screen.getByText(/Changed from the previous card/).textContent).toBe(
      'Changed from the previous card: row 2 (Repeat Previous → Turn Right)',
    );
    expect(screen.getByText(/Showing:/).textContent).toContain('Corrected card');
  });
});

describe('wrong starting corner', () => {
  async function toWrongStart(user: ReturnType<typeof userEvent.setup>): Promise<void> {
    render(<App />);
    await openCard(user, ORIGINAL_BTN);
    placeCorners('sample-card', [1, 2, 3, 0]); // started at the top-right corner
    await user.click(readButton());
    await screen.findByRole('alert');
  }

  it('shows the message, draws "Start here", and keeps the photo and all four corners', async () => {
    const user = userEvent.setup();
    await toWrongStart(user);
    expect(screen.getByRole('alert').textContent).toContain('wrong corner');
    expect(overlayTexts()).toContain('Start here');
    // Photo preserved: still on the corner screen, canvases mounted, four corners kept, Read card still available.
    expect(screen.getByRole('heading', { name: 'Mark the card corners' })).toBeTruthy();
    expect(document.querySelectorAll('.gic-photo canvas')).toHaveLength(2);
    expect(overlayTexts().filter((t) => /^[1-4]$/.test(t))).toEqual(['1', '2', '3', '4']);
    expect(readButton().disabled).toBe(false);
    expect(loadLog).toHaveLength(1); // the photo was not reloaded
  });

  it.each([
    ['Undo last corner', async (user: ReturnType<typeof userEvent.setup>) => user.click(screen.getByRole('button', { name: 'Undo last corner' }))],
    ['Start over', async (user: ReturnType<typeof userEvent.setup>) => user.click(screen.getByRole('button', { name: 'Start over' }))],
    ['Adjust (Corner 2 button)', async (user: ReturnType<typeof userEvent.setup>) => user.click(screen.getByRole('button', { name: 'Corner 2' }))],
    ['Adjust (key 3)', async () => press('3')],
  ])('clears the error and "Start here" on retry by %s', async (_name, retry) => {
    const user = userEvent.setup();
    await toWrongStart(user);
    await act(async () => {
      await retry(user);
    });
    expect(screen.queryByRole('alert')).toBeNull();
    expect(overlayTexts()).not.toContain('Start here');
  });

  it('clears the error when a new corner is placed after Undo, and the retry can then succeed', async () => {
    const user = userEvent.setup();
    await toWrongStart(user);
    await user.click(screen.getByRole('button', { name: 'Start over' }));
    expect(screen.queryByRole('alert')).toBeNull();
    placeCorners('sample-card', [0, 1, 2, 3]);
    expect(screen.queryByRole('alert')).toBeNull();
    expect(overlayTexts()).not.toContain('Start here');
    await readCard(user);
    expect(programSteps()).toEqual(['1 Forward', '2 Repeat Previous', '3 Forward']);
  });
});

describe('file picker', () => {
  function fileInput(): HTMLInputElement {
    return document.querySelector<HTMLInputElement>('input[type="file"]')!;
  }

  it('compares consecutive photos even when the camera gives both files the same name', async () => {
    const user = userEvent.setup();
    render(<App />);
    for (const stem of ['sample-card', 'corrected-card'] as const) {
      await user.upload(fileInput(), fixtureFile(stem, 'scan.png'));
      await screen.findByRole('heading', { name: 'Mark the card corners' });
      placeCorners(stem, [0, 1, 2, 3]);
      await readCard(user);
    }
    expect(screen.getByText(/Changed from the previous card/).textContent).toContain('row 2');
    expect(programSteps()).toEqual(['1 Forward', '2 Turn Right', '3 Forward']);
  });

  it('uploads a valid image, shows its name, and reaches the corner screen', async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.upload(fileInput(), fixtureFile('sample-card', 'my-card.png'));
    await screen.findByRole('heading', { name: 'Mark the card corners' });
    expect(screen.getByText(/Opened:/).textContent).toContain('Your photo: my-card.png');
    expect(loadLog).toEqual(['file:my-card.png']);
  });

  it('keeps the home screen and shows no error when the picker is cancelled (change event with no files)', () => {
    render(<App />);
    fireEvent.change(fileInput(), { target: { files: [] } });
    expect(screen.getByRole('heading', { name: 'Ghost in the Cards' })).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(loadLog).toHaveLength(0);
  });

  it('keeps the corner screen, the placed corners, and shows no error when the picker is cancelled there', async () => {
    const user = userEvent.setup();
    render(<App />);
    await openCard(user, ORIGINAL_BTN);
    placeCorners('sample-card', [0, 1]);
    fireEvent.change(fileInput(), { target: { files: [] } });
    expect(screen.getByRole('heading', { name: 'Mark the card corners' })).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByRole('status').textContent).toContain('3 of 4');
    expect(loadLog).toHaveLength(1);
  });

  it('loads again when the same file is chosen twice, because the input value is reset after each choice', async () => {
    const user = userEvent.setup();
    render(<App />);
    const file = fixtureFile('sample-card', 'same.png');
    await user.upload(fileInput(), file);
    await screen.findByRole('heading', { name: 'Mark the card corners' });
    // A browser fires no change event for the same file unless the value was cleared. The app clears it.
    expect(fileInput().value).toBe('');
    expect(fileInput().files).toHaveLength(0);
    await user.click(screen.getByRole('button', { name: 'Back to card choice' }));
    await user.upload(fileInput(), file);
    await screen.findByRole('heading', { name: 'Mark the card corners' });
    expect(loadLog).toEqual(['file:same.png', 'file:same.png']);
    expect(fileInput().value).toBe('');
  });

  it('shows a plain-language error on the home screen for an undecodable file, with both cards still offered', async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.upload(fileInput(), new File([new Uint8Array([1, 2, 3, 4])], 'broken.png', { type: 'image/png' }));
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('could not be opened');
    expect(cardButton(ORIGINAL_BTN)).toBeTruthy();
    expect(cardButton(CORRECTED_BTN)).toBeTruthy();
    await waitFor(() => expect(screen.queryByText(/Opening/)).toBeNull());
  });
});
