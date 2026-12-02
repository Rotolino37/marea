# Changelog

## [Unreleased]

- The guided tour appears only once, never again after updates.
- Settings: choose whether to receive beta versions.
- Overview chart: smooth area, angular area or candlesticks (open, high, low, close per period).
- Composition: thinner ring on a full circle track, symbol and name in the legend; composition and result breakdown now use the full width, the breakdown in two columns with the total of costs and taxes paid.
- Plan: assumption fields stay aligned when a label wraps; refresh icon centred in the sidebar.

## [2026.12.1-beta.2] - 2026-12-02

- Automatic recognition of securities: each name in the statement is looked up by ISIN and name and checked against your purchase prices on every candidate exchange; confirm one or all.
- Stocks: Borsa Italiana equity pages, stock splits applied to quantities, stock or ETF label on each security.
- Plan: FIRE planner, savings-plan and goal calculators prefilled from your portfolio, with three scenarios, pensions, one-off income, inflation and tax; saved scenarios.
- "If you had invested in…": your own cash flows replayed into six model portfolios (MSCI World, FTSE All-World, S&P 500, World 88/12, 60/40, 80/20 with gold).
- Composition as donut or bar with an animated transition, plus contribution to gain, fund currency exposure, type split and largest holding.
- Local, read-only MCP connector (`marea --mcp`) for AI assistants, with one-click setup for Claude Desktop.
- Guided tour: smoother transitions, no flicker between steps, new step for Plan.
- Fixed alignment of the sidebar tools and of the Settings controls.

## [2026.12.1-beta.1] - 2026-12-02

First beta.

- Import bank and broker statements (Excel, CSV): Fineco, DEGIRO, Scalable Capital, Trade Republic, Revolut, Directa and any file with date, description and amount. Already imported transactions are skipped; ambiguous rows are confirmed by you and remembered.
- Prices from the exchange of purchase (Borsa Italiana by ISIN) with Yahoo Finance as fallback, for every major market.
- Market open/closed status from each exchange's hours and holidays.
- Overview with value vs. paid-in chart, gain view, positions, allocation and result breakdown; EUR/USD display.
- Security page with area, line, candlestick and OHLC bar charts, periods from 1 day to max, your average price and trades on the chart, returns by period and by calendar year.
- Printable report, estimated tax on unrealised gains (rate configurable).
- Five languages (Italian, English, French, German, Spanish), following the system language by default.
- One-time guided tour; automatic update check with one-click install on Windows.
