import { describe, expect, it } from 'vitest';
import { bands, move, parseLayout, type Layout } from '../src/lib/core/layout';

const DEF: Layout = { ratio: 0.52, widgets: [{ id: 'chart', slot: 'left' }, { id: 'fire', slot: 'left' }, { id: 'positions', slot: 'right' }, { id: 'breakdown', slot: 'right' }] };

describe('layout', () => {
  it('colonne indipendenti fino a una scheda a tutta larghezza', () => {
    const l = parseLayout(JSON.stringify({ widgets: [{ id: 'chart', slot: 'full' }, { id: 'fire', slot: 'left' }, { id: 'positions', slot: 'right' }, { id: 'breakdown', slot: 'right', hidden: true }] }), DEF);
    expect(bands(l)).toEqual([{ full: 'chart', left: [], right: [] }, { left: ['fire'], right: ['positions'] }]);
  });
  it('ignora schede sconosciute, aggiunge le nuove, limita la proporzione', () => {
    const l = parseLayout(JSON.stringify({ ratio: 0.95, widgets: [{ id: 'old', slot: 'left' }, { id: 'positions', slot: 'left' }] }), DEF);
    expect(l.widgets.map((w) => w.id)).toEqual(['positions', 'chart', 'fire', 'breakdown']);
    expect(l.ratio).toBe(0.52);
    expect(parseLayout('non json', DEF)).toEqual({ ...DEF, chartHeight: undefined });
  });
  it('sposta una scheda', () => {
    expect(move(DEF, 'fire', -1).widgets[0].id).toBe('fire');
    expect(move(DEF, 'chart', -1)).toBe(DEF);
  });
});
