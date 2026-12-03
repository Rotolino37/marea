// Scheda strumento: lettura dei moduli di Yahoo, anche incompleti.
import { describe, expect, it } from 'vitest';
import { parseDetail } from '../src/lib/market/detail';

describe('parseDetail', () => {
  it('azione con analisti e variazione calcolata dal prezzo', () => {
    const d = parseDetail('AAPL', {
      price: { longName: 'Apple Inc.', quoteType: 'EQUITY', currency: 'USD', regularMarketPrice: { raw: 102 }, regularMarketChange: { raw: 2 }, regularMarketChangePercent: { raw: 0.02 } },
      summaryDetail: { trailingPE: { raw: 30 }, dividendYield: { raw: 0.005 }, fiftyTwoWeekLow: { raw: 80 }, fiftyTwoWeekHigh: { raw: 120 } },
      financialData: { recommendationKey: 'buy', targetMeanPrice: { raw: 115 }, numberOfAnalystOpinions: { raw: 40 } },
      recommendationTrend: { trend: [{ period: '0m', strongBuy: 10, buy: 20, hold: 8, sell: 1, strongSell: 1 }] },
      upgradeDowngradeHistory: { history: Array.from({ length: 12 }, (_, i) => ({ epochGradeDate: 1_700_000_000 - i, firm: 'F' + i, action: 'up', toGrade: 'Buy', fromGrade: 'Hold' })) },
    });
    expect(d.name).toBe('Apple Inc.');
    expect(d.changePct).toBeCloseTo(2, 5);
    expect(d.stats.pe).toBe(30);
    expect(d.analyst.trend?.buy).toBe(20);
    expect(d.analyst.changes).toHaveLength(8);
  });

  it('ETF: costi e composizione; moduli mancanti senza errori', () => {
    const d = parseDetail('SWDA.MI', {
      price: { shortName: 'iShares Core MSCI World', quoteType: 'ETF', currency: 'EUR', regularMarketPrice: { raw: 100 } },
      fundProfile: { feesExpensesInvestment: { annualReportExpenseRatio: { raw: 0.002 } } },
      topHoldings: { holdings: [{ symbol: 'NVDA', holdingName: 'NVIDIA', holdingPercent: { raw: 0.05 } }], sectorWeightings: [{ technology: { raw: 0.27 } }, { utilities: { raw: 0 } }] },
    });
    expect(d.type).toBe('ETF');
    expect(d.stats.expenseRatio).toBe(0.002);
    expect(d.holdings[0]).toMatchObject({ symbol: 'NVDA', pct: 5 });
    expect(d.sectors).toEqual([{ name: 'technology', pct: 27 }]);
    expect(d.changePct).toBeNull();
    expect(d.analyst.trend).toBeNull();
  });
});
