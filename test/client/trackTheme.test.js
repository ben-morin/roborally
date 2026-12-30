// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const root = document.documentElement;
let device;
let meta;
let trackTheme;
let setAppearance;
let previewAppearance;

beforeEach(async () => {
  device = { matches: false, addEventListener: vi.fn() };
  window.matchMedia = vi.fn(() => device);
  localStorage.clear();
  meta = document.head.appendChild(document.createElement('meta'));
  meta.name = 'color-scheme';
  // The choice is the module's own, so each test loads it afresh.
  vi.resetModules();
  ({ trackTheme, setAppearance, previewAppearance } =
    await import('../../client/helper/trackTheme.ts'));
});
afterEach(() => {
  vi.restoreAllMocks();
  delete window.matchMedia;
  delete root.dataset.theme;
  meta.remove();
});

const deviceTurns = (dark) => {
  device.matches = dark;
  device.addEventListener.mock.calls.forEach(([, changed]) => changed());
};

// [the copy in this browser, is the device dark, the look]
const PICKS = [
  [null, true, 'dark'],
  [null, false, 'light'],
  ['auto', true, 'dark'],
  ['blue', false, 'light'],
  ['dark', false, 'dark'],
  ['light', true, 'light'],
];

// The script in the head has no imports, so nothing but this keeps the two the same.
const html = readFileSync('client/main.html', 'utf8');
const script = html.match(/<script>([\s\S]*?)<\/script>/)[1];

describe.each([
  ['trackTheme', () => trackTheme()],
  ['the script in the head', () => new Function(script)()],
])('%s', (_name, run) => {
  it.each(PICKS)('with %s kept and a dark device %s, is %s', (kept, dark, theme) => {
    if (kept) localStorage.setItem('appearance', kept);
    device.matches = dark;
    run();
    expect(root.dataset.theme).toBe(theme);
    expect(meta.content).toBe(theme === 'dark' ? 'dark' : 'light only');
  });

  it('follows the device in a browser that blocks storage', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    device.matches = true;
    run();
    expect(root.dataset.theme).toBe('dark');
  });
});

describe('after the start', () => {
  it('follows the device only while the choice is auto', () => {
    trackTheme();
    deviceTurns(true);
    expect(root.dataset.theme).toBe('dark');

    setAppearance('light');
    expect(root.dataset.theme).toBe('light');
    expect(meta.content).toBe('light only');
    expect(localStorage.getItem('appearance')).toBe('light');
    deviceTurns(false);
    deviceTurns(true);
    expect(root.dataset.theme).toBe('light');

    setAppearance('auto');
    expect(root.dataset.theme).toBe('dark');
  });

  it('shows a preview without keeping it, and goes back', () => {
    localStorage.setItem('appearance', 'light');
    trackTheme();
    previewAppearance('dark');
    expect(root.dataset.theme).toBe('dark');
    expect(localStorage.getItem('appearance')).toBe('light');
    previewAppearance('auto');
    expect(root.dataset.theme).toBe('light');
    deviceTurns(true);
    expect(root.dataset.theme).toBe('dark');
    previewAppearance(null);
    expect(root.dataset.theme).toBe('light');
  });

  it('follows a choice made in another window', () => {
    trackTheme();
    localStorage.setItem('appearance', 'dark');
    window.dispatchEvent(new StorageEvent('storage', { key: 'appearance' }));
    expect(root.dataset.theme).toBe('dark');
  });
});
