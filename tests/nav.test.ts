import { describe, expect, it } from 'vitest';
import { moveNav, NAV_IDS, parseNav, toggleNav } from '../src/lib/core/nav';

describe('menu laterale', () => {
  it('ordine predefinito e valori non validi', () => {
    expect(parseNav(null).order).toEqual([...NAV_IDS]);
    expect(parseNav('{rotto').order).toEqual([...NAV_IDS]);
    const p = parseNav(JSON.stringify({ order: ['news', 'import', 'news', 'overview'], hidden: ['overview', 'watchlist', 'xyz'] }));
    expect(p.order.slice(0, 2)).toEqual(['news', 'overview']);
    expect(p.order).toHaveLength(NAV_IDS.length);
    expect(p.hidden).toEqual(['watchlist']);
  });
  it('una nuova sezione entra al suo posto', () => {
    const old = ['report', 'overview', 'markets', 'news', 'watchlist', 'movements', 'instruments', 'plan'];
    expect(parseNav(JSON.stringify({ order: old })).order).toEqual(['analysis', 'report', 'overview', 'markets', 'news', 'watchlist', 'movements', 'instruments', 'plan']);
  });
  it('sposta e nasconde, ma non la panoramica', () => {
    const p = parseNav(null);
    expect(moveNav(p, 'markets', -1).order.slice(0, 2)).toEqual(['markets', 'overview']);
    expect(moveNav(p, 'overview', -1)).toBe(p);
    expect(toggleNav(p, 'overview').hidden).toEqual([]);
    expect(toggleNav(toggleNav(p, 'news'), 'news').hidden).toEqual([]);
  });
});
