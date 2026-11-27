// SPDX-License-Identifier: MIT
import { describe, expect, it } from "vitest";
import {
  fetchLiveSsiOnchain,
  parseHexUint256,
  SSI_BASE_CONTRACTS,
  SSI_FALLBACK_BUNDLE,
} from "../api/ssiOnchainClient";
import { buildSsiHedgePlan } from "./analytics";
import type { SoDexPerpTicker } from "../api/sodexClient";

const makePerp = (
  symbol: string,
  assetClass: "CRYPTO" | "EQUITY_RWA",
  markPrice: number,
  fundingRate: number,
  openInterest: number
): SoDexPerpTicker => ({
  symbol,
  assetClass,
  lastPx: markPrice,
  openPx: markPrice,
  highPx: markPrice * 1.01,
  lowPx: markPrice * 0.99,
  volume: openInterest * 2,
  quoteVolume: openInterest * markPrice * 2,
  changePct: 0.5,
  bidPx: markPrice * 0.9999,
  bidSz: 10,
  askPx: markPrice * 1.0001,
  askSz: 10,
  fundingRate,
  indexPrice: markPrice * 0.9995,
  markPrice,
  openInterest,
});

const MOCK_PERPS: SoDexPerpTicker[] = [
  makePerp("BTC-USD", "CRYPTO", 92000, 0.00015, 120),
  makePerp("ETH-USD", "CRYPTO", 3100, 0.00012, 4000),
  makePerp("SOL-USD", "CRYPTO", 185, 0.00018, 50000),
  makePerp("DOGE-USD", "CRYPTO", 0.25, 0.0001, 20_000_000),
  makePerp("NVDA-USD", "EQUITY_RWA", 140, 0.00005, 5000),
];

describe("Live Base SSI Protocol Client & Delta-Neutral Hedge Engine", () => {
  it("parses Base ERC-20 hex uint256 totalSupply accurately at 8 decimals", () => {
    const raw = 16704616235240000n;
    const hex = `0x${raw.toString(16).padStart(64, "0")}`;
    expect(parseHexUint256(hex, 8)).toBeCloseTo(167_046_162.3524, 4);
    expect(parseHexUint256("invalid", 8)).toBe(0);
  });

  it("merges live Base RPC totalSupply and DexScreener USD pricing cleanly", async () => {
    const mockFetch: typeof fetch = async (input) => {
      const url = String(input);
      if (url.includes("base-rpc")) {
        return new Response(
          JSON.stringify({ jsonrpc: "2.0", id: 1, result: "0x000000000000000000000000000000000000000000000000000000e8d4a51000" }),
          { status: 200 }
        );
      }
      return new Response(
        JSON.stringify([
          {
            dexId: "uniswap",
            baseToken: { address: SSI_BASE_CONTRACTS[0].address, symbol: "MAG7.ssi" },
            priceUsd: "0.42",
            priceChange: { h24: 2.5 },
            liquidity: { usd: 2_500_000 },
            volume: { h24: 250_000 },
          },
        ]),
        { status: 200 }
      );
    };
    const res = await fetchLiveSsiOnchain(mockFetch);
    expect(res.mode).toBe("LIVE_BASE_RPC_AND_DEXSCREENER");
    expect(res.baseBlockNumber).toBe(1_000_000_000_000);
    expect(res.tokens[0].ticker).toBe("MAG7.ssi");
    expect(res.tokens[0].totalSupply).toBeCloseTo(10_000, 4);
    expect(res.tokens[0].priceUsd).toBe(0.42);
    expect(res.tokens[0].marketCapUsd).toBeCloseTo(4200, 2);
  });

  it("falls back gracefully with verified snapshot when RPC fails", async () => {
    const failFetch: typeof fetch = async () => {
      throw new Error("offline");
    };
    const res = await fetchLiveSsiOnchain(failFetch);
    expect(res.mode).toBe("VERIFIED_SNAPSHOT_BASELINE");
    expect(res.tokens).toHaveLength(4);
    expect(res.totalTvlUsd).toBeGreaterThan(50_000_000);
    expect(res.warning).toContain("offline");
  });

  it("constructs matched live SoDEX short hedge basket for MAG7.ssi and nets 0.45% fee", () => {
    const mag7 = SSI_FALLBACK_BUNDLE.tokens.find((t) => t.ticker === "MAG7.ssi")!;
    const plan = buildSsiHedgePlan(mag7, 25_000, MOCK_PERPS);
    expect(plan.matchedCount).toBe(4); // BTC, ETH, SOL, DOGE
    expect(plan.legs).toHaveLength(4);
    const totalWeight = plan.legs.reduce((a, l) => a + l.weightPct, 0);
    expect(totalWeight).toBeCloseTo(100, 5);
    expect(plan.weightedShortFundingAprPct).toBeGreaterThan(10);
    expect(plan.netCarryAprPct).toBeCloseTo(plan.weightedShortFundingAprPct - 0.45, 5);
    expect(plan.estAnnualCarryUsd).toBeGreaterThan(2500);
  });

  it("recognizes USSI as natively delta-neutral without adding duplicate perp shorts", () => {
    const ussi = SSI_FALLBACK_BUNDLE.tokens.find((t) => t.ticker === "USSI")!;
    const plan = buildSsiHedgePlan(ussi, 10_000, MOCK_PERPS);
    expect(plan.legs).toHaveLength(0);
    expect(plan.coveragePct).toBe(100);
    expect(plan.note).toContain("natively hedged");
  });

  it("handles empty perp feed safely without NaN", () => {
    const mag7 = SSI_FALLBACK_BUNDLE.tokens.find((t) => t.ticker === "MAG7.ssi")!;
    const plan = buildSsiHedgePlan(mag7, 10_000, []);
    expect(plan.matchedCount).toBe(0);
    expect(plan.legs).toHaveLength(0);
    expect(Number.isFinite(plan.netCarryAprPct)).toBe(true);
  });
});
