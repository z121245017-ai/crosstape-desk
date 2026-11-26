// SPDX-License-Identifier: MIT
import { describe, expect, it } from "vitest";
import {
  buildDeskBriefing,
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

describe("CrossTape Desk Quant & Risk Guardrail Engine", () => {
  it("scores crypto and tokenized-equity opportunities with basis & annualized carry", () => {
    const scored = scoreOpportunities(SAMPLE_PERPS);
    expect(scored).toHaveLength(2);
    expect(scored[0].symbol).toBe("BTC-USD");
    expect(scored[0].fundingAprPct).toBeCloseTo(19.71, 1);
    expect(scored[0].basisBps).toBeGreaterThan(15);
    expect(scored[0].action).toBe("BASIS_ARB");
  });

  it("approves clean L2 orderbook ticket within slippage, spread, and notional caps", () => {
    const sim = simulateOrderExecution(SAMPLE_BOOK, "BUY", 20_000, 12, {
      maxSlippageBps: 25,
      maxSpreadBps: 15,
      maxFundingAprPct: 65,
      maxNotionalUsd: 50_000,
    });
    expect(sim.verdict).toBe("APPROVED");
    expect(sim.violations).toHaveLength(0);
    expect(sim.fillRatioPct).toBeCloseTo(100, 1);
    expect(sim.slippageBps).toBeLessThan(10);
  });

  it("blocks oversized or high-slippage tickets deterministically", () => {
    const sim = simulateOrderExecution(SAMPLE_BOOK, "BUY", 180_000, 80, {
      maxSlippageBps: 25,
      maxSpreadBps: 15,
      maxFundingAprPct: 65,
      maxNotionalUsd: 50_000,
    });
    expect(sim.verdict).toBe("BLOCKED");
    expect(sim.violations.length).toBeGreaterThanOrEqual(3);
    expect(sim.violations.some((v) => v.includes("position cap"))).toBe(true);
    expect(sim.violations.some((v) => v.includes("Funding crowding"))).toBe(true);
  });

  it("synthesizes a publishable one-person desk newsletter brief", () => {
    const scored = scoreOpportunities(SAMPLE_PERPS);
    const brief = buildDeskBriefing(
      { ...DEMO_BASELINE_BUNDLE, fetchedAt: "2026-11-26T14:30:00Z" },
      scored,
      "mainnet",
      306020330
    );
    expect(brief.etf3dNetFlowUsd).toBeGreaterThan(300_000_000);
    expect(brief.markdownNewsletter).toContain("BTC-USD");
    expect(brief.markdownNewsletter).toContain("306,020,330");
  });
});
