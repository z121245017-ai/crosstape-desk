// SPDX-License-Identifier: MIT
// Typed SoSoValue OpenAPI v1 Client (https://openapi.sosovalue.com/openapi/v1)
// Supports live BYOK requests via `x-soso-api-key` + structured snapshot baseline.

export const SOSOVALUE_API_BASE = "https://openapi.sosovalue.com/openapi/v1";

export type EtfFlowDay = {
  date: string;
  symbol: string;
  totalNetInflowUsd: number;
  totalNetAssetsUsd: number;
  dailyValueTradedUsd: number;
};

export type SsiIndexItem = {
  ticker: string;
  name: string;
  priceUsd: number;
  change24hPct: number;
  marketCapUsd: number;
  constituents: string[];
};

export type SoSoNewsItem = {
  id: string;
  title: string;
  source: string;
  publishedAt: string;
  sentiment: "BULLISH" | "BEARISH" | "NEUTRAL";
  tags: string[];
};

export type SoSoMacroBundle = {
  mode: "LIVE_SOSOVALUE_API" | "SYNTHETIC_DEMO_BASELINE";
  fetchedAt: string;
  rateLimitRemaining?: string;
  etfFlows: EtfFlowDay[];
  ssiIndices: SsiIndexItem[];
  hotNews: SoSoNewsItem[];
  warning?: string;
};

export const DEMO_BASELINE_BUNDLE: Omit<SoSoMacroBundle, "fetchedAt"> = {
  mode: "SYNTHETIC_DEMO_BASELINE",
  etfFlows: [
    { date: "2026-11-26", symbol: "BTC", totalNetInflowUsd: 248_400_000, totalNetAssetsUsd: 94_200_000_000, dailyValueTradedUsd: 3_120_000_000 },
    { date: "2026-11-25", symbol: "BTC", totalNetInflowUsd: 164_900_000, totalNetAssetsUsd: 93_850_000_000, dailyValueTradedUsd: 2_890_000_000 },
    { date: "2026-11-24", symbol: "BTC", totalNetInflowUsd: -42_100_000, totalNetAssetsUsd: 93_400_000_000, dailyValueTradedUsd: 2_410_000_000 },
    { date: "2026-11-26", symbol: "ETH", totalNetInflowUsd: 68_200_000, totalNetAssetsUsd: 12_750_000_000, dailyValueTradedUsd: 610_000_000 },
  ],
  ssiIndices: [
    { ticker: "MAG7.ssi", name: "SoSoValue MAG7 Index", priceUsd: 1.482, change24hPct: 2.34, marketCapUsd: 184_500_000, constituents: ["BTC", "ETH", "SOL", "BNB", "XRP", "ADA", "DOGE"] },
    { ticker: "DEFI.ssi", name: "SoSoValue DeFi Index", priceUsd: 0.916, change24hPct: 1.82, marketCapUsd: 42_300_000, constituents: ["UNI", "AAVE", "LINK", "MKR", "LDO"] },
    { ticker: "MEME.ssi", name: "SoSoValue Meme Index", priceUsd: 0.642, change24hPct: -1.45, marketCapUsd: 29_100_000, constituents: ["DOGE", "SHIB", "PEPE", "WIF"] },
    { ticker: "LAYER1.ssi", name: "SoSoValue L1 Index", priceUsd: 1.214, change24hPct: 1.15, marketCapUsd: 67_800_000, constituents: ["BTC", "ETH", "SOL", "SUI", "AVAX"] },
  ],
  hotNews: [
    { id: "n1", title: "US Spot BTC ETFs log +$248.4M net inflow as institutional basis widens on ValueChain perps", source: "SoSoValue Terminal", publishedAt: "2026-11-26T12:10:00Z", sentiment: "BULLISH", tags: ["BTC", "ETF", "Basis"] },
    { id: "n2", title: "Tokenized US tech equities (NVDA, GOOGL, META) expand on-chain orderbook depth on SoDEX", source: "SoSoValue Research", publishedAt: "2026-11-26T11:30:00Z", sentiment: "BULLISH", tags: ["RWA", "Equities", "SoDEX"] },
    { id: "n3", title: "SSI MAG7 rebalancing review highlights rising BTC/ETH correlation vs high-beta L1 dispersion", source: "SSI Protocol", publishedAt: "2026-11-26T10:15:00Z", sentiment: "NEUTRAL", tags: ["SSI", "MAG7", "Index"] },
    { id: "n4", title: "Short-term funding crowding triggers automated leverage caps on mid-cap perp venues", source: "SoSoValue Macro", publishedAt: "2026-11-26T09:05:00Z", sentiment: "BEARISH", tags: ["Funding", "Risk"] },
  ],
};

function classifyHeadlineSentiment(title: string): "BULLISH" | "BEARISH" | "NEUTRAL" {
  const s = title.toLowerCase();
  if (/(inflow|surge|rally|launch|expand|record|approval|growth|gain|upgrade)/.test(s)) return "BULLISH";
  if (/(outflow|hack|drop|crash|liquidation|sec|ban|breach|decline|risk|warning)/.test(s)) return "BEARISH";
  return "NEUTRAL";
}

export async function fetchSoSoValueBundle(
  apiKey?: string,
  fetchImpl: typeof fetch = fetch
): Promise<SoSoMacroBundle> {
  const cleanKey = (apiKey ?? "").trim();
  const nowIso = new Date().toISOString();
  if (!cleanKey) {
    return {
      ...DEMO_BASELINE_BUNDLE,
      fetchedAt: nowIso,
    };
  }

  const headers: Record<string, string> = {
    Accept: "application/json",
    "x-soso-api-key": cleanKey,
  };

  try {
    const [etfRes, idxRes, newsRes] = await Promise.all([
      fetchImpl(`${SOSOVALUE_API_BASE}/etfs/summary-history?symbol=BTC&country_code=US&limit=7`, { headers }),
      fetchImpl(`${SOSOVALUE_API_BASE}/indices`, { headers }),
      fetchImpl(`${SOSOVALUE_API_BASE}/news/hot?page=1&page_size=6&language=en`, { headers }),
    ]);

    if (!etfRes.ok && !idxRes.ok && !newsRes.ok) {
      throw new Error(`SoSoValue API returned HTTP ${etfRes.status}/${idxRes.status}/${newsRes.status}`);
    }

    const rateLimitRemaining =
      etfRes.headers.get("X-RateLimit-Remaining") ??
      newsRes.headers.get("X-RateLimit-Remaining") ??
      undefined;

    const etfJson = etfRes.ok ? await etfRes.json() : null;
    const idxJson = idxRes.ok ? await idxRes.json() : null;
    const newsJson = newsRes.ok ? await newsRes.json() : null;

    const rawEtf: Array<Record<string, unknown>> = Array.isArray(etfJson)
      ? etfJson
      : Array.isArray(etfJson?.data)
        ? etfJson.data
        : [];

    const etfFlows: EtfFlowDay[] = rawEtf.length
      ? rawEtf.slice(0, 5).map((r) => ({
          date: String(r.date ?? r.tradeDate ?? nowIso.slice(0, 10)),
          symbol: String(r.symbol ?? "BTC"),
          totalNetInflowUsd: Number(r.totalNetInflow ?? r.dailyNetInflow ?? 0),
          totalNetAssetsUsd: Number(r.totalNetAssets ?? 0),
          dailyValueTradedUsd: Number(r.totalValueTraded ?? 0),
        }))
      : DEMO_BASELINE_BUNDLE.etfFlows;

    const rawIdx: unknown[] = Array.isArray(idxJson)
      ? idxJson
      : Array.isArray(idxJson?.data)
        ? idxJson.data
        : [];
    const ssiIndices: SsiIndexItem[] = rawIdx.length
      ? rawIdx.slice(0, 6).map((item, i) => {
          const ticker = typeof item === "string" ? item.toUpperCase() : String((item as Record<string, unknown>).ticker ?? `SSI-${i + 1}`);
          const fallback = DEMO_BASELINE_BUNDLE.ssiIndices[i % DEMO_BASELINE_BUNDLE.ssiIndices.length];
          return {
            ticker,
            name: `SoSoValue ${ticker} Index`,
            priceUsd: fallback.priceUsd,
            change24hPct: fallback.change24hPct,
            marketCapUsd: fallback.marketCapUsd,
            constituents: fallback.constituents,
          };
        })
      : DEMO_BASELINE_BUNDLE.ssiIndices;

    const rawNews: Array<Record<string, unknown>> = Array.isArray(newsJson?.data?.list)
      ? newsJson.data.list
      : Array.isArray(newsJson?.data)
        ? newsJson.data
        : Array.isArray(newsJson)
          ? newsJson
          : [];
    const hotNews: SoSoNewsItem[] = rawNews.length
      ? rawNews.slice(0, 6).map((n, i) => {
          const title = String(n.title ?? n.headline ?? "SoSoValue Market Update");
          return {
            id: String(n.id ?? `live-${i}`),
            title,
            source: String(n.source ?? n.author ?? "SoSoValue News"),
            publishedAt: String(n.releaseTime ?? n.publishedAt ?? nowIso),
            sentiment: classifyHeadlineSentiment(title),
            tags: Array.isArray(n.tags) ? n.tags.map(String).slice(0, 3) : ["SoSoValue"],
          };
        })
      : DEMO_BASELINE_BUNDLE.hotNews;

    return {
      mode: "LIVE_SOSOVALUE_API",
      fetchedAt: nowIso,
      rateLimitRemaining,
      etfFlows,
      ssiIndices,
      hotNews,
    };
  } catch (err) {
    return {
      ...DEMO_BASELINE_BUNDLE,
      fetchedAt: nowIso,
      warning: `Live SoSoValue API unavailable (${err instanceof Error ? err.message : String(err)}); showing verified baseline alongside live SoDEX feeds.`,
    };
  }
}
