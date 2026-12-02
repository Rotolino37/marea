// Titoli seguiti nella sezione Mercati (azioni USA per settore), materie prime e fonti di notizie.
import { tk } from '../i18n/index.svelte';

export interface Sector { id: string; name: string; desc: string; stocks: [string, string][] }

export const SECTORS: Sector[] = [
  { id: 'semis', name: tk('Semiconduttori'), desc: tk('Il comparto più ciclico della tecnologia: la domanda segue gli investimenti in data center, smartphone e auto, oggi trainati dall’intelligenza artificiale.'),
    stocks: [['NVDA', 'NVIDIA'], ['AVGO', 'Broadcom'], ['AMD', 'Advanced Micro Devices'], ['TSM', 'Taiwan Semiconductor'], ['ASML', 'ASML Holding'], ['QCOM', 'Qualcomm'], ['TXN', 'Texas Instruments'], ['MU', 'Micron Technology'], ['INTC', 'Intel']] },
  { id: 'software', name: tk('Software e cloud'), desc: tk('Ricavi in gran parte in abbonamento, quindi prevedibili: gli analisti guardano crescita dei ricavi ricorrenti e margini.'),
    stocks: [['MSFT', 'Microsoft'], ['ORCL', 'Oracle'], ['CRM', 'Salesforce'], ['ADBE', 'Adobe'], ['NOW', 'ServiceNow'], ['INTU', 'Intuit'], ['PLTR', 'Palantir'], ['SNOW', 'Snowflake']] },
  { id: 'internet', name: tk('Internet ed e-commerce'), desc: tk('Pubblicità digitale e commissioni sulle transazioni: ricavi legati al ciclo economico e alla regolamentazione delle piattaforme.'),
    stocks: [['GOOGL', 'Alphabet'], ['AMZN', 'Amazon'], ['META', 'Meta Platforms'], ['NFLX', 'Netflix'], ['SHOP', 'Shopify'], ['BKNG', 'Booking Holdings'], ['UBER', 'Uber'], ['ABNB', 'Airbnb']] },
  { id: 'hardware', name: tk('Hardware e reti'), desc: tk('Cicli di rinnovo dei dispositivi e investimenti in infrastruttura: margini più bassi del software, sostenuti dai servizi collegati.'),
    stocks: [['AAPL', 'Apple'], ['CSCO', 'Cisco'], ['ANET', 'Arista Networks'], ['DELL', 'Dell Technologies'], ['HPQ', 'HP'], ['IBM', 'IBM']] },
  { id: 'fintech', name: tk('Pagamenti e fintech'), desc: tk('Una commissione su ogni transazione: crescono con i consumi e con il passaggio dal contante al digitale.'),
    stocks: [['V', 'Visa'], ['MA', 'Mastercard'], ['AXP', 'American Express'], ['PYPL', 'PayPal'], ['XYZ', 'Block'], ['COIN', 'Coinbase']] },
  { id: 'banks', name: tk('Banche e finanza'), desc: tk('Redditività legata al margine di interesse: il settore reagisce con forza alle decisioni delle banche centrali.'),
    stocks: [['JPM', 'JPMorgan Chase'], ['BAC', 'Bank of America'], ['WFC', 'Wells Fargo'], ['C', 'Citigroup'], ['GS', 'Goldman Sachs'], ['MS', 'Morgan Stanley']] },
  { id: 'health', name: tk('Sanità e farmaceutica'), desc: tk('Settore difensivo, con rischio concentrato su singoli eventi: esiti delle sperimentazioni, scadenze dei brevetti, prezzi dei farmaci.'),
    stocks: [['LLY', 'Eli Lilly'], ['JNJ', 'Johnson & Johnson'], ['UNH', 'UnitedHealth'], ['ABBV', 'AbbVie'], ['MRK', 'Merck & Co.'], ['PFE', 'Pfizer'], ['TMO', 'Thermo Fisher'], ['AMGN', 'Amgen']] },
  { id: 'staples', name: tk('Beni di consumo'), desc: tk('Beni di prima necessità con dividendi stabili e consumi discrezionali legati al reddito delle famiglie.'),
    stocks: [['WMT', 'Walmart'], ['COST', 'Costco'], ['PG', 'Procter & Gamble'], ['KO', 'Coca-Cola'], ['PEP', 'PepsiCo'], ['PM', 'Philip Morris'], ['NKE', 'Nike'], ['MCD', "McDonald's"]] },
  { id: 'media', name: tk('Media e telecomunicazioni'), desc: tk('Ricavi da abbonamento e costi fissi alti, in transizione dalla televisione tradizionale allo streaming e alle reti veloci.'),
    stocks: [['DIS', 'Walt Disney'], ['CMCSA', 'Comcast'], ['TMUS', 'T-Mobile US'], ['VZ', 'Verizon'], ['T', 'AT&T']] },
  { id: 'auto', name: tk('Automotive'), desc: tk('Capitale intensivo e ciclico: la transizione all’elettrico divide produttori storici e nuovi.'),
    stocks: [['TSLA', 'Tesla'], ['TM', 'Toyota Motor'], ['GM', 'General Motors'], ['F', 'Ford Motor'], ['RIVN', 'Rivian']] },
  { id: 'energy', name: tk('Energia'), desc: tk('Il prezzo del greggio e del gas determina utili e dividendi dei petroliferi e dei servizi collegati.'),
    stocks: [['XOM', 'Exxon Mobil'], ['CVX', 'Chevron'], ['COP', 'ConocoPhillips'], ['SLB', 'SLB'], ['OXY', 'Occidental Petroleum']] },
  { id: 'industry', name: tk('Industria e difesa'), desc: tk('Macchinari, aerospazio e difesa: cicli lunghi di ordini che danno visibilità sui ricavi.'),
    stocks: [['GE', 'GE Aerospace'], ['CAT', 'Caterpillar'], ['RTX', 'RTX'], ['LMT', 'Lockheed Martin'], ['BA', 'Boeing'], ['HON', 'Honeywell'], ['DE', 'Deere & Co.']] },
  { id: 'utilities', name: tk('Utility'), desc: tk('Elettricità, gas e acqua: ricavi regolati e dividendi stabili, sensibili ai tassi d’interesse.'),
    stocks: [['NEE', 'NextEra Energy'], ['SO', 'Southern Co.'], ['DUK', 'Duke Energy'], ['AEP', 'American Electric Power']] },
  { id: 'reit', name: tk('Immobiliare (REIT)'), desc: tk('Possiedono e affittano immobili e distribuiscono quasi tutto l’utile: conta il flusso di cassa operativo.'),
    stocks: [['PLD', 'Prologis'], ['AMT', 'American Tower'], ['EQIX', 'Equinix'], ['O', 'Realty Income'], ['SPG', 'Simon Property']] },
  { id: 'insurance', name: tk('Assicurazioni e gestione patrimoniale'), desc: tk('Premi, commissioni e masse in gestione: contano redditività tecnica e raccolta.'),
    stocks: [['BRK-B', 'Berkshire Hathaway'], ['BLK', 'BlackRock'], ['SCHW', 'Charles Schwab'], ['PGR', 'Progressive'], ['CB', 'Chubb']] },
  { id: 'transport', name: tk('Trasporti e viaggi'), desc: tk('Corrieri, ferrovie, compagnie aeree e hotel: riflettono il ciclo economico e la spesa per il tempo libero.'),
    stocks: [['UNP', 'Union Pacific'], ['UPS', 'UPS'], ['DAL', 'Delta Air Lines'], ['MAR', 'Marriott'], ['RCL', 'Royal Caribbean']] },
  { id: 'materials', name: tk('Materiali e chimica'), desc: tk('Miniere, acciaio e chimica: i ricavi seguono i prezzi delle materie prime e la domanda industriale.'),
    stocks: [['LIN', 'Linde'], ['FCX', 'Freeport-McMoRan'], ['NEM', 'Newmont'], ['SHW', 'Sherwin-Williams'], ['DOW', 'Dow']] },
  { id: 'retail', name: tk('Retail e ristorazione'), desc: tk('Grandi magazzini, catene e ristorazione: il termometro più diretto della fiducia dei consumatori.'),
    stocks: [['HD', 'Home Depot'], ['LOW', "Lowe's"], ['TGT', 'Target'], ['SBUX', 'Starbucks'], ['CMG', 'Chipotle']] },
];

export const STOCKS = SECTORS.flatMap((s) => s.stocks.map(([symbol, name]) => ({ symbol, name, sector: s.id })));
export const stockBySymbol = new Map(STOCKS.map((s) => [s.symbol, s]));

export type CommodityGroup = 'energy' | 'metals' | 'agri' | 'livestock';
export const COMMODITY_GROUPS: [CommodityGroup, string][] = [['energy', tk('Energia')], ['metals', tk('Metalli')], ['agri', tk('Agricoltura')], ['livestock', tk('Allevamento')]];
export const COMMODITIES: { symbol: string; name: string; group: CommodityGroup; unit: string }[] = [
  { symbol: 'CL=F', name: tk('Petrolio WTI'), group: 'energy', unit: 'USD/bbl' },
  { symbol: 'BZ=F', name: tk('Petrolio Brent'), group: 'energy', unit: 'USD/bbl' },
  { symbol: 'NG=F', name: tk('Gas naturale'), group: 'energy', unit: 'USD/MMBtu' },
  { symbol: 'RB=F', name: tk('Benzina RBOB'), group: 'energy', unit: 'USD/gal' },
  { symbol: 'HO=F', name: tk('Gasolio da riscaldamento'), group: 'energy', unit: 'USD/gal' },
  { symbol: 'GC=F', name: tk('Oro'), group: 'metals', unit: 'USD/oz' },
  { symbol: 'SI=F', name: tk('Argento'), group: 'metals', unit: 'USD/oz' },
  { symbol: 'PL=F', name: tk('Platino'), group: 'metals', unit: 'USD/oz' },
  { symbol: 'PA=F', name: tk('Palladio'), group: 'metals', unit: 'USD/oz' },
  { symbol: 'HG=F', name: tk('Rame'), group: 'metals', unit: 'USD/lb' },
  { symbol: 'ZC=F', name: tk('Mais'), group: 'agri', unit: 'USc/bu' },
  { symbol: 'ZW=F', name: tk('Grano'), group: 'agri', unit: 'USc/bu' },
  { symbol: 'ZS=F', name: tk('Soia'), group: 'agri', unit: 'USc/bu' },
  { symbol: 'KC=F', name: tk('Caffè'), group: 'agri', unit: 'USc/lb' },
  { symbol: 'SB=F', name: tk('Zucchero'), group: 'agri', unit: 'USc/lb' },
  { symbol: 'CC=F', name: tk('Cacao'), group: 'agri', unit: 'USD/t' },
  { symbol: 'CT=F', name: tk('Cotone'), group: 'agri', unit: 'USc/lb' },
  { symbol: 'LE=F', name: tk('Bovini vivi'), group: 'livestock', unit: 'USc/lb' },
  { symbol: 'GF=F', name: tk('Bovini da ingrasso'), group: 'livestock', unit: 'USc/lb' },
  { symbol: 'HE=F', name: tk('Suini'), group: 'livestock', unit: 'USc/lb' },
];

/** Fonti delle notizie: testate finanziarie principali, in più lingue. Gli indirizzi dei feed possono cambiare: quelli non raggiungibili vengono segnalati. */
export const FEEDS: { id: string; name: string; lang: string; url: string }[] = [
  { id: 'reuters', name: 'Reuters', lang: 'en', url: 'https://news.google.com/rss/search?q=when:2d+site:reuters.com+markets&hl=en-US&gl=US&ceid=US:en' },
  { id: 'bloomberg', name: 'Bloomberg', lang: 'en', url: 'https://feeds.bloomberg.com/markets/news.rss' },
  { id: 'ft', name: 'Financial Times', lang: 'en', url: 'https://www.ft.com/markets?format=rss' },
  { id: 'wsj', name: 'The Wall Street Journal', lang: 'en', url: 'https://feeds.content.dowjones.io/public/rss/RSSMarketsMain' },
  { id: 'cnbc', name: 'CNBC', lang: 'en', url: 'https://www.cnbc.com/id/100003114/device/rss/rss.html' },
  { id: 'marketwatch', name: 'MarketWatch', lang: 'en', url: 'https://feeds.content.dowjones.io/public/rss/mw_topstories' },
  { id: 'economist', name: 'The Economist', lang: 'en', url: 'https://www.economist.com/finance-and-economics/rss.xml' },
  { id: 'yahoo', name: 'Yahoo Finance', lang: 'en', url: 'https://finance.yahoo.com/news/rssindex' },
  { id: 'sole24', name: 'Il Sole 24 Ore', lang: 'it', url: 'https://www.ilsole24ore.com/rss/finanza.xml' },
  { id: 'milanofinanza', name: 'Milano Finanza', lang: 'it', url: 'https://news.google.com/rss/search?q=when:2d+site:milanofinanza.it&hl=it&gl=IT&ceid=IT:it' },
  { id: 'handelsblatt', name: 'Handelsblatt', lang: 'de', url: 'https://www.handelsblatt.com/contentexport/feed/finanzen' },
  { id: 'lesechos', name: 'Les Echos', lang: 'fr', url: 'https://syndication.lesechos.fr/rss/rss_finance-marches.xml' },
  { id: 'expansion', name: 'Expansión', lang: 'es', url: 'https://e00-expansion.uecdn.es/rss/mercados.xml' },
];
