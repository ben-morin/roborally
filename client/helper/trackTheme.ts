// The dark or light look: the account's choice, or as the phone or computer has it. The choice
// is copied into this browser, for the script in client/main.html, which picks the look before
// the page is drawn; keep the two the same.
import { appearanceFor } from '../../both/appearance.ts';
import type { Appearance } from '../../both/appearance.ts';

const KEY = 'appearance';
const DARK = '(prefers-color-scheme: dark)';

// A browser that blocks storage throws on the first touch; the choice then lasts for the page.
function readCopy(): Appearance {
  try {
    return appearanceFor(localStorage.getItem(KEY));
  } catch {
    return 'auto';
  }
}

let chosen: Appearance = 'auto';
// What the open profile form has picked and not saved; it wins while it is there.
let preview: Appearance | null = null;

function apply() {
  const look = preview ?? chosen;
  const dark = look === 'auto' ? window.matchMedia(DARK).matches : look === 'dark';
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  document
    .querySelector('meta[name="color-scheme"]')
    ?.setAttribute('content', dark ? 'dark' : 'light only');
}

export function trackTheme() {
  chosen = readCopy();
  apply();
  window.matchMedia(DARK).addEventListener('change', apply);
  // Another tab, or the chat's own window, which does not read the account's choice itself.
  window.addEventListener('storage', (event) => {
    if (event.key !== KEY) return;
    chosen = readCopy();
    apply();
  });
}

/** Shows a look without keeping it; `null` goes back to the kept one. */
export function previewAppearance(appearance: Appearance | null) {
  preview = appearance;
  apply();
}

export function setAppearance(appearance: Appearance) {
  if (appearance === chosen) return;
  chosen = appearance;
  apply();
  try {
    localStorage.setItem(KEY, appearance);
  } catch {
    // Not kept, still applied.
  }
}
