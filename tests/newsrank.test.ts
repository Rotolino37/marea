import { describe, expect, it } from 'vitest';
import { rankNews, termsFor, themesFor, type Story, type Subject } from '../src/lib/core/newsrank';

const now = Date.parse('2026-12-30T12:00:00Z');
const st = (id: string, title: string, h: number, sourceId = 'reuters', summary = ''): Story => ({ id, title, link: `https://x/${id}`, source: sourceId, sourceId, lang: 'en', date: now - h * 3600_000, summary });
const subj: Subject[] = [
  { key: 'NVDA', label: 'NVIDIA', weight: 0.05, terms: termsFor('NVIDIA Corp', 'NVDA'), themes: [], kind: 'holding' },
  { key: 'XMME.MI', label: 'MSCI Emerging Markets', weight: 0.4, terms: [], themes: themesFor('Xtrackers MSCI Emerging Markets UCITS ETF 1C'), kind: 'position' },
];

describe('notizie', () => {
  const list = [
    st('1', 'Local football club wins derby', 1), st('2', 'Nvidia shares jump after record data center sales', 5), st('3', 'Nvidia shares jump after record data center revenue', 4, 'cnbc'),
    st('4', 'China stimulus lifts emerging markets', 3), st('5', 'Nvidia unveils chip', 200),
  ];
  it('ordina per attinenza al portafoglio, unisce i doppioni e scarta le vecchie', () => {
    const r = rankNews(list, subj, { now, onlyRelevant: true });
    expect(r.map((x) => x.story.id).sort()).toEqual(expect.arrayContaining(['4']));
    expect(r).toHaveLength(2);
    const nv = r.find((x) => x.hits.some((h) => h.key === 'NVDA'))!;
    expect(nv.others).toHaveLength(1);
    expect(nv.tone).toBeGreaterThan(0);
  });
  it('la domanda dell’utente alza le notizie corrispondenti', () => {
    expect(rankNews(list, [], { now, query: 'football derby' })[0].story.id).toBe('1');
  });
  it('i nomi comuni non generano corrispondenze deboli', () => {
    expect(termsFor('Block Inc', 'XYZ')).toEqual(['block']);
    expect(termsFor('General Motors', 'GM')).toEqual(['general motors']);
    expect(themesFor('iShares Core MSCI World UCITS ETF')).toContain('world');
  });
});
