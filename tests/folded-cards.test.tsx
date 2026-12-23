import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../src/App';
import { createFeedFetch } from './helpers/feeds';

const toggle = (id: string) => screen.getByTestId(`corridor-toggle-${id}`);
const openPasses = () =>
  ['i80', 'us50', 'sr88', 'sr89'].filter((id) => toggle(id).getAttribute('aria-expanded') === 'true');

async function start(resort?: string) {
  if (resort) window.localStorage.setItem('r2t_resort_v1', JSON.stringify(resort));
  render(<App />);
  await waitFor(() => expect(screen.getByTestId('feed-health-pill')).toHaveTextContent('LIVE'));
}

/** jsdom applies no CSS, so look for the class that hides things on phones. */
const hiddenOnPhones = (el: HTMLElement) => el.closest('.max-lg\\:hidden') !== null;

beforeEach(() => {
  window.localStorage.clear();
  vi.stubGlobal('fetch', createFeedFetch());
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('Pass cards on phones', () => {
  it('open only the pass on the suggested route', async () => {
    await start('kirkwood');
    expect(openPasses()).toEqual(['sr88']);
    // The GPS trap warning is part of that card
    expect(hiddenOnPhones(screen.getByTestId('winter-warning-sr88'))).toBe(false);
    expect(hiddenOnPhones(screen.getByTestId('winter-warning-sr89'))).toBe(true);
  });

  it('keep the chain level, verdict and drive time in view when closed', async () => {
    await start();
    expect(openPasses()).toEqual([]);
    const card = screen.getByTestId('corridor-card-i80');
    const shown = [...card.querySelectorAll<HTMLElement>('span')]
      .filter((el) => !hiddenOnPhones(el))
      .map((el) => el.textContent);
    expect(shown).toContain('R-0 CLEAR');
    expect(shown).toContain('GO');
    expect(shown.some((text) => /^\d+h( \d+m)?$/.test(text ?? ''))).toBe(true);
    expect(hiddenOnPhones(screen.getByTestId('waze-link-i80'))).toBe(true);
  });

  it('open and close by tapping, and start over for a new resort', async () => {
    await start('palisades');
    expect(openPasses()).toEqual(['i80']);
    fireEvent.click(toggle('us50'));
    fireEvent.click(toggle('i80'));
    expect(openPasses()).toEqual(['us50']);

    fireEvent.change(screen.getByTestId('resort-picker'), { target: { value: 'kirkwood' } });
    expect(openPasses()).toEqual(['sr88']);
  });

  it('open from the pass overview, before scrolling there', async () => {
    await start();
    let openWhenScrolled: string[] = [];
    vi.spyOn(Element.prototype, 'scrollIntoView').mockImplementation(() => {
      openWhenScrolled = openPasses();
    });
    fireEvent.click(screen.getByTestId('pass-overview-sr89'));
    expect(openWhenScrolled).toEqual(['sr89']);
  });
});
