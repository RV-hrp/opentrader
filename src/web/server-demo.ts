/*
 * Demo build: in-process stand-in for `server.ts`.
 * All commands return sample data; no network calls.
 * Events fire once on startup (broker not connected, capabilities).
 */

export const CLIENT = "demo-client";

// ── Sample data generators ──────────────────────────────────────────────────

function randomWalk(n: number, start: number, vol: number): { time: number; open: number; high: number; low: number; close: number; volume: number }[] {
  const bars = [];
  // Start roughly 2 years ago, daily bars
  const DAY = 86400;
  let t = Math.floor(Date.now() / 1000) - n * DAY;
  // Align to midnight UTC
  t = t - (t % DAY);
  let price = start;
  for (let i = 0; i < n; i++) {
    // Skip weekends
    const dow = new Date(t * 1000).getUTCDay();
    if (dow === 0 || dow === 6) { t += DAY; i--; continue; }
    const o = price * (1 + (Math.random() - 0.5) * vol * 0.5);
    const c = price * (1 + (Math.random() - 0.5) * vol);
    const h = Math.max(o, c) * (1 + Math.random() * vol * 0.3);
    const l = Math.min(o, c) * (1 - Math.random() * vol * 0.3);
    const v = Math.round(1_000_000 + Math.random() * 9_000_000);
    bars.push({ time: t, open: +o.toFixed(2), high: +h.toFixed(2), low: +l.toFixed(2), close: +c.toFixed(2), volume: v });
    price = c;
    t += DAY;
  }
  return bars;
}

function randomWalkMinute(n: number, start: number, vol: number): { time: number; open: number; high: number; low: number; close: number; volume: number }[] {
  const bars = [];
  const MIN = 60;
  // Start from 5 days ago, intraday (9:30–16:00 EST → 13:30–20:00 UTC)
  const now = Math.floor(Date.now() / 1000);
  let t = now - n * MIN;
  t = t - (t % MIN);
  let price = start;
  let count = 0;
  while (count < n) {
    const hUtc = new Date(t * 1000).getUTCHours();
    // Keep only 13:30–20:00 UTC (NYSE hours)
    if (hUtc >= 13 && hUtc < 20) {
      const o = price;
      const c = price * (1 + (Math.random() - 0.5) * vol);
      const h = Math.max(o, c) * (1 + Math.random() * vol * 0.2);
      const l = Math.min(o, c) * (1 - Math.random() * vol * 0.2);
      bars.push({ time: t, open: +o.toFixed(2), high: +h.toFixed(2), low: +l.toFixed(2), close: +c.toFixed(2), volume: Math.round(10000 + Math.random() * 90000) });
      price = c;
      count++;
    }
    t += MIN;
  }
  return bars;
}

const SYMBOLS: Record<string, { name: string; exchange: string; type: string; start: number; vol: number }> = {
  "AAPL":  { name: "Apple Inc.",          exchange: "NASDAQ", type: "stock", start: 185,  vol: 0.012 },
  "TSLA":  { name: "Tesla, Inc.",          exchange: "NASDAQ", type: "stock", start: 220,  vol: 0.025 },
  "NVDA":  { name: "NVIDIA Corporation",   exchange: "NASDAQ", type: "stock", start: 480,  vol: 0.022 },
  "MSFT":  { name: "Microsoft Corporation",exchange: "NASDAQ", type: "stock", start: 410,  vol: 0.010 },
  "GOOGL": { name: "Alphabet Inc.",         exchange: "NASDAQ", type: "stock", start: 165,  vol: 0.013 },
  "AMZN":  { name: "Amazon.com, Inc.",      exchange: "NASDAQ", type: "stock", start: 185,  vol: 0.014 },
  "META":  { name: "Meta Platforms, Inc.",  exchange: "NASDAQ", type: "stock", start: 490,  vol: 0.016 },
  "SPY":   { name: "SPDR S&P 500 ETF",     exchange: "NYSE",   type: "fund",  start: 500,  vol: 0.008 },
  "BTC":   { name: "Bitcoin / USD",         exchange: "CRYPTO", type: "crypto",start: 60000,vol: 0.030 },
};

// Cache generated bars so the same symbol returns consistent data within session
const dailyCache = new Map<string, ReturnType<typeof randomWalk>>();
const minuteCache = new Map<string, ReturnType<typeof randomWalkMinute>>();

function getDailyBars(ticker: string) {
  const key = ticker.replace(/^[^:]*:/, "").toUpperCase();
  if (!dailyCache.has(key)) {
    const sym = SYMBOLS[key] ?? SYMBOLS["AAPL"];
    dailyCache.set(key, randomWalk(500, sym.start, sym.vol));
  }
  return dailyCache.get(key)!;
}

function getMinuteBars(ticker: string) {
  const key = ticker.replace(/^[^:]*:/, "").toUpperCase();
  if (!minuteCache.has(key)) {
    const sym = SYMBOLS[key] ?? SYMBOLS["AAPL"];
    minuteCache.set(key, randomWalkMinute(390, sym.start, sym.vol * 0.3));
  }
  return minuteCache.get(key)!;
}

// ── Command handlers ─────────────────────────────────────────────────────────

type Args = Record<string, unknown>;

const HANDLERS: Record<string, (a: Args) => unknown> = {
  // Returns History = {bars: Candle[], partial: boolean}
  // Args: {symbol, days, adjusted}
  get_daily_history: (a) => {
    const sym = String(a.symbol ?? a.ticker ?? "AAPL");
    const days = Number(a.days ?? 500);
    const all = getDailyBars(sym);
    return { bars: all.slice(-days), partial: false };
  },
  // Args: {symbol, beforeSec, spanDays, adjusted} → Candle[]
  get_daily_history_before: (a) => {
    const sym = String(a.symbol ?? a.ticker ?? "AAPL");
    const all = getDailyBars(sym);
    const before = Number(a.beforeSec ?? Infinity);
    const span = Number(a.spanDays ?? 500);
    return all.filter(b => b.time < before).slice(-span);
  },
  // Args: {symbol, days, intervalMin, adjusted} → History
  get_minute_history: (a) => {
    const sym = String(a.symbol ?? a.ticker ?? "AAPL");
    const days = Number(a.days ?? 5);
    const all = getMinuteBars(sym);
    const bars = all.slice(-days * 390);
    return { bars, partial: false };
  },
  // Args: {symbol, beforeSec, limit, intervalMin} → Candle[]
  get_aggregates_before: (a) => {
    const sym = String(a.symbol ?? a.ticker ?? "AAPL");
    const all = getMinuteBars(sym);
    const before = Number(a.beforeSec ?? Infinity);
    return all.filter(b => b.time < before).slice(-Number(a.limit ?? 300));
  },
  // Returns {bars: Candle[], partial: boolean}
  get_second_history: () => ({ bars: [], partial: false }),
  get_second_history_tail: () => [],

  search_tickers: (a) => {
    const q = String(a.query ?? "").toUpperCase();
    const results = Object.entries(SYMBOLS)
      .filter(([k, v]) => k.includes(q) || v.name.toUpperCase().includes(q))
      .slice(0, 8)
      .map(([ticker, v]) => ({
        ticker: `${v.exchange}:${ticker}`,
        name: v.name,
        exchange: v.exchange,
        type: v.type,
        country: "US",
        currency: "USD",
        description: v.name,
      }));
    return results.length ? results : [{
      ticker: "NASDAQ:AAPL", name: "Apple Inc.", exchange: "NASDAQ",
      type: "stock", country: "US", currency: "USD", description: "Apple Inc.",
    }];
  },

  get_ticker_info: (a) => {
    const key = String(a.symbol ?? "AAPL").replace(/^[^:]*:/, "").toUpperCase();
    const sym = SYMBOLS[key] ?? SYMBOLS["AAPL"];
    return {
      ticker: `${sym.exchange}:${key}`,
      name: sym.name,
      exchange: sym.exchange,
      industry: "Technology",
      sector: "Technology",
      currency: "USD",
      description: sym.name,
      homepageUrl: null,
      totalEmployees: null,
      marketCap: null,
      figi: null,
      symbolType: sym.type === "fund" ? "fund" : "stock",
      securityType: sym.type,
      iconUrl: null,
      sharesOutstanding: null,
      root: null, isin: null, baseCurrency: null, country: "US",
      currentContract: null, expiration: null, volumeType: null,
    };
  },

  get_symbol_session: (_a) => ({
    timezone: "America/New_York",
    session: "0930-1600",
    subsessions: [],
    holidays: "",
    corrections: "",
    pricescale: 100,
    minmov: 1,
    variableTickSize: "",
  }),

  get_ticker_snapshot: (a) => {
    const all = getDailyBars(String(a.ticker ?? "AAPL"));
    const last = all[all.length - 1];
    if (!last) return null;
    const prev = all[all.length - 2];
    return {
      ticker: String(a.ticker ?? "AAPL"),
      last: last.close,
      prevClose: prev?.close ?? last.close,
      open: last.open,
      high: last.high,
      low: last.low,
      volume: last.volume,
    };
  },

  get_data_provider: () => "gateway",

  get_provider_capabilities: () => ({
    name: "gateway",
    resolutions: {
      seconds: [],
      minutes: [1, 2, 3, 5, 10, 15, 20, 30, 45, 60, 120, 180, 240],
      daily: true,
      weeklyMonthlyFromDaily: true,
    },
    maxBarsPerRequest: 5000,
    adjustedToggle: true,
    extendedHours: false,
    reference: {
      search: true,
      searchTypeFilter: true,
      snapshot: true,
      dividends: false,
      splits: false,
      news: false,
      icons: false,
    },
    entitlements: null,
  }),

  app_build_info: () => ({
    version: "demo",
    buildDate: new Date().toISOString().slice(0, 10),
  }),

  broker_status: () => ({
    version: 1,
    brokers: [],
    active: null,
    activeName: null,
    pluginConnected: false,
    dataExchange: null,
    dataExchanges: [],
    tradingEnabled: false,
    state: null,
    notices: [],
  }),

  plugins_status: () => ({
    port: 0,
    listening: false,
    error: "demo mode — no plugins",
    plugins: [],
  }),

  // Stubs that return empty / null
  get_fundamentals: () => null,
  get_filings: () => [],
  get_latest_news: () => [],
  get_dividends: () => [],
  get_splits: () => [],
  screener_scan: () => [],
  screener_fields: () => [],
  screener_open: () => null,
  screener_close: () => null,
  community_token_get: () => null,
  app_update_status: () => ({ status: "up_to_date" }),
  set_chart_subscription: () => null,
  set_watchlist_subscription: () => null,
  post_webhook: () => null,
  alert_engine_claim: () => ({ claimed: true }),
  alert_engine_info: () => ({ rules: [] }),
  alert_engine_set: () => null,
  broker_set_active: () => null,
  broker_place: () => ({ error: "Demo mode: trading disabled" }),
  broker_modify: () => ({ error: "Demo mode: trading disabled" }),
  broker_cancel: () => ({ error: "Demo mode: trading disabled" }),
  broker_close_position: () => ({ error: "Demo mode: trading disabled" }),
  broker_set_position_brackets: () => null,
  broker_resolve_symbol: () => null,
  broker_watch_quotes: () => null,
  broker_watch_depth: () => null,
  broker_refresh_state: () => null,
  broker_instrument: () => null,
  plugin_set_settings: () => null,
  plugin_logs: () => [],
  plugin_set_capability: () => null,
  local_series_list: () => [],
  local_series_add: () => null,
  local_series_delete: () => null,
  local_series_get_bars: () => [],
  export_file_save: () => null,
  save_drawing_image: () => null,
  read_drawing_image: () => null,
  save_note_image: () => null,
  read_note_image: () => null,
  delete_note_image: () => null,
  assistant_chat: () => ({ error: "AI assistant not available in demo mode" }),
  app_zoom_get: () => 1,
  app_zoom_set: () => null,
  app_quit: () => null,
  clear_cache: () => null,
  get_economics: () => [],
  plugin_symbol_info: () => null,

  // v0.6.x new commands
  get_themes_index: () => ({
    asof: new Date().toISOString().slice(0, 10),
    priceThemesAsof: new Date().toISOString().slice(0, 10),
    categories: [],
    tags: [],
    micros: [],
    markets: [],
    priceThemes: [],
    companies: [],
  }),
  get_theme_company: () => null,
  server_clock: () => ({ utcMs: Date.now(), lag: 0 }),
  market_pass_set: () => null,
  market_pass_resume: () => null,
  market_tier_now: () => ({ tier: "delayed" }),
  search_economic: () => [],
  economic_sources: () => [],
  economic_countries: () => [],
  read_filing: () => null,
  get_revenue_breakdown: () => null,
  screener_custom_fields: () => [],
  screener_values: () => ({}),
  screener_progress: () => ({ done: true, progress: 1 }),
  local_series_save: () => null,
  local_series_read: () => [],
  local_series_rename: () => null,
  local_folder_pick: () => null,
  local_folder_scan: () => [],
  local_folder_read: () => [],
  downloads_default_folder: () => null,
  downloads_folder_pick: () => null,
  open_folder: () => null,
  get_ticks: () => [],
  watch_ticks: () => null,
  set_level1_subscription: () => null,
};

/** Run a command locally. Unknown commands return null. */
export async function call(cmd: string, args: Args = {}): Promise<unknown> {
  const h = HANDLERS[cmd];
  if (h) return h(args);
  console.debug(`[demo] unhandled command: ${cmd}`, args);
  return null;
}

// ── Events ───────────────────────────────────────────────────────────────────

type Handler = (payload: unknown) => void;
const handlers = new Map<string, Set<Handler>>();

export function onServerEvent(name: string, fn: Handler): () => void {
  let set = handlers.get(name);
  if (!set) handlers.set(name, (set = new Set()));
  set.add(fn);
  return () => { set!.delete(fn); };
}

function fire(event: string, payload: unknown): void {
  for (const fn of handlers.get(event) ?? []) {
    try { fn(payload); } catch (e) { console.error(`[demo] ${event} handler failed`, e); }
  }
}

// Fire startup events once the page is ready
if (typeof window !== "undefined") {
  window.addEventListener("load", () => {
    // Let the app bootstrap first
    setTimeout(() => {
      fire("provider-capabilities", {
        name: "gateway",
        resolutions: {
          seconds: [],
          minutes: [1, 2, 3, 5, 10, 15, 20, 30, 45, 60, 120, 180, 240],
          daily: true,
          weeklyMonthlyFromDaily: true,
        },
        maxBarsPerRequest: 5000,
        adjustedToggle: true,
        extendedHours: false,
        reference: {
          search: true, searchTypeFilter: true, snapshot: true,
          dividends: false, splits: false, news: false, icons: false,
        },
        entitlements: null,
      });
      fire("broker-status", {
        version: 1,
        brokers: [],
        active: null,
        activeName: null,
        pluginConnected: false,
        dataExchange: null,
        dataExchanges: [],
        tradingEnabled: false,
        state: null,
        notices: [],
      });
    }, 500);
  });
}
