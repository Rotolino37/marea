import { tk } from '../i18n/index.svelte';
import type { NavId } from '../core/nav';

export const NAV_ITEMS: Record<NavId, { id: NavId; label: string; icon: string }> = {
  overview: { id: 'overview', label: tk('Panoramica'), icon: 'home' },
  markets: { id: 'markets', label: tk('Mercati'), icon: 'globe' },
  news: { id: 'news', label: tk('Notizie'), icon: 'news' },
  watchlist: { id: 'watchlist', label: tk('Watchlist'), icon: 'star' },
  movements: { id: 'movements', label: tk('Movimenti'), icon: 'list' },
  instruments: { id: 'instruments', label: tk('Strumenti'), icon: 'link' },
  plan: { id: 'plan', label: tk('Pianifica'), icon: 'plan' },
  analysis: { id: 'analysis', label: tk('Analisi'), icon: 'analysis' },
  report: { id: 'report', label: tk('Report'), icon: 'report' },
};
