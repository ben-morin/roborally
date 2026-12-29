// @vitest-environment jsdom
// The shared tab strip, with a panel for each tab. Its two page callers share one panel and are
// tested with their pages.
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { PillTabs } from '../../client/views/layout/PillTabs.tsx';

afterEach(cleanup);

const TABS = ['one', 'two', 'three'].map((id) => ({ id, label: id, controls: `panel-${id}` }));

function Strip() {
  const [active, setActive] = useState('one');
  return <PillTabs label="Demo" tabs={TABS} active={active} onPick={setActive} idPrefix="demo" />;
}

const tab = (name: string) => screen.getByRole('tab', { name });

/** The one tab that is selected and in the Tab order. */
function expectOnly(name: string) {
  for (const { id } of TABS) {
    expect(tab(id)).toHaveAttribute('aria-selected', String(id === name));
    expect(tab(id)).toHaveAttribute('tabindex', id === name ? '0' : '-1');
  }
}

describe('PillTabs', () => {
  it('names the list, and gives each tab its own id and panel', () => {
    render(<Strip />);

    expect(screen.getByRole('tablist', { name: 'Demo' })).toBeVisible();
    for (const { id } of TABS) {
      expect(tab(id)).toHaveAttribute('id', `demo-${id}`);
      expect(tab(id)).toHaveAttribute('aria-controls', `panel-${id}`);
    }
    expectOnly('one');
  });

  it('picks a tab on a click', async () => {
    render(<Strip />);

    await userEvent.click(tab('two'));

    expectOnly('two');
  });

  it('moves the choice and the focus with the arrows, wrapping at both ends', async () => {
    render(<Strip />);
    tab('one').focus();

    await userEvent.keyboard('{ArrowLeft}');
    expectOnly('three');
    expect(tab('three')).toHaveFocus();

    await userEvent.keyboard('{ArrowRight}');
    expectOnly('one');
    expect(tab('one')).toHaveFocus();

    await userEvent.keyboard('{ArrowRight}');
    expectOnly('two');
    expect(tab('two')).toHaveFocus();
  });
});
