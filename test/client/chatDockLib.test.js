// How tall the board page's floating chat may be, and where its own window opens.
import { describe, expect, it } from 'vitest';
import { chatHeightFor, chatWindowPlace } from '../../client/lib/chatDock.ts';

const at = (right, bottom) => chatHeightFor({ left: 1100, bottom: 748, own: { right, bottom } });

describe('chatHeightFor', () => {
  it('is the full height beside the own cards, whatever their height', () => {
    expect(at(1100, 700)).toBe(480);
  });

  it('stops 12px under the own cards when it stands over them', () => {
    expect(at(1400, 400)).toBe(336);
  });

  it('never passes the full height, nor goes under the smallest', () => {
    expect(at(1400, 100)).toBe(480);
    expect(at(1400, 700)).toBe(200);
  });
});

describe('chatWindowPlace', () => {
  const screen = { left: 0, top: 25, width: 1920, height: 1055 };
  const page = { left: 100, top: 25, outerWidth: 1500, outerHeight: 1000, innerWidth: 1500 };

  it("stands over the button, its right edge on the button's", () => {
    // Right: 100 + 1500 - 20 - 400. Top: 25 + 1000 - 108 - 12 - 600 - 64.
    expect(chatWindowPlace({ page, screen })).toEqual({ left: 1180, top: 241 });
  });

  it('stays on the screen, a second one left of the first too', () => {
    const short = { ...page, outerHeight: 700 };
    expect(chatWindowPlace({ page: short, screen }).top).toBe(25);

    const left = { left: -1920, top: 0, width: 1920, height: 1080 };
    const there = { ...page, left: -1900 };
    expect(chatWindowPlace({ page: there, screen: left }).left).toBe(-820);
  });
});
