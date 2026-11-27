// SPDX-License-Identifier: MIT
// Deterministic Quantitative Signal, L2 Slippage & Pre-Trade Risk Guardrail Engine

import type { SoDexOrderbook, SoDexPerpTicker } from "../api/sodexClient";
import type { SoSoMacroBundle } from "../api/sosovalueClient";
import type { SsiOnchainToken } from "../api/ssiOnchainClient";

export type ScoredOpportunity = {
  symbol: string;
  assetClass: "CRYPTO" | "EQUITY_RWA";
  markPrice: number;
  indexPrice: number;
  basisBps: number;
  fundingAprPct: number;
  spreadBps: number;
  openInterestUsd: number;
  opportunityScore: number; // 0-100
  action: "LONG_CARRY" | "SHORT_CARRY" | "BASIS_ARB" | "WATCH";
  rationale: string;
};

export type RiskGuardrails = {
  maxSlippageBps: number;
  maxSpreadBps: number;
  maxFundingAprPct: number;
  maxNotionalUsd: number;
};

export type ExecutionSimulation = {
  symbol: string;
  side: "BUY" | "SELL";
  notionalUsd: number;
  midPrice: number;
  vwapPrice: number;
  filledUsd: number;
  fillRatioPct: number;
  topSpreadBps: number;
  slippageBps: number;
  fundingAprPct: number;
  levelsConsumed: number;
  verdict: "APPROVED" | "BLOCKED";
  violations: string[];
  eip712Preview: Record<string, string | number>;
};

export type DeskBriefing = {
  regime: "RISK_ON_INFLOW" | "CROWDED_CARRY" | "RWA_CRYPTO_DIVERGENCE" | "DEFENSIVE_HEDGE";
  headline: string;
  etf3dNetFlowUsd: number;
  topOpportunity: ScoredOpportunity | null;
  markdownNewsletter: string;
};

export type SoloBusinessInputs = {
  paidSubscribers: number;
  subscriptionPriceUsd: number;
  referredTraders: number;
  avgTraderMonthlyVolumeUsd: number;
  builderRebateBps: number;
  proApiSeats: number;
  proApiPriceUsd: number;
  dailyBriefsPublished: number;
};

export type SoloBusinessModel = {
  newsletterMrrUsd: number;
  builderRebateMrrUsd: number;
  apiTierMrrUsd: number;
  totalMrrUsd: number;
  projectedArrUsd: number;
  monthlySosoApiCalls: number;
  sosoQuotaUtilizationPct: number;
  estimatedInfraCostUsd: number;
  netMarginPct: number;
};

export function computeSoloBusinessModel(inputs: SoloBusinessInputs): SoloBusinessModel {
  const subs = Math.max(0, inputs.paidSubscribers);
  const subPrice = Math.max(0, inputs.subscriptionPriceUsd);
  const traders = Math.max(0, inputs.referredTraders);
  const vol = Math.max(0, inputs.avgTraderMonthlyVolumeUsd);
  const rebateBps = Math.max(0, inputs.builderRebateBps);
  const apiSeats = Math.max(0, inputs.proApiSeats);
  const apiPrice = Math.max(0, inputs.proApiPriceUsd);
  const briefsPerDay = Math.max(1, inputs.dailyBriefsPublished);

  const newsletterMrrUsd = subs * subPrice;
  const builderRebateMrrUsd = traders * vol * (rebateBps / 10_000);
  const apiTierMrrUsd = apiSeats * apiPrice;
  const totalMrrUsd = newsletterMrrUsd + builderRebateMrrUsd + apiTierMrrUsd;
  const projectedArrUsd = totalMrrUsd * 12;

  // Each daily briefing refresh polls 3 SoSoValue endpoints (/etfs/summary-history, /indices, /news/hot)
  // plus hourly operator desk syncs (24 * 3 = 72 calls/day)
  const monthlySosoApiCalls = (briefsPerDay * 3 + 72) * 30;
  const sosoQuotaUtilizationPct = Math.min(100, (monthlySosoApiCalls / 100_000) * 100);
  // Static edge hosting + BYOK free 100k SoSoValue quota keeps direct infra near $0/mo
  const estimatedInfraCostUsd = monthlySosoApiCalls > 100_000 ? 49 : 0;
  const netMarginPct =
    totalMrrUsd > 0 ? Math.max(0, ((totalMrrUsd - estimatedInfraCostUsd) / totalMrrUsd) * 100) : 0;

  return {
    newsletterMrrUsd,
    builderRebateMrrUsd,
    apiTierMrrUsd,
    totalMrrUsd,
    projectedArrUsd,
    monthlySosoApiCalls,
    sosoQuotaUtilizationPct,
    estimatedInfraCostUsd,
    netMarginPct,
  };
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function buildHtmlNewsletter(briefing: DeskBriefing, biz: SoloBusinessModel): string {
  const safeHeadline = escapeHtml(briefing.headline);
  const safeMd = escapeHtml(briefing.markdownNewsletter);
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>CrossTape Daily On-Chain Desk Brief</title>
  <style>
    body { margin: 0; padding: 32px 16px; background: #070b14; color: #e2e8f0; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; }
    .wrap { max-width: 720px; margin: 0 auto; background: #0f172a; border: 1px solid #1e293b; border-radius: 14px; padding: 28px; }
    .badge { display: inline-block; padding: 4px 10px; border-radius: 999px; background: rgba(245,158,11,0.16); color: #fcd34d; font-size: 12px; font-weight: 700; }
    h1 { margin: 12px 0 6px; font-size: 22px; color: #f8fafc; }
    p { color: #94a3b8; line-height: 1.55; }
    pre { white-space: pre-wrap; background: #020617; border: 1px solid #1e293b; border-radius: 10px; padding: 16px; font-size: 13px; line-height: 1.55; color: #cbd5e1; }
    .foot { margin-top: 16px; font-size: 12px; color: #64748b; display: flex; justify-content: space-between; flex-wrap: wrap; gap: 8px; }
  </style>
</head>
<body>
  <div class="wrap">
    <span class="badge">${escapeHtml(briefing.regime)}</span>
    <h1>CrossTape Desk — Subscriber Intelligence Edition</h1>
    <p>${safeHeadline}</p>
    <pre>${safeMd}</pre>
    <div class="foot">
      <span>Powered by SoSoValue OpenAPI v1 &amp; Live SoDEX Orderbook</span>
      <span>Desk Model: $${Math.round(biz.totalMrrUsd).toLocaleString()}/mo MRR · ${biz.netMarginPct.toFixed(1)}% Margin</span>
    </div>
  </div>
</body>
</html>`;
}

export function scoreOpportunities(perps: SoDexPerpTicker[]): ScoredOpportunity[] {
  return perps
    .map((p) => {
      const refPrice = p.indexPrice > 0 ? p.indexPrice : p.markPrice;
      const basisBps = refPrice > 0 ? ((p.markPrice - refPrice) / refPrice) * 10_000 : 0;
      // 8-hour funding intervals -> 3 * 365 = 1095 intervals/year
      const fundingAprPct = p.fundingRate * 3 * 365 * 100;
      const mid = p.bidPx > 0 && p.askPx > 0 ? (p.bidPx + p.askPx) / 2 : p.markPrice;
      const spreadBps =
        p.bidPx > 0 && p.askPx > 0 && mid > 0 ? ((p.askPx - p.bidPx) / mid) * 10_000 : 999;
      const openInterestUsd = p.openInterest * p.markPrice;

      // Score rewards tight spreads, meaningful OI, and clean basis/carry dislocation
      const liquidityPts = spreadBps < 5 ? 35 : spreadBps < 15 ? 26 : spreadBps < 40 ? 15 : 4;
      const depthPts = openInterestUsd >= 500_000 ? 25 : openInterestUsd >= 50_000 ? 18 : openInterestUsd >= 5_000 ? 10 : 3;
      const signalPts = Math.min(40, Math.abs(fundingAprPct) * 1.1 + Math.abs(basisBps) * 0.9);
      const opportunityScore = Math.round(Math.min(100, liquidityPts + depthPts + signalPts));

      let action: ScoredOpportunity["action"] = "WATCH";
      let rationale = "Balanced basis & carry; monitor depth";
      if (spreadBps <= 35 && Math.abs(basisBps) >= 12) {
        action = "BASIS_ARB";
        rationale = `Mark diverges ${basisBps > 0 ? "+" : ""}${basisBps.toFixed(1)} bps vs index with ${spreadBps.toFixed(1)} bps book spread`;
      } else if (spreadBps <= 35 && fundingAprPct >= 10) {
        action = "SHORT_CARRY";
        rationale = `Positive +${fundingAprPct.toFixed(1)}% APR funding carry favors delta-neutral short perp`;
      } else if (spreadBps <= 35 && fundingAprPct <= -8) {
        action = "LONG_CARRY";
        rationale = `Negative ${fundingAprPct.toFixed(1)}% APR funding pays longs`;
      }

      return {
        symbol: p.symbol,
        assetClass: p.assetClass,
        markPrice: p.markPrice,
        indexPrice: refPrice,
        basisBps,
        fundingAprPct,
        spreadBps,
        openInterestUsd,
        opportunityScore,
        action,
        rationale,
      };
    })
    .sort((a, b) => b.opportunityScore - a.opportunityScore);
}

export function simulateOrderExecution(
  orderbook: SoDexOrderbook,
  side: "BUY" | "SELL",
  notionalUsd: number,
  fundingAprPct: number,
  guardrails: RiskGuardrails
): ExecutionSimulation {
  const levels = side === "BUY" ? orderbook.asks : orderbook.bids;
  const bestBid = orderbook.bids[0]?.price ?? 0;
  const bestAsk = orderbook.asks[0]?.price ?? 0;
  const midPrice = bestBid > 0 && bestAsk > 0 ? (bestBid + bestAsk) / 2 : bestAsk || bestBid;
  const topSpreadBps =
    bestBid > 0 && bestAsk > 0 && midPrice > 0 ? ((bestAsk - bestBid) / midPrice) * 10_000 : 999;

  let remainingUsd = Math.max(0, notionalUsd);
  let totalBaseQty = 0;
  let filledUsd = 0;
  let levelsConsumed = 0;

  for (const lv of levels) {
    if (remainingUsd <= 0) break;
    const lvUsd = lv.price * lv.size;
    const takeUsd = Math.min(remainingUsd, lvUsd);
    totalBaseQty += takeUsd / lv.price;
    filledUsd += takeUsd;
    remainingUsd -= takeUsd;
    levelsConsumed += 1;
  }

  const vwapPrice = totalBaseQty > 0 ? filledUsd / totalBaseQty : midPrice;
  const fillRatioPct = notionalUsd > 0 ? (filledUsd / notionalUsd) * 100 : 0;
  const slippageBps =
    midPrice > 0
      ? Math.max(0, ((side === "BUY" ? vwapPrice - midPrice : midPrice - vwapPrice) / midPrice) * 10_000)
      : 999;

  const violations: string[] = [];
  if (notionalUsd > guardrails.maxNotionalUsd) {
    violations.push(`Notional $${notionalUsd.toLocaleString()} exceeds $${guardrails.maxNotionalUsd.toLocaleString()} position cap`);
  }
  if (fillRatioPct < 99.5) {
    violations.push(`Insufficient L2 book depth: only ${fillRatioPct.toFixed(1)}% of ticket fillable`);
  }
  if (topSpreadBps > guardrails.maxSpreadBps) {
    violations.push(`Top-of-book spread ${topSpreadBps.toFixed(1)} bps > ${guardrails.maxSpreadBps} bps limit`);
  }
  if (slippageBps > guardrails.maxSlippageBps) {
    violations.push(`Simulated L2 slippage ${slippageBps.toFixed(1)} bps > ${guardrails.maxSlippageBps} bps guardrail`);
  }
  if (Math.abs(fundingAprPct) > guardrails.maxFundingAprPct) {
    violations.push(`Funding crowding ${fundingAprPct.toFixed(1)}% APR exceeds ±${guardrails.maxFundingAprPct}% cap`);
  }

  const limitPrice =
    side === "BUY"
      ? vwapPrice * (1 + guardrails.maxSlippageBps / 10_000)
      : vwapPrice * (1 - guardrails.maxSlippageBps / 10_000);

  return {
    symbol: orderbook.symbol,
    side,
    notionalUsd,
    midPrice,
    vwapPrice,
    filledUsd,
    fillRatioPct,
    topSpreadBps,
    slippageBps,
    fundingAprPct,
    levelsConsumed,
    verdict: violations.length === 0 ? "APPROVED" : "BLOCKED",
    violations,
    eip712Preview: {
      domain: `SoDEX-${orderbook.network.toUpperCase()}`,
      symbol: orderbook.symbol,
      side,
      orderType: "LIMIT_IOC",
      limitPrice: Number(limitPrice.toFixed(2)),
      sizeBase: Number(totalBaseQty.toFixed(6)),
      notionalUsd: Number(notionalUsd.toFixed(2)),
      blockHeightRef: orderbook.blockHeight,
      humanConfirmRequired: "YES",
    },
  };
}

export function buildDeskBriefing(
  macro: SoSoMacroBundle,
  opportunities: ScoredOpportunity[],
  network: string,
  blockHeight: number
): DeskBriefing {
  const etf3dNetFlowUsd = macro.etfFlows
    .filter((f) => f.symbol === "BTC")
    .slice(0, 3)
    .reduce((acc, f) => acc + f.totalNetInflowUsd, 0);

  const topOpportunity = opportunities[0] ?? null;
  const maxFunding = opportunities.reduce((m, o) => Math.max(m, Math.abs(o.fundingAprPct)), 0);
  const equityLeaders = opportunities.filter((o) => o.assetClass === "EQUITY_RWA").slice(0, 3);

  let regime: DeskBriefing["regime"] = "RISK_ON_INFLOW";
  let headline = "Spot ETF inflows remain constructive; execute selectively within L2 slippage caps.";
  if (maxFunding >= 45) {
    regime = "CROWDED_CARRY";
    headline = "Elevated funding dispersion detected — prioritize delta-neutral carry harvesting over directional chasing.";
  } else if (etf3dNetFlowUsd < 0) {
    regime = "DEFENSIVE_HEDGE";
    headline = "Net ETF outflows signal defensive posture; tighten slippage & notional guardrails.";
  } else if (equityLeaders.some((e) => Math.abs(e.basisBps) >= 15)) {
    regime = "RWA_CRYPTO_DIVERGENCE";
    headline = "Tokenized US equities on SoDEX show live basis divergence against spot reference indices.";
  }

  const top3Lines = opportunities
    .slice(0, 3)
    .map(
      (o, i) =>
        `${i + 1}. **${o.symbol}** (${o.assetClass}) — Score \`${o.opportunityScore}/100\` | \`${o.action}\` | Mark \`$${o.markPrice.toFixed(2)}\` | Basis \`${o.basisBps.toFixed(1)} bps\` | Funding \`${o.fundingAprPct.toFixed(1)}% APR\` | Spread \`${o.spreadBps.toFixed(1)} bps\``
    )
    .join("\n");

  const newsLines = macro.hotNews
    .slice(0, 3)
    .map((n) => `- [${n.sentiment}] ${n.title} _(${n.source})_`)
    .join("\n");

  const markdownNewsletter = `# CrossTape Daily On-Chain Desk Brief (${macro.fetchedAt.slice(0, 10)})

- **Market Regime:** \`${regime}\` — ${headline}
- **US Spot BTC ETF 3D Net Flow (SoSoValue):** \`$${(etf3dNetFlowUsd / 1_000_000).toFixed(1)}M\` (${macro.mode})
- **Execution Venue:** SoDEX \`${network.toUpperCase()}\` (ValueChain L1 Block \`#${blockHeight.toLocaleString()}\`)

## Top 3 Quantified Trade Opportunities
${top3Lines}

## Key SoSoValue Intelligence Headlines
${newsLines}

---
*Generated by CrossTape Desk — One-Person On-Chain Finance Business powered by SoSoValue API & SoDEX Orderbook.*
`;

  return {
    regime,
    headline,
    etf3dNetFlowUsd,
    topOpportunity,
    markdownNewsletter,
  };
}

export type OrderbookDepthPoint = {
  price: number;
  levelUsd: number;
  cumulativeUsd: number;
};

export type OrderbookDepthProfile = {
  midPrice: number;
  bids: OrderbookDepthPoint[];
  asks: OrderbookDepthPoint[];
  totalBidUsd: number;
  totalAskUsd: number;
  maxCumulativeUsd: number;
  imbalancePct: number; // -100 (ask-heavy) to +100 (bid-heavy)
};

export function buildOrderbookDepthProfile(
  orderbook: SoDexOrderbook | null,
  maxLevels = 12
): OrderbookDepthProfile {
  if (!orderbook || (orderbook.bids.length === 0 && orderbook.asks.length === 0)) {
    return {
      midPrice: 0,
      bids: [],
      asks: [],
      totalBidUsd: 0,
      totalAskUsd: 0,
      maxCumulativeUsd: 0,
      imbalancePct: 0,
    };
  }

  const sortedBids = [...orderbook.bids]
    .filter((b) => b.price > 0 && b.size > 0)
    .sort((a, b) => b.price - a.price)
    .slice(0, maxLevels);
  const sortedAsks = [...orderbook.asks]
    .filter((a) => a.price > 0 && a.size > 0)
    .sort((a, b) => a.price - b.price)
    .slice(0, maxLevels);

  let bidCum = 0;
  const bids: OrderbookDepthPoint[] = sortedBids.map((lv) => {
    const levelUsd = lv.price * lv.size;
    bidCum += levelUsd;
    return { price: lv.price, levelUsd, cumulativeUsd: bidCum };
  });

  let askCum = 0;
  const asks: OrderbookDepthPoint[] = sortedAsks.map((lv) => {
    const levelUsd = lv.price * lv.size;
    askCum += levelUsd;
    return { price: lv.price, levelUsd, cumulativeUsd: askCum };
  });

  const bestBid = sortedBids[0]?.price ?? 0;
  const bestAsk = sortedAsks[0]?.price ?? 0;
  const midPrice = bestBid > 0 && bestAsk > 0 ? (bestBid + bestAsk) / 2 : bestAsk || bestBid;
  const denom = bidCum + askCum;
  const imbalancePct = denom > 0 ? ((bidCum - askCum) / denom) * 100 : 0;

  return {
    midPrice,
    bids,
    asks,
    totalBidUsd: bidCum,
    totalAskUsd: askCum,
    maxCumulativeUsd: Math.max(bidCum, askCum),
    imbalancePct,
  };
}

export type ProWebhookPayload = {
  schema: "crosstape.signal.v1";
  generatedAt: string;
  monetizationTier: "PRO_SIGNAL_WEBHOOK_149_MO";
  venue: {
    exchange: "SoDEX";
    network: string;
    valueChainBlockHeight: number;
  };
  macro: {
    regime: DeskBriefing["regime"];
    headline: string;
    etf3dNetFlowUsd: number;
  };
  selectedBookDepth: {
    symbol: string;
    midPrice: number;
    totalBidUsd: number;
    totalAskUsd: number;
    imbalancePct: number;
  } | null;
  topSignals: Array<{
    rank: number;
    symbol: string;
    assetClass: "CRYPTO" | "EQUITY_RWA";
    action: ScoredOpportunity["action"];
    score: number;
    markPrice: number;
    basisBps: number;
    fundingAprPct: number;
    spreadBps: number;
    openInterestUsd: number;
  }>;
  deskUnitEconomics: {
    projectedMrrUsd: number;
    netMarginPct: number;
  };
};

export function buildWebhookPayload(
  briefing: DeskBriefing,
  opportunities: ScoredOpportunity[],
  orderbook: SoDexOrderbook | null,
  biz: SoloBusinessModel,
  network: string,
  generatedAt: string
): ProWebhookPayload {
  const depth = buildOrderbookDepthProfile(orderbook);
  return {
    schema: "crosstape.signal.v1",
    generatedAt,
    monetizationTier: "PRO_SIGNAL_WEBHOOK_149_MO",
    venue: {
      exchange: "SoDEX",
      network: network.toUpperCase(),
      valueChainBlockHeight: orderbook?.blockHeight ?? 0,
    },
    macro: {
      regime: briefing.regime,
      headline: briefing.headline,
      etf3dNetFlowUsd: Math.round(briefing.etf3dNetFlowUsd),
    },
    selectedBookDepth: orderbook
      ? {
          symbol: orderbook.symbol,
          midPrice: Number(depth.midPrice.toFixed(4)),
          totalBidUsd: Math.round(depth.totalBidUsd),
          totalAskUsd: Math.round(depth.totalAskUsd),
          imbalancePct: Number(depth.imbalancePct.toFixed(2)),
        }
      : null,
    topSignals: opportunities.slice(0, 5).map((o, i) => ({
      rank: i + 1,
      symbol: o.symbol,
      assetClass: o.assetClass,
      action: o.action,
      score: o.opportunityScore,
      markPrice: Number(o.markPrice.toFixed(4)),
      basisBps: Number(o.basisBps.toFixed(2)),
      fundingAprPct: Number(o.fundingAprPct.toFixed(2)),
      spreadBps: Number(o.spreadBps.toFixed(2)),
      openInterestUsd: Math.round(o.openInterestUsd),
    })),
    deskUnitEconomics: {
      projectedMrrUsd: Math.round(biz.totalMrrUsd),
      netMarginPct: Number(biz.netMarginPct.toFixed(1)),
    },
  };
}

function escapeCsvCell(raw: string): string {
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  if (/[",\n\r]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export function buildOpportunitiesCsv(opportunities: ScoredOpportunity[]): string {
  const header = [
    "symbol",
    "assetClass",
    "action",
    "opportunityScore",
    "markPrice",
    "indexPrice",
    "basisBps",
    "fundingAprPct",
    "spreadBps",
    "openInterestUsd",
    "rationale",
  ].join(",");

  const rows = opportunities.map((o) =>
    [
      escapeCsvCell(o.symbol),
      escapeCsvCell(o.assetClass),
      escapeCsvCell(o.action),
      String(o.opportunityScore),
      o.markPrice.toFixed(4),
      o.indexPrice.toFixed(4),
      o.basisBps.toFixed(2),
      o.fundingAprPct.toFixed(2),
      o.spreadBps.toFixed(2),
      Math.round(o.openInterestUsd).toString(),
      escapeCsvCell(o.rationale),
    ].join(",")
  );

  return [header, ...rows].join("\n");
}

export type SsiHedgeLeg = {
  constituent: string;
  sodexSymbol: string;
  weightPct: number;
  notionalUsd: number;
  markPrice: number;
  contractSize: number;
  fundingAprPct: number;
  spreadBps: number;
};

export type SsiHedgePlan = {
  ssiTicker: SsiOnchainToken["ticker"];
  strategyType: SsiOnchainToken["strategyType"];
  notionalUsd: number;
  ssiUnits: number;
  ssiMgmtFeeAprPct: number;
  weightedShortFundingAprPct: number;
  netCarryAprPct: number;
  estAnnualCarryUsd: number;
  matchedCount: number;
  totalConstituents: number;
  coveragePct: number;
  legs: SsiHedgeLeg[];
  note: string;
};

function normalizeBaseSymbol(symbol: string): string {
  return symbol
    .toUpperCase()
    .replace(/^(1000|10000|K)/, "")
    .split(/[-_/]/)[0];
}

export function buildSsiHedgePlan(
  token: SsiOnchainToken,
  notionalUsd: number,
  perps: SoDexPerpTicker[]
): SsiHedgePlan {
  const safeNotional = Math.max(0, Number.isFinite(notionalUsd) ? notionalUsd : 0);
  const ssiUnits = token.priceUsd > 0 ? safeNotional / token.priceUsd : 0;
  const ssiMgmtFeeAprPct = token.mgmtFeeBps / 100;

  if (token.strategyType === "DELTA_NEUTRAL_YIELD") {
    return {
      ssiTicker: token.ticker,
      strategyType: token.strategyType,
      notionalUsd: safeNotional,
      ssiUnits,
      ssiMgmtFeeAprPct,
      weightedShortFundingAprPct: 0,
      netCarryAprPct: -ssiMgmtFeeAprPct,
      estAnnualCarryUsd: 0,
      matchedCount: 0,
      totalConstituents: token.constituents.length,
      coveragePct: 100,
      legs: [],
      note: "USSI is natively hedged at the SSI Protocol vault layer; no incremental SoDEX perp short legs are required.",
    };
  }

  const perpByBase = new Map<string, SoDexPerpTicker>();
  for (const p of perps) {
    if (p.assetClass !== "CRYPTO") continue;
    const base = normalizeBaseSymbol(p.symbol);
    const existing = perpByBase.get(base);
    if (!existing || p.openInterest * p.markPrice > existing.openInterest * existing.markPrice) {
      perpByBase.set(base, p);
    }
  }

  const matched: Array<{ constituent: string; perp: SoDexPerpTicker }> = [];
  for (const c of token.constituents) {
    const hit = perpByBase.get(c.toUpperCase());
    if (hit && hit.markPrice > 0) {
      matched.push({ constituent: c.toUpperCase(), perp: hit });
    }
  }

  const totalConstituents = token.constituents.length;
  const matchedCount = matched.length;
  const coveragePct = totalConstituents > 0 ? (matchedCount / totalConstituents) * 100 : 0;

  if (matchedCount === 0) {
    return {
      ssiTicker: token.ticker,
      strategyType: token.strategyType,
      notionalUsd: safeNotional,
      ssiUnits,
      ssiMgmtFeeAprPct,
      weightedShortFundingAprPct: 0,
      netCarryAprPct: -ssiMgmtFeeAprPct,
      estAnnualCarryUsd: -(safeNotional * ssiMgmtFeeAprPct) / 100,
      matchedCount: 0,
      totalConstituents,
      coveragePct: 0,
      legs: [],
      note: "Waiting for live SoDEX perp tickers to match index constituents.",
    };
  }

  const weightPct = 100 / matchedCount;
  const legs: SsiHedgeLeg[] = matched.map(({ constituent, perp }) => {
    const legNotional = (safeNotional * weightPct) / 100;
    const fundingAprPct = perp.fundingRate * 3 * 365 * 100;
    const mid = perp.bidPx > 0 && perp.askPx > 0 ? (perp.bidPx + perp.askPx) / 2 : perp.markPrice;
    const spreadBps =
      perp.bidPx > 0 && perp.askPx > 0 && mid > 0 ? ((perp.askPx - perp.bidPx) / mid) * 10_000 : 0;
    return {
      constituent,
      sodexSymbol: perp.symbol,
      weightPct,
      notionalUsd: legNotional,
      markPrice: perp.markPrice,
      contractSize: legNotional / perp.markPrice,
      fundingAprPct,
      spreadBps,
    };
  });

  // Shorting perp against long Base SSI collects positive funding rates
  const weightedShortFundingAprPct = legs.reduce((acc, l) => acc + l.fundingAprPct * (l.weightPct / 100), 0);
  const netCarryAprPct = weightedShortFundingAprPct - ssiMgmtFeeAprPct;
  const estAnnualCarryUsd = (safeNotional * netCarryAprPct) / 100;

  return {
    ssiTicker: token.ticker,
    strategyType: token.strategyType,
    notionalUsd: safeNotional,
    ssiUnits,
    ssiMgmtFeeAprPct,
    weightedShortFundingAprPct,
    netCarryAprPct,
    estAnnualCarryUsd,
    matchedCount,
    totalConstituents,
    coveragePct,
    legs,
    note: `Long ${ssiUnits.toLocaleString(undefined, { maximumFractionDigits: 1 })} ${token.ticker} on Base + Short ${matchedCount}/${totalConstituents} live SoDEX constituent perps (${coveragePct.toFixed(0)}% constituent match).`,
  };
}
