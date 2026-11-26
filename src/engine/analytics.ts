// SPDX-License-Identifier: MIT
// Deterministic Quantitative Signal, L2 Slippage & Pre-Trade Risk Guardrail Engine

import type { SoDexOrderbook, SoDexPerpTicker } from "../api/sodexClient";
import type { SoSoMacroBundle } from "../api/sosovalueClient";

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
