// @vitest-environment jsdom
// How much of the footer the board page's right column leaves room for.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { trackFooter } from '../../client/helper/trackFooter.ts';

afterEach(() => {
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

describe('trackFooter', () => {
  it('keeps the height of the footer in view on the page, until it is let go', () => {
    const page = document.body.appendChild(document.createElement('div'));
    const footer = document.body.appendChild(document.createElement('footer'));
    let top = window.innerHeight + 500;
    vi.spyOn(footer, 'getBoundingClientRect').mockImplementation(() => ({ top, height: 40 }));
    const foot = () => page.style.getPropertyValue('--foot');
    const scrollTo = (to) => {
      top = to;
      window.dispatchEvent(new Event('scroll'));
    };

    const stop = trackFooter(page);
    expect(foot()).toBe('0px');
    scrollTo(window.innerHeight - 15);
    expect(foot()).toBe('15px');
    // Never more than the footer has.
    scrollTo(window.innerHeight - 60);
    expect(foot()).toBe('40px');

    stop();
    scrollTo(window.innerHeight + 500);
    expect(foot()).toBe('40px');
  });
});
