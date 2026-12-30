# Changelog

## [2026.12.1-beta.17] - 2026-12-30

- New interface.
  - Top bar with search (Ctrl+K: securities, sections, commands, guide), account, currency, refresh, hide amounts and theme. The side menu shows the trading session as a scale from open to close.
  - Overview: value, paid in, gain, estimated net and annual return next to the chart, positions in full width with every column. Returns and tax, and Compare, have their own tabs.
  - Security page: faster chart with 50 and 200-day averages, your trades and your average price.
  - Settings in tabs. Analysis, Markets and Plan use the same layout. Explanatory texts that repeated what the screen already says are gone.
  - New typeface (IBM Plex Sans), one accent colour, light and dark themes redrawn, checked from 320 to 1440 px.
- Guide inside the app, searchable, in five languages, with your own figures next to the explanations. The first-launch tour is shorter.
- Assistant (Ctrl+J). Without a key it answers from the guide and from figures computed on the device. With an API key it uses the model you choose: 14 services, any OpenAI-compatible endpoint, Ollama and LM Studio.
  - You decide what the model receives: nothing, percentages only (default) or full data.
  - Every question carries fixed working rules: time split before fitting any scaler, log returns and volatility instead of raw prices, comparison with the persistence model, sources for news, no invented figures. Code that breaks these rules is flagged under the answer.
  - On the server, requests pass through it to an allow-list of services; `MAREA_AI_HOSTS` adds your own.
- News: "For you" ranks the stories that touch your holdings, including the companies inside your ETFs, and merges duplicates across outlets. The same ranking feeds the assistant. Sources can be switched off and RSS feeds added in Settings.
- Analysis → Risk: volatility, maximum drawdown, typical bad day, correlations, share of risk against weight, and a walk-forward forecast test against "tomorrow equals today" with the likely range.
- Security recognition weighs more clues together (prices, ISIN, name, accumulating or distributing, currency hedging, exchange, currency, TER, volume, listing date) and shows a confidence figure with the clues for and against. Changing any field by hand restarts the search at once and fills in only the fields you have not touched, in the import, in "Link" and in "Add trade".
- Fixed calculations:
  - trades recorded before a stock split are converted to today's shares, and later transactions no longer affect the value of an earlier date;
  - positions in a currency without an exchange rate are left out instead of being counted as euros;
  - the money-weighted return includes withdrawals, and the savings plan estimates tax on the real cost of what you already own;
  - period returns start from the close before the period, and year to date from the last close of the previous year;
  - yearly costs include trading fees; the weights read through the AI connector are no longer multiplied by 100.
- Fixed imports: amounts with repeated thousands separators, impossible dates, files listed from newest to oldest, and a failed import no longer leaves partial data.
- Fixed markets: holidays moved to the next weekday in London, the reopening day after a holiday, price history missing for newly linked securities, news feeds with old character encodings, and thousands separators missing on four-digit amounts.
- Fixed on the server: the hourly DeepL limit was never applied. Fixed in the app: a backup file with an unexpected name could close Marea.

## [2026.12.1-beta.16] - 2026-12-03

- New Analysis section, after Plan in the side menu (it can be moved or hidden like the others).
  - Costs: fees and taxes actually paid, estimated annual cost (fund TER plus stamp duty) in euros and as a share of the portfolio, cost per fund over one and ten years, costs and income by year.
  - Simulate a sale: proceeds, cost basis, gain or loss, losses recovered, estimated tax and net amount, following Italian rules (ETF gains do not use carried-forward losses, stock gains do; a loss creates a credit valid for four years).
  - Rebalancing: from the target allocation, how many whole shares to buy with the cash to invest, fees included; optionally also sells overweight positions, with the estimated tax.
  - Exposure: countries, sectors and largest holdings across all ETFs, weighted by what you hold (justETF data, refreshed monthly), plus the overlap between each pair of funds.
  - Dividends: received by year and month, income of the last twelve months, estimated annual income and yield, upcoming payments estimated from each security's history.
- Weekly email for Docker and Proxmox servers. The admin sets the mail server (SMTP with TLS or STARTTLS) and can send a test; each user turns it on in Settings with address and weekday. The email shows the portfolio value, the change over the week, total gain, annual return, best and worst security of the week and every position, priced by the server with the latest closes. It reads well on phones and in every language of the app. While it is on, the app sends the server a portfolio summary to price; transactions stay encrypted.

## [2026.12.1-beta.15] - 2026-12-03

- Import, redesigned in five steps: File, Columns, Movements, Securities, Confirm. Nothing is saved before the final confirmation.
  - A recognized file skips the column mapping and shows a one-line summary (format, file, count, period) with the account and an "Edit columns" link.
  - Columns are grouped into When, How much, What, Security and Costs; each field shows the value from the first row, and missing required fields are highlighted.
  - Securities: one row per name in the file, recognized automatically before importing. For each one you can set the exchange (one for all, then per security), ticker, ISIN and TER; changing the exchange looks the ticker up again by ISIN (Borsa Italiana, justETF). Every trade can be opened to correct price and fees, with the day's market range next to it. A global "fee per trade" covers files whose amount includes fees. Values that do not match the market data or the source (ISIN, TER, price outside the day's range) turn yellow but are accepted. Securities not found can be searched inline or left to link later.
  - Confirm: what will be added, what is skipped, linked securities, and a cash reconciliation against the closing balance in the bank file (Fineco "Saldo Finale"). When they differ, an opening balance can be added.
- Manual trades: "Add trade" in Instruments and Movements. Search or pick a security, exchange, ticker, ISIN, TER, date, quantity, price and fees; the price is checked against the day's range and the ISIN and TER against Borsa Italiana or justETF (yellow warning, value accepted). Optionally records the matching deposit or withdrawal. Each entry appears in the import history and can be undone.
- Report, rebuilt: choose sections, period (since inception, year to date, last 12 months, single year) and account before printing; "Hide amounts" keeps only percentages. Sections: summary, value over time, composition with chart and legend, positions, path to financial independence with projection chart, savings plan, goal, returns, taxes (realized gains, offsettable losses with expiry, estimated tax), costs and dividends by year, movements of the period. Plan, savings plan and goal use the default parameters when not set, and say so. The PDF has page numbers and repeats table headers across pages.

## [2026.12.1-beta.14] - 2026-12-03

- Instrument recognition: fixed the error that made small trades fail the price check. The import stores amount ÷ quantity as the unit price, fees included, and recognition treated it as the exact execution price. It is now treated as an amount with fees, so trades of a few shares match as well. Checked on a full Fineco statement through the app's own import: 18 names out of 19 recognised with certainty, none wrong.
- Fewer useless requests: other-exchange listings are tried on Milan only when they look like a real exchange ticker and the name matches well; Borsa Italiana certificates are no longer considered.
- Side menu: sections can be reordered and hidden from Settings → Side menu. The default order is Overview, Markets, News, Watchlist, Movements, Instruments, Plan, Report. Import has moved to Settings, at the top.
- Composition: the chart is on top and the list below it, with full names; past five rows the list scrolls inside the card. The total in the centre is larger.
- Windows: Marea installs in Program Files for all users, while each user's data stays in their own AppData. An earlier per-user installation is removed automatically, keeping the data. Updates ask for administrator confirmation.

## [2026.12.1-beta.13] - 2026-12-03

- Recognition dictionary: "ISHS MSCI AC USD-AC" now points to the Milan listing (ISAC) instead of Xetra, and "ISH DVCMSP T" is added (EXXY, Milan). Both were checked against the actual trades.
- Network errors without an HTTP status (timeouts, connection drops) are retried once instead of three times, so an unreachable site no longer slows recognition down.

## [2026.12.1-beta.12] - 2026-12-03

- Instrument recognition no longer fails as a whole when the price sources throttle requests:
  - names already known are checked first with a single price request;
  - the search widens in stages (Yahoo Finance, then Borsa Italiana, then justETF) and stops as soon as a match is certain;
  - requests are spaced out, at most three at a time per site, retried after a rate limit or a temporary error, and reused across instruments.
- "Verification details" under the recognition list shows, for every name, what was searched, which instruments were checked, how many trades matched and any network error.

## [2026.12.1-beta.11] - 2026-12-03

- Instrument recognition is stricter: a match needs the prices and the name to agree.
  - The issuer in the statement (Xtrackers, iShares, L&G, Vanguard…) must appear in the instrument's name, and the index or theme must be covered. A fund from another issuer, or one with a different index, is never proposed even when its prices happen to fit.
  - Settlement dates are counted in business days, skipping weekends and market holidays, so a T+2 booking always points at the real trade day.
  - Days with no trading on the exchange are ignored instead of counting as mismatches.
  - Bank abbreviations are matched letter by letter as well (for example "DVCMSP" → Diversified Commodity Swap, "EM" → Emerging Markets).
  - The same fund listed on several exchanges is treated as one instrument: Milan is preferred when your trades fit there, and the other listings no longer make the result uncertain.
  - New source: justETF supplies each ETF's ticker on every exchange, used when Yahoo Finance does not carry the Milan listing. Borsa Italiana's register is searched for every unknown name.
  - Price histories run up to today, so later splits are applied to old trades.
- Recognition list: every row uses the same columns, with aligned arrows, status labels and buttons; alternatives sit in a compact menu next to "Confirm".

## [2026.12.1-beta.10] - 2026-12-03

- New instrument recognition for imported statements:
  - every trade is checked against the day's real low and high, allowing for fees and for banks that book trades on the settlement date (two days later for Fineco);
  - abbreviated bank names (for example "XTR STO E 600 1CC", "ISHS MSCI NH AM USD") are expanded into issuer and index before searching;
  - candidates come from Yahoo Finance, from the same fund listed on other exchanges, and from Borsa Italiana's register, which also supplies ISIN, ticker and fund currency;
  - stocks quoted in dollars or pounds are checked with the exchange rate of each trade day;
  - when the bank does not state the exchange, the usual one is inferred from the instruments already linked and from the bank format;
  - when more than one instrument fits the prices, the alternatives can be picked from a menu.
- Plan: inputs in the same row are aligned even when a label wraps onto two lines.

## [2026.12.1-beta.9] - 2026-12-03

- News translation: headlines and previews in Marea's language with one click, and company profiles translated from the instrument card. The default engine runs on the device (Bergamot models, downloaded once, no text leaves the computer).
- DeepL: API key in Settings, verified before saving, with the monthly usage shown. Once the key is valid you choose the engine: on device only, DeepL with on-device fallback, or DeepL only.
- Customizable Overview:
  - every card can be shown or hidden, moved, and placed in the left or right column or at full width;
  - the column split can be dragged to any width;
  - the chart has three heights;
  - the Returns view is customizable too;
  - "Reset" restores the original layout.
- Markets:
  - lists of trending stocks, most active, top gainers and top losers (up to 100 each), plus all followed stocks;
  - analyst consensus loaded in batches (far fewer requests, no gaps from throttling);
  - stocks no analyst covers are marked as such.
- Cleaner sign-in screens.

## [2026.12.1-beta.8] - 2026-12-03

- Instrument profile: click a stock, ETF or commodity (in Markets, Watchlist, search results, or "Profile and fundamentals" on the security page) to open a full profile with data from Yahoo Finance. It replaces the "Open on Yahoo Finance" button and includes:
  - chart from 1 day to the whole history;
  - 52-week range and key statistics (P/E, earnings per share, dividend yield, margins, growth, ROE, debt, beta, volume);
  - analysts: monthly recommendations, price target with range, latest upgrades and downgrades;
  - upcoming results and dividend dates;
  - company profile;
  - for ETFs: TER, fund assets, 3- and 5-year returns, top holdings and sectors.
- Price alerts for any instrument, including those you don't own: set them from the profile, or in Settings for watchlist items.
- Layout:
  - no more double scroll bar in Overview;
  - Plan fits the window exactly without scrolling, and its cards rearrange in smaller windows;
  - Markets: sections, search, lists, filters and sorting at aligned heights.

## [2026.12.1-beta.7] - 2026-12-02

- Server version for Docker and Proxmox LXC. Open Marea in a browser or add it to the phone's home screen. Each user has their own portfolio, encrypted in the browser with their password: the server stores only unreadable data and the administrator cannot read it.
- Mandatory security on the server:
  - first setup only with the one-time code written to `setup.txt` in the data folder;
  - an administrator account with two-factor sign-in (TOTP) before anything else works;
  - two-factor sign-in required for every user;
  - recovery code for lost passwords;
  - all server files encrypted with a master key;
  - daily encrypted backups.
- Admin console:
  - users: invite links with QR code, disable, unlock, sign out, reset 2FA and delete (destructive actions require the admin's own code);
  - global settings and the event log;
  - server status, with a check for new versions.
- Proxmox: a single command on the node creates the LXC container and installs Marea as a systemd service. Updates with `marea-update`.
- Docker: image `ghcr.io/rotolino37/marea` (amd64 and arm64), with Compose examples, including one behind a reverse proxy with Caddy.
- Phone layout:
  - bottom navigation bar with a "More" menu;
  - tables shown as cards;
  - charts, dialogs and settings fitted to small screens;
  - the app can be installed to the home screen.
- README: step-by-step guide for Docker, Proxmox, HTTPS, phones, backups and troubleshooting.

## [2026.12.1-beta.6] - 2026-12-02

- Markets: stocks, commodities and sectors. A ticker tape, search by ticker or ISIN, trending US stocks or your own list, filters by analyst consensus (Strong Buy, Buy, Hold, Sell) or "in the news", sorting by consensus, change, market cap or name, list or grid view, price target and number of analysts. Commodities by group (energy, metals, agriculture, livestock); 18 sectors with a short description and how many stocks are rated Buy or better.
- News: headlines from the main financial publications in every language (Reuters, Bloomberg, Financial Times, The Wall Street Journal, CNBC, MarketWatch, The Economist, Yahoo Finance, Il Sole 24 Ore, Milano Finanza, Handelsblatt, Les Echos, Expansión), with search and filters by source and language.
- Watchlist: follow any stock, ETF or commodity with the star, from Markets, the security page or the search.
- Overview: three views (summary, returns and costs, comparison with indexes) and two columns on wide screens; the app now uses the full width of large windows.
- Plan: the FIRE planner fits on one screen, with the chart filling the available height.
- Invest an amount: securities can be added by hand with their price; fixed the focus outline and arrows of the amount fields.

## [2026.12.1-beta.5] - 2026-12-02

- Update check: new versions are also looked up by tag, because GitHub's list of releases sometimes leaves out the latest ones (beta 3 and 4 were missing from it). A release whose installer is still being built is not offered yet.
- If you have beta 2, 3 or 4, install this version by hand once; from here on updates arrive automatically.

## [2026.12.1-beta.4] - 2026-12-02

- The repository is now public: updates are checked and downloaded from Rotolino37/marea again. If you installed beta 3, install this version by hand once; from here on updates arrive automatically.

## [2026.12.1-beta.3] - 2026-12-02

- Encrypted data: protect Marea with username and password. The database is encrypted with AES-256 and only exists decrypted in memory; without signing in nothing is visible. Recovery code, two-step verification with any authenticator app (TOTP), Windows Hello (face, fingerprint, PIN or security key), sign-in with OpenID Connect (Authelia, Authentik, Keycloak), auto-lock after inactivity.
- Invest an amount: a three-step window that tells you how many shares to buy. Pick holdings and new securities by ISIN or ticker, set the amount, fee per order and weights (current weights rounded to 5% by default), then get whole or fractional shares, what is left in cash and the weights after the purchase. Rebalances without selling and saves the target allocation, shown next to the composition.
- macOS (dmg) and Linux (AppImage, deb) builds.
- Last trade time next to each price, highlighted when it is more than 30 minutes old during the session: on thinly traded ETFs the bank may value the position at the market maker's bid instead.
- Estimated yearly costs: fund TER (editable per security in Securities), stamp duty and fees of the last 12 months.
- Returns by year: time-weighted, money-weighted and real.
- Tax loss carry-forward (estimate): offsettable capital losses with their expiry; ETF gains do not offset them.
- Progress toward financial independence on the Overview, from the saved plan.
- Automatic backups to a folder of your choice (OneDrive, NAS), with frequency and number of copies to keep; encrypted when the data is encrypted.
- Windows notifications: price thresholds, large daily moves, monthly contribution reminder.
- Hide amounts with one click.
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
