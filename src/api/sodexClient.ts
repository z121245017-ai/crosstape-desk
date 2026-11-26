// SPDX-License-Identifier: MIT
// Live SoDEX Mainnet & Testnet REST v1 Client (CORS-enabled public market data)

export const SODEX_ENDPOINTS = {
  mainnet: "https://mainnet-gw.sodex.dev/api/v1",
  testnet: "https://testnet-gw.sodex.dev/api/v1",
} as const;

export type SoDexNetwork = keyof typeof SODEX_ENDPOINTS;

export type SoDexPerpTicker = {
  symbol: string;
  lastPx: number;
  openPx: number;
  highPx: number;
  lowPx: number;
  volume: number;
  quoteVolume: number;
  changePct: number;
  askPx: number;
  askSz: number;
  bidPx: number;
  bidSz: number;
  fundingRate: number; // per 8h or interval rate
  indexPrice: number;
  markPrice: number;
  openInterest: number;
  assetClass: "CRYPTO" | "EQUITY_RWA";
};

export type SoDexSpotTicker = {
  symbol: string;
  lastPx: number;
  openPx: number;
  changePct: number;
  volume: number;
  quoteVolume: number;
};

export type OrderbookLevel = {
  price: number;
  size: number;
};

export type SoDexOrderbook = {
  symbol: string;
  network: SoDexNetwork;
  blockHeight: number;
  blockTime: number;
  bids: OrderbookLevel[];
  asks: OrderbookLevel[];
};

const EQUITY_PREFIXES = new Set([
  "NVDA", "AAPL", "MSFT", "GOOGL", "META", "AMZN", "TSLA", "ORCL", "COIN",
  "MSTR", "PLTR", "AMD", "INTC", "NFLX", "TTWO", "CRCL", "HOOD", "SPY", "QQQ",
]);

function classifyPerpAsset(symbol: string): "CRYPTO" | "EQUITY_RWA" {
  const base = symbol.split("-")[0]?.toUpperCase() ?? "";
  return EQUITY_PREFIXES.has(base) ? "EQUITY_RWA" : "CRYPTO";
}

function n(v: unknown): number {
  const parsed = Number(v ?? 0);
  return Number.isFinite(parsed) ? parsed : 0;
}

export async function fetchSoDexSnapshot(
  network: SoDexNetwork = "mainnet",
  fetchImpl: typeof fetch = fetch
): Promise<{
  network: SoDexNetwork;
  timestamp: number;
  perps: SoDexPerpTicker[];
  spots: SoDexSpotTicker[];
}> {
  const base = SODEX_ENDPOINTS[network];
  const [perpRes, spotRes] = await Promise.all([
    fetchImpl(`${base}/perps/markets/tickers`, { headers: { Accept: "application/json" } }),
    fetchImpl(`${base}/spot/markets/tickers`, { headers: { Accept: "application/json" } }),
  ]);

  if (!perpRes.ok) throw new Error(`SoDEX ${network} perps HTTP ${perpRes.status}`);
  const perpJson = await perpRes.json();
  const spotJson = spotRes.ok ? await spotRes.json() : { data: [] };

  const perps: SoDexPerpTicker[] = (Array.isArray(perpJson?.data) ? perpJson.data : [])
    .map((r: Record<string, unknown>) => ({
      symbol: String(r.symbol ?? ""),
      lastPx: n(r.lastPx),
      openPx: n(r.openPx),
      highPx: n(r.highPx),
      lowPx: n(r.lowPx),
      volume: n(r.volume),
      quoteVolume: n(r.quoteVolume),
      changePct: n(r.changePct),
      askPx: n(r.askPx),
      askSz: n(r.askSz),
      bidPx: n(r.bidPx),
      bidSz: n(r.bidSz),
      fundingRate: n(r.fundingRate),
      indexPrice: n(r.indexPrice),
      markPrice: n(r.markPrice),
      openInterest: n(r.openInterest),
      assetClass: classifyPerpAsset(String(r.symbol ?? "")),
    }))
    .filter((p: SoDexPerpTicker) => p.symbol && (p.markPrice > 0 || p.lastPx > 0));

  const spots: SoDexSpotTicker[] = (Array.isArray(spotJson?.data) ? spotJson.data : [])
    .map((r: Record<string, unknown>) => {
      const lastPx = n(r.lastPx);
      const openPx = n(r.openPx);
      const changePct =
        r.changePct !== undefined
          ? n(r.changePct)
          : openPx > 0
            ? ((lastPx - openPx) / openPx) * 100
            : 0;
      return {
        symbol: String(r.symbol ?? ""),
        lastPx,
        openPx,
        changePct,
        volume: n(r.volume),
        quoteVolume: n(r.quoteVolume),
      };
    })
    .filter((s: SoDexSpotTicker) => s.symbol && s.lastPx > 0);

  return {
    network,
    timestamp: Number(perpJson?.timestamp ?? Date.now()),
    perps,
    spots,
  };
}

export async function fetchSoDexOrderbook(
  symbol: string,
  network: SoDexNetwork = "mainnet",
  fetchImpl: typeof fetch = fetch
): Promise<SoDexOrderbook> {
  const base = SODEX_ENDPOINTS[network];
  const res = await fetchImpl(
    `${base}/perps/markets/${encodeURIComponent(symbol)}/orderbook`,
    { headers: { Accept: "application/json" } }
  );
  if (!res.ok) throw new Error(`Orderbook ${symbol} HTTP ${res.status}`);
  const json = await res.json();
  const d = json?.data ?? {};

  const parseLevels = (arr: unknown): OrderbookLevel[] =>
    Array.isArray(arr)
      ? arr
          .map((row) =>
            Array.isArray(row)
              ? { price: n(row[0]), size: n(row[1]) }
              : { price: 0, size: 0 }
          )
          .filter((l) => l.price > 0 && l.size > 0)
      : [];

  return {
    symbol,
    network,
    blockHeight: n(d.blockHeight),
    blockTime: n(d.blockTime),
    bids: parseLevels(d.bids),
    asks: parseLevels(d.asks),
  };
}
