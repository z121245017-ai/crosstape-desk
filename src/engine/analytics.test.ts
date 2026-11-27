// SPDX-License-Identifier: MIT
import { describe, expect, it } from "vitest";
import {
  buildDeskBriefing,
  buildHtmlNewsletter,
  buildOpportunitiesCsv,
  buildOrderbookDepthProfile,
  buildWebhookPayload,
  computeSoloBusinessModel,
  scoreOpportunities,
  simulateOrderExecution,
} from "./analytics";
import { DEMO_BASELINE_BUNDLE } from "../api/sosovalueClient";
import type { SoDexOrderbook, SoDexPerpTicker } from "../api/sodexClient";

const SAMPLE_PERPS: SoDexPerpTicker[] = [
  {
    symbol: "BTC-USD",
    lastPx: 60995,
    openPx: 59881,
    highPx: 61000,
    lowPx: 59881,
    volume: 120,
    quoteVolume: 7_300_000,
    changePct: 1.86,
    askPx: 60735,
    askSz: 2.5,
    bidPx: 60721,
    bidSz: 2.5,
    fundingRate: 0.00018, // ~19.7% APR
    indexPrice: 60754,
    markPrice: 60850, // +15.8 bps basis
    openInterest: 96.6,
    assetClass: "CRYPTO",
  },
  {
    symbol: "NVDA-USD",
    lastPx: 142.5,
    openPx: 140.0,
    highPx: 143.0,
    lowPx: 139.5,
    volume: 5000,
    quoteVolume: 712_500,
    changePct: 1.78,
    askPx: 142.56,
    askSz: 200,
    bidPx: 142.44,
    bidSz: 200,
    fundingRate: 0.00004,
    indexPrice: 142.2,
    markPrice: 142.5,
    openInterest: 1500,
    assetClass: "EQUITY_RWA",
  },
];

const SAMPLE_BOOK: SoDexOrderbook = {
  symbol: "BTC-USD",
  network: "mainnet",
  blockHeight: 306020330,
  blockTime: 1795700643847,
  bids: [
    { price: 60720, size: 1.0 },
    { price: 60700, size: 2.0 },
  ],
  asks: [
    { price: 60730, size: 0.5 },
    { price: 60760, size: 1.5 },
    { price: 61200, size: 3.0 },
  ],
};

const DEFAULT_GUARDRAILS = {
  maxSlippageBps: 25,
  maxSpreadBps: 15,
  maxFundingAprPct: 65,
  maxNotionalUsd: 50_000,
};

describe("CrossTape Desk Quant, Guardrail & Business Engine", () => {
  it("scores crypto and tokenized-equity opportunities with basis & annualized carry", () => {
    const scored = scoreOpportunities(SAMPLE_PERPS);
    expect(scored).toHaveLength(2);
    expect(scored[0].symbol).toBe("BTC-USD");
    expect(scored[0].fundingAprPct).toBeCloseTo(19.71, 1);
    expect(scored[0].basisBps).toBeGreaterThan(15);
    expect(scored[0].action).toBe("BASIS_ARB");
  });

  it("classifies positive funding carry as SHORT_CARRY and negative funding as LONG_CARRY", () => {
    const carryPerps: SoDexPerpTicker[] = [
      {
        ...SAMPLE_PERPS[0],
        symbol: "ETH-USD",
        markPrice: 3000,
        indexPrice: 3000,
        bidPx: 2999.5,
        askPx: 3000.5,
        fundingRate: 0.00025, // +27.375% APR
      },
      {
        ...SAMPLE_PERPS[0],
        symbol: "SOL-USD",
        markPrice: 150,
        indexPrice: 150,
        bidPx: 149.95,
        askPx: 150.05,
        fundingRate: -0.00015, // -16.425% APR
      },
    ];
    const scored = scoreOpportunities(carryPerps);
    const eth = scored.find((s) => s.symbol === "ETH-USD")!;
    const sol = scored.find((s) => s.symbol === "SOL-USD")!;
    expect(eth.action).toBe("SHORT_CARRY");
    expect(sol.action).toBe("LONG_CARRY");
  });

  it("clamps opportunity score within [0, 100] and marks illiquid pairs as WATCH", () => {
    const illiquid: SoDexPerpTicker = {
      ...SAMPLE_PERPS[0],
      symbol: "THIN-USD",
      bidPx: 0,
      askPx: 0,
      fundingRate: 0.01,
      markPrice: 100,
      indexPrice: 90,
      openInterest: 10,
    };
    const [res] = scoreOpportunities([illiquid]);
    expect(res.spreadBps).toBe(999);
    expect(res.action).toBe("WATCH");
    expect(res.opportunityScore).toBeGreaterThanOrEqual(0);
    expect(res.opportunityScore).toBeLessThanOrEqual(100);
  });

  it("approves clean BUY L2 orderbook ticket within slippage, spread, and notional caps", () => {
    const sim = simulateOrderExecution(SAMPLE_BOOK, "BUY", 20_000, 12, DEFAULT_GUARDRAILS);
    expect(sim.verdict).toBe("APPROVED");
    expect(sim.violations).toHaveLength(0);
    expect(sim.fillRatioPct).toBeCloseTo(100, 1);
    expect(sim.slippageBps).toBeLessThan(10);
    expect(sim.levelsConsumed).toBe(1);
    expect(sim.eip712Preview.humanConfirmRequired).toBe("YES");
  });

  it("walks multi-level SELL bids accurately and computes downward-protected limitPrice", () => {
    const sim = simulateOrderExecution(SAMPLE_BOOK, "SELL", 100_000, 8, {
      ...DEFAULT_GUARDRAILS,
      maxNotionalUsd: 150_000,
    });
    expect(sim.verdict).toBe("APPROVED");
    expect(sim.levelsConsumed).toBe(2);
    expect(sim.vwapPrice).toBeLessThan(60720);
    expect(sim.vwapPrice).toBeGreaterThan(60700);
    expect(Number(sim.eip712Preview.limitPrice)).toBeLessThan(sim.vwapPrice);
  });

  it("blocks oversized or high-slippage tickets deterministically", () => {
    const sim = simulateOrderExecution(SAMPLE_BOOK, "BUY", 180_000, 80, DEFAULT_GUARDRAILS);
    expect(sim.verdict).toBe("BLOCKED");
    expect(sim.violations.length).toBeGreaterThanOrEqual(3);
    expect(sim.violations.some((v) => v.includes("position cap"))).toBe(true);
    expect(sim.violations.some((v) => v.includes("Funding crowding"))).toBe(true);
  });

  it("blocks when L2 book lacks sufficient depth to fill 99.5% of ticket", () => {
    const sim = simulateOrderExecution(SAMPLE_BOOK, "SELL", 500_000, 5, {
      ...DEFAULT_GUARDRAILS,
      maxNotionalUsd: 1_000_000,
      maxSlippageBps: 500,
    });
    expect(sim.verdict).toBe("BLOCKED");
    expect(sim.fillRatioPct).toBeLessThan(99.5);
    expect(sim.violations.some((v) => v.includes("Insufficient L2 book depth"))).toBe(true);
  });

  it("blocks when top-of-book spread exceeds maxSpreadBps guardrail", () => {
    const wideBook: SoDexOrderbook = {
      ...SAMPLE_BOOK,
      bids: [{ price: 60000, size: 5 }],
      asks: [{ price: 60500, size: 5 }],
    };
    const sim = simulateOrderExecution(wideBook, "BUY", 10_000, 5, {
      ...DEFAULT_GUARDRAILS,
      maxSlippageBps: 200,
      maxSpreadBps: 20,
    });
    expect(sim.verdict).toBe("BLOCKED");
    expect(sim.violations.some((v) => v.includes("Top-of-book spread"))).toBe(true);
  });

  it("synthesizes a publishable one-person desk newsletter brief in RWA_CRYPTO_DIVERGENCE regime", () => {
    const scored = scoreOpportunities(SAMPLE_PERPS);
    const brief = buildDeskBriefing(
      { ...DEMO_BASELINE_BUNDLE, fetchedAt: "2026-11-26T14:30:00Z" },
      scored,
      "mainnet",
      306020330
    );
    expect(brief.etf3dNetFlowUsd).toBeGreaterThan(300_000_000);
    expect(brief.regime).toBe("RWA_CRYPTO_DIVERGENCE");
    expect(brief.markdownNewsletter).toContain("BTC-USD");
    expect(brief.markdownNewsletter).toContain("306,020,330");
  });

  it("detects CROWDED_CARRY and DEFENSIVE_HEDGE macro regimes accurately", () => {
    const crowded = scoreOpportunities([{ ...SAMPLE_PERPS[0], fundingRate: 0.0006 }]);
    const briefCrowded = buildDeskBriefing(
      { ...DEMO_BASELINE_BUNDLE, fetchedAt: "2026-11-27T00:00:00Z" },
      crowded,
      "mainnet",
      100
    );
    expect(briefCrowded.regime).toBe("CROWDED_CARRY");

    const outflowBundle = {
      ...DEMO_BASELINE_BUNDLE,
      fetchedAt: "2026-11-27T00:00:00Z",
      etfFlows: DEMO_BASELINE_BUNDLE.etfFlows.map((f) => ({ ...f, totalNetInflowUsd: -50_000_000 })),
    };
    const briefDef = buildDeskBriefing(outflowBundle, [scoreOpportunities([SAMPLE_PERPS[1]])[0]], "mainnet", 100);
    expect(briefDef.regime).toBe("DEFENSIVE_HEDGE");
  });

  it("computes solo-operator unit economics accurately within SoSoValue 100k free API quota", () => {
    const model = computeSoloBusinessModel({
      paidSubscribers: 120,
      subscriptionPriceUsd: 49,
      referredTraders: 35,
      avgTraderMonthlyVolumeUsd: 250_000,
      builderRebateBps: 3,
      proApiSeats: 15,
      proApiPriceUsd: 149,
      dailyBriefsPublished: 2,
    });
    expect(model.newsletterMrrUsd).toBe(5880);
    expect(model.builderRebateMrrUsd).toBeCloseTo(2625, 2);
    expect(model.apiTierMrrUsd).toBe(2235);
    expect(model.totalMrrUsd).toBeCloseTo(10740, 2);
    expect(model.projectedArrUsd).toBeCloseTo(128880, 2);
    expect(model.estimatedInfraCostUsd).toBe(0);
    expect(model.netMarginPct).toBe(100);
    expect(model.sosoQuotaUtilizationPct).toBeLessThan(5);
  });

  it("handles zero-revenue inputs safely without NaN or negative margin", () => {
    const zero = computeSoloBusinessModel({
      paidSubscribers: 0,
      subscriptionPriceUsd: 0,
      referredTraders: 0,
      avgTraderMonthlyVolumeUsd: 0,
      builderRebateBps: 0,
      proApiSeats: 0,
      proApiPriceUsd: 0,
      dailyBriefsPublished: 1,
    });
    expect(zero.totalMrrUsd).toBe(0);
    expect(zero.netMarginPct).toBe(0);
  });

  it("renders a self-contained HTML subscriber newsletter with proper HTML escaping", () => {
    const scored = scoreOpportunities(SAMPLE_PERPS);
    const brief = buildDeskBriefing(
      { ...DEMO_BASELINE_BUNDLE, fetchedAt: "2026-11-27T00:00:00Z" },
      scored,
      "mainnet",
      306055011
    );
    const model = computeSoloBusinessModel({
      paidSubscribers: 50,
      subscriptionPriceUsd: 49,
      referredTraders: 10,
      avgTraderMonthlyVolumeUsd: 100_000,
      builderRebateBps: 3,
      proApiSeats: 5,
      proApiPriceUsd: 149,
      dailyBriefsPublished: 2,
    });
    const html = buildHtmlNewsletter(
      { ...brief, headline: "BTC <script>alert(1)</script> & ETF flows" },
      model
    );
    expect(html).toContain("<!doctype html>");
    expect(html).not.toContain("<script>");
    expect(html).toContain("&lt;script&gt;");
    expect(html).toContain("306,055,011");
  });

  it("builds monotonic cumulative L2 orderbook depth profile and exact imbalance ratio", () => {
    const profile = buildOrderbookDepthProfile(SAMPLE_BOOK);
    expect(profile.bids).toHaveLength(2);
    expect(profile.asks).toHaveLength(3);
    expect(profile.bids[1].cumulativeUsd).toBeGreaterThan(profile.bids[0].cumulativeUsd);
    expect(profile.asks[2].cumulativeUsd).toBeGreaterThan(profile.asks[1].cumulativeUsd);
    expect(profile.midPrice).toBeCloseTo(60725, 2);
    // Bids = 60720*1 + 60700*2 = 182,120; Asks = 60730*0.5 + 60760*1.5 + 61200*3 = 305,105 -> ask-heavy (<0)
    expect(profile.totalBidUsd).toBeCloseTo(182_120, 1);
    expect(profile.totalAskUsd).toBeCloseTo(305_105, 1);
    expect(profile.imbalancePct).toBeLessThan(0);
    expect(profile.imbalancePct).toBeGreaterThan(-100);
  });

  it("returns zero-safe depth profile when orderbook is null or empty", () => {
    const nullProfile = buildOrderbookDepthProfile(null);
    expect(nullProfile.midPrice).toBe(0);
    expect(nullProfile.imbalancePct).toBe(0);
    expect(nullProfile.bids).toHaveLength(0);

    const emptyProfile = buildOrderbookDepthProfile({ ...SAMPLE_BOOK, bids: [], asks: [] });
    expect(emptyProfile.maxCumulativeUsd).toBe(0);
    expect(emptyProfile.totalBidUsd).toBe(0);
  });

  it("generates schema-versioned Pro Signal Webhook JSON payload capped at top 5 signals", () => {
    const manyPerps = Array.from({ length: 8 }, (_, idx) => ({
      ...SAMPLE_PERPS[0],
      symbol: `ASSET${idx}-USD`,
      fundingRate: 0.0001 * (idx + 1),
    }));
    const scored = scoreOpportunities(manyPerps);
    const brief = buildDeskBriefing(
      { ...DEMO_BASELINE_BUNDLE, fetchedAt: "2026-11-27T02:00:00Z" },
      scored,
      "mainnet",
      306088000
    );
    const biz = computeSoloBusinessModel({
      paidSubscribers: 120,
      subscriptionPriceUsd: 49,
      referredTraders: 35,
      avgTraderMonthlyVolumeUsd: 250_000,
      builderRebateBps: 3,
      proApiSeats: 15,
      proApiPriceUsd: 149,
      dailyBriefsPublished: 2,
    });
    const payload = buildWebhookPayload(brief, scored, SAMPLE_BOOK, biz, "mainnet", "2026-11-27T02:00:00Z");
    expect(payload.schema).toBe("crosstape.signal.v1");
    expect(payload.venue.network).toBe("MAINNET");
    expect(payload.venue.valueChainBlockHeight).toBe(306020330);
    expect(payload.topSignals).toHaveLength(5);
    expect(payload.topSignals[0].rank).toBe(1);
    expect(payload.selectedBookDepth?.symbol).toBe("BTC-USD");
    expect(payload.deskUnitEconomics.projectedMrrUsd).toBe(10740);
  });

  it("handles null orderbook safely when generating Pro Webhook JSON payload", () => {
    const scored = scoreOpportunities(SAMPLE_PERPS);
    const brief = buildDeskBriefing(
      { ...DEMO_BASELINE_BUNDLE, fetchedAt: "2026-11-27T02:00:00Z" },
      scored,
      "testnet",
      0
    );
    const biz = computeSoloBusinessModel({
      paidSubscribers: 10,
      subscriptionPriceUsd: 49,
      referredTraders: 0,
      avgTraderMonthlyVolumeUsd: 0,
      builderRebateBps: 0,
      proApiSeats: 1,
      proApiPriceUsd: 149,
      dailyBriefsPublished: 1,
    });
    const payload = buildWebhookPayload(brief, scored, null, biz, "testnet", "2026-11-27T02:00:00Z");
    expect(payload.selectedBookDepth).toBeNull();
    expect(payload.venue.valueChainBlockHeight).toBe(0);
    expect(payload.topSignals).toHaveLength(2);
  });

  it("exports RFC-4180 CSV signal feed and neutralizes spreadsheet formula prefixes", () => {
    const scored = scoreOpportunities(SAMPLE_PERPS);
    const hostile = [
      {
        ...scored[0],
        rationale: '=HYPERLINK("http://evil.test","click"), fast "arb"',
      },
    ];
    const csv = buildOpportunitiesCsv(hostile);
    const lines = csv.split("\n");
    expect(lines).toHaveLength(2);
    expect(lines[0]).toBe(
      "symbol,assetClass,action,opportunityScore,markPrice,indexPrice,basisBps,fundingAprPct,spreadBps,openInterestUsd,rationale"
    );
    expect(lines[1]).toContain("\"'=HYPERLINK(\"\"http://evil.test\"\",\"\"click\"\"), fast \"\"arb\"\"\"");
  });

  it("computes positive bid-heavy imbalance when bid liquidity exceeds ask liquidity", () => {
    const bidHeavy: SoDexOrderbook = {
      ...SAMPLE_BOOK,
      bids: [{ price: 100, size: 1000 }],
      asks: [{ price: 101, size: 100 }],
    };
    const profile = buildOrderbookDepthProfile(bidHeavy);
    expect(profile.imbalancePct).toBeGreaterThan(80);
  });

  it("respects maxLevels truncation when profiling deep orderbooks", () => {
    const deep: SoDexOrderbook = {
      ...SAMPLE_BOOK,
      bids: Array.from({ length: 20 }, (_, i) => ({ price: 100 - i * 0.1, size: 1 })),
      asks: Array.from({ length: 20 }, (_, i) => ({ price: 101 + i * 0.1, size: 1 })),
    };
    const profile = buildOrderbookDepthProfile(deep, 5);
    expect(profile.bids).toHaveLength(5);
    expect(profile.asks).toHaveLength(5);
  });
});
