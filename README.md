<p align="center">
  <img src="assets/brand/marea-icon.svg" width="96" height="96" alt="Marea logo">
</p>

<h1 align="center">Marea</h1>

<p align="center">
  <b>A local-first portfolio tracker for ETFs and stocks.</b><br>
  Import your bank statement, link each holding to the exchange where you bought it,<br>
  and see what you paid in, what it is worth and what you actually earned.
</p>

<p align="center">
  <a href="https://github.com/Rotolino37/marea/releases">Download</a> ·
  <a href="#features">Features</a> ·
  <a href="#supported-banks-and-brokers">Supported banks</a> ·
  <a href="#self-hosting-docker-and-proxmox-lxc">Self-hosting</a> ·
  <a href="#development">Development</a>
</p>

<p align="center">
  <img src="docs/media/overview.png" alt="Marea overview: portfolio value against money paid in, with positions" width="900">
</p>

## Why Marea

Your broker shows a balance. Marea shows the whole story: every deposit, every purchase, the average cost of each position, the gain before and after tax, and how each ETF moved on the exchange where you hold it. Everything is computed on your computer from your own statements. There is no account to create, nothing is uploaded, and the database is a single file you own.

<p align="center">
  <img src="docs/media/demo.gif" alt="Marea in use: hovering the portfolio chart, finding a security with Ctrl+K, switching to candlesticks and asking the assistant about risk" width="900">
</p>

## Features

**Import that asks instead of guessing**
- Drop in the Excel or CSV export from your bank or broker. Marea finds the header row, maps the columns (Italian, English, German, French, Spanish and Dutch headers) and recognises buys, sells, dividends, interest, taxes, fees, deposits and withdrawals.
- Import the full statement every time: each transaction gets a fingerprint, and those already in the database are skipped. Identical rows on the same day are kept apart.
- Rows that are pending or cancelled are left out until they are final.
- When a group of rows is ambiguous (a card payment, an unknown transaction type), Marea asks you once and remembers your answer for the next import of that format.
- Every import can be undone.
- Securities are recognised automatically, even when the statement only has the bank's abbreviated name and no exchange. Marea expands the abbreviation, searches Yahoo Finance, Borsa Italiana's register and justETF, and weighs every clue together: ISIN, issuer and index in the name, accumulating or distributing, currency hedging, exchange, currency, TER, traded volume, listing date, and above all your trades against each day's real low and high, allowing for fees, settlement-date booking and currency conversion. The result is a confidence figure with the clues that support or contradict it. Alternatives are listed, and nothing is linked until you confirm.
- Every field stays editable. Change the exchange, ticker, ISIN, name or TER and the search restarts at once with your value locked, filling in only the fields you have not touched. "Automatic" releases them.

**Prices from the right exchange**
- Each holding is linked to a listing: XD9U on Borsa Italiana, VWCE on Xetra, AAPL on Nasdaq. You choose the exchange where you bought it; Marea suggests listings by ISIN or name.
- For Milan listings the last price comes from Borsa Italiana's public page for the ISIN, with Yahoo Finance as fallback. Every other market (Xetra, Frankfurt, London, Euronext, SIX, Madrid, US) uses Yahoo Finance. The source of each price is always shown.
- Market status follows each exchange's own trading hours, time zone and holidays, so "open" means open.
- Prices refresh every 20 seconds while the app is in front; daily history is cached in the local database and works offline.

**See what you earned**
- Portfolio value against money paid in, with the gap shaded green or red, deposits marked on the line and smooth curves that never overshoot the real values.
- A gain-only view, ranges from one month to the full history, and every figure in euro or US dollar at each day's exchange rate.
- Positions with average cost, today's move, weight and a 60-day sparkline; allocation; a breakdown of realised gains, dividends, interest, stamp duty, transaction tax and fees.
- Estimated tax on unrealised gains (26% by default, configurable) and the resulting net gain.
- Composition as a donut or a bar, morphing from one to the other, with each holding's contribution to the gain, fund currency exposure, ETF/stock/cash split and the heaviest position.
- Stocks as well as ETFs: Borsa Italiana's equity pages for Milan shares, and stock splits from the price feed applied to your quantities.

**Markets, watchlist and news**
- Markets: US stocks with the analyst consensus (Strong Buy to Sell), price target and market cap, filtered by rating or by "in the news"; commodities by group; 18 sectors with a short description. A ticker tape on top, trending stocks or your own list.
- A watchlist for anything you want to follow without owning it: stocks, ETFs and commodities, added with a star, with price alerts.
- A profile for every instrument: chart, key statistics, analyst recommendations and price targets, upcoming results and dividends, company profile, and for ETFs the cost (TER), top holdings and sectors.
- News from the main financial publications, in every language. **For you** ranks the stories that touch what you own, including the companies inside your ETFs, by relevance, weight, topic and age, and merges the same story from several outlets; **All** is the full list. Sources can be switched off and RSS feeds added. One-click translation into your language: on device (Bergamot) or with your own DeepL API key. Articles open in your browser.

**Know what to buy with your next €400**
- "Invest an amount" opens a three-step window: pick your holdings (and any new ETF or stock by ISIN or ticker), enter the amount, the fee per order and the weights, and Marea tells you how many shares to buy of each.
- The default weights are your current ones rounded to 5% (45.4 · 28.4 · 25.5 becomes 45 · 30 · 25). Rebalance mode buys more of what is underweight, so the portfolio moves toward the target without selling anything.
- Whole shares for banks like Fineco that do not sell fractions, or fractional shares for brokers that do, with fees and the cash left over. The target allocation is saved and shown next to the composition.

**Costs, returns and taxes**
- Estimated yearly costs: each fund's TER (editable, pre-filled for common ETFs), stamp duty and the fees of the last 12 months.
- Returns by year, time-weighted and money-weighted, and real after inflation.
- An estimate of the Italian tax loss carry-forward: offsettable capital losses with their expiry, remembering that ETF gains cannot offset them.
- The last trade time next to each price, flagged when it is old: on thinly traded ETFs your bank may value the position at the market maker's bid instead.

**What if you had bought the index?**
- "If you had invested in…" replays your own buys and sells, same amounts on the same days, into model portfolios like those popular on justETF and extraETF: MSCI World, FTSE All-World, S&P 500, World 88/12, 60/40 stocks and bonds, 80/20 stocks and gold. You see what each would be worth today next to your holdings.

**Plan ahead**
- A FIRE planner, a savings-plan (PAC) calculator and a goal calculator that start from your real numbers: current value, your average monthly contributions over the last year and your tax rate are filled in for you.
- Pessimistic, medium and optimistic returns, inflation, withdrawal rate, pensions and one-off income. The chart continues your actual portfolio line into the projection, with the capital you need and the accumulation and FIRE phases marked.
- Save scenarios and compare them later.

<p align="center">
  <img src="docs/media/plan.png" alt="FIRE planner with scenarios and projected capital" width="900">
</p>

**Private by design**
- Optional encryption: protect Marea with a username and password and the database is encrypted with AES-256. It only exists decrypted in memory while the app is unlocked; without signing in nothing is visible.
- A recovery code, two-step verification with any authenticator app (TOTP), Windows Hello (face, fingerprint, PIN or a security key), sign-in through your own OpenID Connect provider such as Authelia, Authentik or Keycloak, and auto-lock after inactivity.
- One click hides every amount, for screen sharing.
- Automatic backups to a folder of your choice, for example OneDrive or a NAS; they stay encrypted when your data is.

**An assistant that knows the app and your numbers**
- Open it with Ctrl+J from any screen. Without any key it answers from the built-in guide (every function of the app, in five languages) and from figures computed on your device: performance, costs, taxes, risk, missing data, news on your holdings.
- Connect an AI model and it answers open questions too: Anthropic, OpenAI, Google, Mistral, OpenRouter, Groq, DeepSeek, xAI, Cohere, Together, Perplexity, Cerebras, Fireworks, Hugging Face, any OpenAI-compatible service, or Ollama and LM Studio on your own machine. You choose what it receives: nothing, percentages only (default) or full data.
- Every question goes out with fixed working rules: split a series by time before fitting any scaler, use log returns and volatility instead of raw prices, compare every forecast with "tomorrow equals today", cite the news it uses, never invent a figure. If the model proposes code that breaks these rules, a warning appears under the answer.

<p align="center">
  <img src="docs/media/assistant.png" alt="Risk analysis with the assistant showing an out-of-sample forecast test" width="900">
</p>

**Risk, measured**
- Analysis → Risk shows annual and current volatility, maximum drawdown, a typical bad day, diversification benefit, correlations, and how much each holding adds to total risk compared with its weight.
- A walk-forward test on each security says whether its direction was predictable out of sample, and gives the likely range over a day, a week and a month.

**Connect Claude Desktop and other MCP clients**
- An optional MCP connector lets assistants on your computer (Claude Desktop, LM Studio, any MCP client) read your portfolio: summary, positions, transactions with filters, performance and a savings-plan simulation. It is off by default, read-only, and runs as `marea --mcp` on your machine; Settings adds it to Claude Desktop with one click.

<p align="center">
  <img src="docs/media/security.png" alt="Security page with candlestick chart, average price line and purchase markers" width="900">
</p>

**A full page for every security**
- Area, line, candlestick and OHLC bar charts, periods from 1 day to max, intraday to monthly intervals, volume, 50 and 200-day averages, and a crosshair readout.
- Your average price as a line on the chart and each of your purchases and sales as a marker.
- Trading currency versus fund currency: an ETF quoted in EUR on Borsa Italiana but denominated in USD shows both, and the chart can switch currency.
- Returns over 1, 3 and 6 months, year to date, 1, 3 and 5 years, plus one bar per calendar year.

**Made to be used every day**
- Ctrl+K finds securities, sections, commands and guide entries. Alt+1…9 opens the sections, Alt+R refreshes prices, Alt+H hides the amounts.
- A searchable guide inside the app, with your own figures next to the explanations, and a short tour on first launch.
- Five languages: Italian, English, French, German and Spanish. Marea follows the Windows display language and falls back to English; you can override it in Settings.
- Light and dark themes, a printable report (save as PDF from the print dialog), and keyboard navigation throughout.
- Automatic update check: when a new version is published, Marea shows what changed and on Windows installs it with one click, then reopens.

<p align="center">
  <img src="docs/media/import.png" alt="Import review: transactions grouped by type before saving" width="440">
  <img src="docs/media/security-dark.png" alt="Security page in dark theme" width="440">
</p>

## Supported banks and brokers

| Bank or broker | File | What is read |
|---|---|---|
| Fineco | Movements export (.xlsx) | Deposits, buys and sells with quantity from the description, dividends, interest, withholdings, stamp duty, Tobin tax, fees |
| DEGIRO | Transactions (.csv) | Product, ISIN, reference exchange, quantity (negative for sales), price, costs, total in account currency |
| Scalable Capital | Broker transactions (.csv) | Type, ISIN, shares, price, amount, fee, tax, status |
| Trade Republic | Transaction export (.csv) | Category and type, ISIN, shares, price, amount, fee, tax |
| Revolut | Investment account statement (.csv) | Ticker, type, quantity, price per share, total amount |
| Directa | Movements (.csv) | Operation type, ISIN, quantity, amount |
| Any other bank | .xlsx, .csv, HTML tables saved as .xls | Any file with a date, a description and an amount (or money in and out, or quantity and price) |

Fineco is tested on a real export. The other formats are built from publicly documented samples: if your file is read incorrectly, Marea still lets you fix the columns and types before importing.

Excel 97-2003 binary files (.xls) are not read directly: open them in Excel or LibreOffice and save as .xlsx or .csv. If your bank's format is not recognised as well as it should be, open an issue with an anonymised sample and it will be added.

## Install

1. Download `Marea_<version>_x64-setup.exe` from [Releases](https://github.com/Rotolino37/marea/releases). Versions follow the release date (`2026.12.1`); betas are marked as pre-releases.
2. Run it. Marea installs in `C:\Program Files\Marea` for all users, so Windows asks for administrator confirmation (also when an update is installed). Each user's data stays in their own profile, under `%APPDATA%\io.github.rotolino37.marea`. An earlier per-user installation is removed automatically; the data is kept.
3. The installer is not code-signed yet, so Windows SmartScreen may show "Windows protected your PC". Choose **More info**, then **Run anyway**. Signing is planned.

Windows 10 and 11 (x64). macOS (Apple silicon, `.dmg`) and Linux (`.AppImage`, `.deb`) builds are published with each release; they are unsigned, so on macOS open the app with right click → Open the first time. Windows Hello and OIDC sign-in are Windows-only for now.

## Self-hosting: Docker and Proxmox LXC

Marea also runs as a small server on your NAS, homelab or VPS. You open it in a browser or add it to your phone's home screen. Each person gets their own portfolio, encrypted in the browser with their own password.

### How the server keeps your data private

- **One admin account, created first.** Before setup the server refuses every request except the setup screen. The admin needs a one-time setup code that the server writes to `setup.txt` in its data folder, so you have to read that file on the server itself.
- **Two-factor sign-in for every account.** Every account must register an authenticator app (TOTP: Aegis, 2FAS, Google or Microsoft Authenticator, Bitwarden, 1Password) before it can do anything. Each sign-in needs the password and a 6-digit code, and a code can't be used twice.
- **Encrypted in the browser.** The password never leaves the browser. From it the browser derives, with PBKDF2-SHA256 (600,000 rounds) and then HKDF, two separate keys:
  - a sign-in key, of which the server keeps only a scrypt hash;
  - a key that unlocks the portfolio's data key (AES-256-GCM).

  The server only ever stores encrypted portfolios. Neither the admin nor anyone who copies the disk can read them.
- **Encrypted on disk as well.** The user list, TOTP secrets, settings, audit log and the already-encrypted portfolios are encrypted again with the server's master key (AES-256-GCM, `master.key` or a Docker secret). Nothing in the data folder is readable as plain text.
- **The admin manages accounts and can't read portfolios.** The admin can invite, disable, unlock, sign out and delete users, and reset a user's authenticator app. The admin has no portfolio of its own, and the admin password can't open anyone's data. For your own portfolio, invite yourself as a normal user, so the account you use every day on your phone has no admin powers. Deleting a user and resetting their authenticator app also require the admin's own 6-digit code.
- **Lost passwords.** Each user gets a recovery code when the account is created. The recovery code plus the authenticator app resets the password. If both the password and the recovery code are lost, the data can't be recovered, and that is by design.
- **Web hardening.**
  - HTTPS is required: plain HTTP from the network gets an error page.
  - Session cookies are `HttpOnly`, `Secure` and `SameSite=Strict`. A session locks after inactivity (30 minutes by default) and ends after 12 hours.
  - Requests that change data need a custom header and a matching origin.
  - The pages use a strict Content Security Policy, and no outside scripts, fonts or trackers are loaded.
  - Failed sign-ins are rate-limited by IP, and an account is locked after 5 failed attempts.
  - The server fetches prices only from Yahoo Finance and Borsa Italiana. It fetches news only from the listed publications, never from addresses on your local network.
  - If a user connects an AI model, the question and the data they chose to share pass through the server on their way to that service. They are not stored or logged. Only the built-in services are allowed, plus the hosts in `MAREA_AI_HOSTS`. The API key is kept inside the user's encrypted portfolio.
- **Backups.** A daily encrypted copy of the whole data folder goes to `backups/`, and the last 14 are kept.
- **Weekly email (opt-in).** If the admin configures a mail server, each user can turn on a weekly summary email. Only while it is on, the app sends the server a short portfolio summary (securities, quantities, average prices, cash) so the server can price it and write the email; transactions stay end-to-end encrypted. Turning it off deletes the summary from the server.

### Docker

You need Docker with Compose, on amd64 or arm64 (for example a Raspberry Pi 4 or 5, or a Synology with Container Manager).

```bash
mkdir marea && cd marea
curl -fsSLO https://raw.githubusercontent.com/Rotolino37/marea/main/deploy/docker/compose.yaml
docker compose up -d
docker compose exec marea cat /data/setup.txt
```

Open `https://<server-ip>:8443`. The certificate is self-signed, so the browser asks for confirmation the first time. The server log shows the certificate's SHA-256 fingerprint (`docker compose logs marea`), and you can compare it with the one in the browser's certificate details.

Then follow the steps in the browser:

1. **Setup code.** Paste the code from `setup.txt` and choose the admin username.
2. **Password.** Choose the admin password (at least 12 characters).
3. **Authenticator app.** Scan the QR code with your authenticator app and type the 6-digit code. The admin account is created and `setup.txt` is deleted.
4. **Invite your user.** In **Users → Invite a user**, enter your username and create the link. Open it on your phone (scan the QR code) or in another browser. Choose your password, register the authenticator app and save the recovery code.
5. **Start using Marea.** Import your statements, from the phone or from a computer.

Image tags: `ghcr.io/rotolino37/marea:latest` is the latest stable release, `:beta` also gets betas, and `:2026.12.1-beta.17` pins an exact version.

```bash
docker compose pull && docker compose up -d                                     # update
docker compose stop && docker compose run --rm marea reset-admin && docker compose start   # new admin, users kept
```

Plain `docker run` works as well:

```bash
docker run -d --name marea --restart unless-stopped -p 8443:8443 -v marea-data:/data \
  --read-only --tmpfs /tmp --cap-drop ALL --security-opt no-new-privileges ghcr.io/rotolino37/marea:latest
```

If you mount a host folder instead of a named volume, make it owned by UID 1000: `sudo chown -R 1000:1000 ./data`.

### Proxmox VE (LXC container)

Run this in the Proxmox node's shell:

```bash
bash -c "$(curl -fsSL https://raw.githubusercontent.com/Rotolino37/marea/main/deploy/proxmox/marea-lxc.sh)"
```

The script asks for the container ID, storage, bridge and IP address; press Enter to accept each default. It then:

1. creates an unprivileged Debian 12 container (1 core, 512 MB, 4 GB, starts at boot);
2. installs the official Node.js binary after checking its checksum;
3. downloads `marea-server-<version>.tar.gz` from the release and checks its SHA-256;
4. installs Marea as the systemd service `marea`, which runs as a dedicated user with systemd sandboxing.

It prints the address and the setup code when it finishes. After that, follow the same steps as for Docker.

| | Command (on the Proxmox node) |
|---|---|
| Setup code | `pct exec <ID> -- cat /var/lib/marea/setup.txt` |
| Update | `pct exec <ID> -- marea-update` (betas: `pct exec <ID> -- env MAREA_CHANNEL=beta marea-update`) |
| Log | `pct exec <ID> -- journalctl -u marea -f` |
| New admin (users kept) | `pct exec <ID> -- marea-reset-admin` |
| Settings | `/etc/marea/marea.env` in the container, then `systemctl restart marea` |

Answers can also be preset, for example `CTID=150 STORAGE=local-zfs IP=192.168.1.50/24 GW=192.168.1.1 MAREA_YES=1 bash marea-lxc.sh`. The same `deploy/lxc/install.sh` works in any Debian or Ubuntu VM or container.

### HTTPS, phones and reverse proxies

Pick one of these:

- **Self-signed certificate (default).** It works straight away in desktop browsers. Add extra names or IPs to the certificate with `MAREA_TLS_SAN=marea.home.lan,192.168.1.50`, then delete `/data/tls` and restart.
- **Reverse proxy with a real certificate (recommended for phones).** This means Caddy, Traefik, Nginx Proxy Manager or a Cloudflare Tunnel. Set:
  - `MAREA_TLS=off`, `MAREA_PORT=8080`, `MAREA_TRUST_PROXY=1`, `MAREA_HSTS=1`;
  - `MAREA_PUBLIC_URL=https://marea.example.com`.

  Keep port 8080 reachable only by the proxy. `deploy/docker/compose.proxy.yaml` has a complete example with Caddy.
- **Your own certificate.** Set `MAREA_TLS=files`, `MAREA_TLS_CERT` and `MAREA_TLS_KEY`. The server reloads the certificate when the file changes.

**On your phone.** Open the address, sign in, then add Marea to the home screen. It runs full screen like an app.
- On iPhone: Safari → Share → *Add to Home Screen*.
- On Android: Chrome → ⋮ → *Install app* or *Add to Home screen*.

iOS only installs pages with a trusted certificate as an app. With a self-signed certificate Marea still works in Safari, but the home-screen icon only opens it as a regular page. Use a reverse proxy with a real certificate, or install your own CA on the phone.

Don't expose Marea to the internet without HTTPS. If you need access from outside, a VPN (WireGuard, Tailscale) is the simplest safe option.

### Configuration

| Variable | Default | Meaning |
|---|---|---|
| `MAREA_DATA` | `/data` (Docker), `/var/lib/marea` (LXC) | Data folder: `state.enc`, `vaults/`, `backups/`, `tls/`, `master.key`, `setup.txt` |
| `MAREA_PORT` | `8443` (`8080` with TLS off) | Listening port |
| `MAREA_HOST` | `0.0.0.0` | Listening address |
| `MAREA_TLS` | `auto` | `auto` = self-signed, `files` = your certificate, `off` = behind a reverse proxy |
| `MAREA_TLS_CERT`, `MAREA_TLS_KEY` | | Certificate and key (PEM) for `files` |
| `MAREA_TLS_SAN` | | Extra names or IPs for the self-signed certificate |
| `MAREA_TRUST_PROXY` | `0` | Trust `X-Forwarded-*` headers (only behind your own proxy) |
| `MAREA_HSTS` | `0` | Send `Strict-Transport-Security` (only with a trusted certificate) |
| `MAREA_PUBLIC_URL` | | Public address, used in invite links |
| `MAREA_MASTER_KEY_FILE` | `<data>/master.key` | Master key file, for example a Docker secret (32 bytes, base64 or hex) |
| `MAREA_MAX_VAULT_MB` | `64` | Size limit of one portfolio |
| `MAREA_AI_HOSTS` | | Extra AI services users may connect, as `host:port` separated by commas, for example `192.168.1.20:11434` for Ollama |

The admin console's **Settings** tab sets the inactivity lock, the session length, how many daily copies to keep and whether users may add their own news feeds. The same tab holds the **mail server** (SMTP host, port, TLS or STARTTLS, user, password, sender) with a test button; each user then picks address and weekday under Settings → Email. Emails go out from 8 am server time (set `TZ` on the container to your time zone).

### Backup and restore

- **What to back up.** Copy the whole data folder: the volume `marea-data`, or `/var/lib/marea` in the container (`vzdump <ID>` works too). Everything in it stays encrypted.
- **Keep `master.key` safe.** Without it the server can't read its own files. For the strongest setup, give the key as a Docker secret (`MAREA_MASTER_KEY_FILE=/run/secrets/marea_master_key`) and keep a copy offline, away from the data backups.
- **Restore.** Stop Marea, put the data folder back (or a folder from `backups/` plus `master.key`), and start Marea again.
- **Copy for one user.** In Marea, **Settings → Account → Copy of your data** downloads the unencrypted database. The desktop app can open that file.
- **Moving from the desktop app.** In the desktop app use **Settings → Data → Save a copy** (available while desktop encryption is off), then in the server version use **Settings → Account → Upload**.

### Troubleshooting

- **The setup page says the code is wrong.** Copy it again from `setup.txt`. Each start keeps the same code until setup is finished, and too many wrong attempts block the IP for 15 minutes.
- **The 6-digit code is always refused.** Check that the phone and the server have the correct time. Codes are accepted 30 seconds early or late, never more.
- **"Marea must be opened with https://"**: you opened `http://` from another device. Use `https://` or set up the reverse proxy.
- **Lost the admin's authenticator app.** Use `reset-admin` (see above). It deletes only the admin account and writes a new `setup.txt`; users and portfolios stay.
- **A user lost their phone.** In the admin console, choose **Reset 2FA** for that user. Their old code stops working at once, and you get a link for registering a new app. The user still needs their password to use it.

## Your data

- Everything lives in one SQLite file: `%APPDATA%\io.github.rotolino37.marea\marea.db` on Windows. Settings → Data opens the folder, saves a copy anywhere you like and sets up automatic backups.
- With encryption on, the folder holds `vault.json` (the data key, wrapped by your password with PBKDF2-SHA256 and by the recovery code) and `marea.db.enc` (AES-256-GCM). The unencrypted database and its old copies are overwritten and deleted when you turn encryption on.
- Before any database schema change, Marea copies the file to the `backups` folder next to it.
- The only network requests go to the price sources (Yahoo Finance, Borsa Italiana) for the symbols you hold, follow or open in Markets, to the news feeds of the publications listed in News, to GitHub to check for a new version, and, only if you use translation, to Mozilla's model storage (one-time download) or to DeepL with your own key, and, while recognising imported securities, to Borsa Italiana and justETF. No analytics, no telemetry.
- If you connect an AI model, each question is sent to that service together with the data you allow (nothing, percentages only, or full data), the matching guide entries and the relevant headlines. Transaction descriptions, account names and API keys of other services are never included. Without a model, the assistant works on the device.
- The AI connector, when you turn it on, writes `mcp-snapshot.json` next to the database (not available with encryption on, since it would be an unencrypted copy). The connector reads only that file and never writes. What the assistant then sends to its own model is up to the assistant you use.

## Development

Marea is built with [Tauri 2](https://tauri.app) (Rust shell, system WebView), [Svelte 5](https://svelte.dev) and TypeScript.

```bash
npm install
npm run dev          # browser preview with sample data and simulated prices
npm run tauri dev    # desktop app with live prices
npm test             # import, calculation, market-hours and translation tests
npm run check        # type checking
npx tauri build      # installer in src-tauri/target/release/bundle
npm run build:server # server version in server-dist (web interface + Node server, no dependencies)
MAREA_DATA=./data MAREA_TLS=off npm run server   # local server on http://localhost:8080
```

```
src/lib/core      parsing, column detection, classification, cost-basis engine, exchange calendar
src/lib/data      SQLite schema, versioned migrations, queries
src/lib/assistant guide in five languages, AI services, working rules, live facts
src/lib/market    price providers (Borsa Italiana, Yahoo Finance) and simulated data for the preview
src/lib/views     screens
src/lib/i18n      dictionaries (Italian phrases are the keys)
src-tauri         window, plugins, backup, update, vault (DPAPI, Windows Hello, OIDC) and MCP commands
server            self-hosted server: accounts, TOTP, encrypted storage, price proxy (Node, no dependencies)
deploy            Docker Compose files, Proxmox LXC script, LXC/VM installer
```

Translations: write user-facing text in Italian inside `t('…')` or `tk('…')` and add the phrase to `src/lib/i18n/{en,fr,de,es}.json`. `npm test` fails if any phrase is missing or a placeholder differs.

Releases: versions are `YYYY.M.N`, betas `YYYY.M.N-beta.K`. Bump the version in `package.json`, `src-tauri/tauri.conf.json` and `src-tauri/Cargo.toml`, add a section to `CHANGELOG.md` and merge to `main`. When `main` carries a version without a release, the release workflow creates the `vYYYY.M.N` release (betas as pre-releases), builds Windows, macOS and Linux, and installed copies pick it up through the update check.

## Roadmap

- Code signing for the Windows and macOS builds
- More statement formats, including PDF statements
- Price sources from more exchanges' own data feeds

## Disclaimer

Marea is a personal tracking tool, not financial or tax advice. Average cost and tax are estimates computed from the transactions you import; your broker's figures prevail.

## License

[MIT](LICENSE) © 2026 Marco Saggia. Interface font: [IBM Plex Sans](https://www.ibm.com/plex/) (SIL Open Font License). Price charts: [TradingView Lightweight Charts](https://www.tradingview.com/) (Apache 2.0).
