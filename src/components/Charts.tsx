// SPDX-License-Identifier: MIT
// Pure-SVG Institutional Visualizations for CrossTape Desk (zero runtime chart dependencies)

import React from "react";
import type { EtfFlowDay } from "../api/sosovalueClient";
import type { SsiOnchainToken } from "../api/ssiOnchainClient";
import type { OrderbookDepthProfile, ScoredOpportunity } from "../engine/analytics";

function fmtUsdCompact(v: number): string {
  const abs = Math.abs(v);
  if (abs >= 1_000_000) return `$${(v / 1_000_000).toFixed(2)}M`;
  if (abs >= 1_000) return `$${(v / 1_000).toFixed(1)}k`;
  return `$${Math.round(v)}`;
}

export function L2DepthChart({
  profile,
  vwapPrice,
  side,
  symbol,
}: {
  profile: OrderbookDepthProfile;
  vwapPrice?: number;
  side?: "BUY" | "SELL";
  symbol: string;
}) {
  const w = 520;
  const h = 164;
  const pad = { l: 10, r: 10, t: 16, b: 24 };
  const plotW = w - pad.l - pad.r;
  const plotH = h - pad.t - pad.b;

  if (profile.bids.length === 0 && profile.asks.length === 0) {
    return (
      <div className="chart-wrap">
        <div className="kpi-sub" style={{ padding: "26px 0", textAlign: "center" }}>
          Waiting for live L2 orderbook depth on {symbol}…
        </div>
      </div>
    );
  }

  const allPrices = [
    ...profile.bids.map((b) => b.price),
    ...profile.asks.map((a) => a.price),
    ...(vwapPrice && vwapPrice > 0 ? [vwapPrice] : []),
  ];
  const minP = Math.min(...allPrices);
  const maxP = Math.max(...allPrices);
  const spanP = maxP - minP || Math.max(profile.midPrice * 0.002, 0.01);
  const maxY = Math.max(profile.maxCumulativeUsd, 1);

  const xOf = (p: number) => pad.l + ((p - minP) / spanP) * plotW;
  const yOf = (cum: number) => pad.t + plotH - (cum / maxY) * plotH;

  // Bids sorted ascending price for clean left-to-mid step area
  const bidsAsc = [...profile.bids].reverse();
  const bidLine = bidsAsc.map((pt) => `${xOf(pt.price).toFixed(1)},${yOf(pt.cumulativeUsd).toFixed(1)}`).join(" ");
  const bidArea =
    bidsAsc.length > 0
      ? `${xOf(bidsAsc[0].price).toFixed(1)},${(pad.t + plotH).toFixed(1)} ${bidLine} ${xOf(bidsAsc[bidsAsc.length - 1].price).toFixed(1)},${(pad.t + plotH).toFixed(1)}`
      : "";

  const asksAsc = profile.asks;
  const askLine = asksAsc.map((pt) => `${xOf(pt.price).toFixed(1)},${yOf(pt.cumulativeUsd).toFixed(1)}`).join(" ");
  const askArea =
    asksAsc.length > 0
      ? `${xOf(asksAsc[0].price).toFixed(1)},${(pad.t + plotH).toFixed(1)} ${askLine} ${xOf(asksAsc[asksAsc.length - 1].price).toFixed(1)},${(pad.t + plotH).toFixed(1)}`
      : "";

  const midX = xOf(profile.midPrice);
  const vwapX = vwapPrice && vwapPrice > 0 ? Math.min(w - pad.r, Math.max(pad.l, xOf(vwapPrice))) : null;

  return (
    <div className="chart-wrap">
      <div className="chart-meta">
        <span>
          <strong style={{ color: "#6ee7b7" }}>Bid Depth {fmtUsdCompact(profile.totalBidUsd)}</strong>
          {" · "}
          <strong style={{ color: "#fca5a5" }}>Ask Depth {fmtUsdCompact(profile.totalAskUsd)}</strong>
        </span>
        <span className="mono" style={{ color: profile.imbalancePct >= 0 ? "#6ee7b7" : "#fca5a5" }}>
          Imbalance {profile.imbalancePct >= 0 ? "+" : ""}
          {profile.imbalancePct.toFixed(1)}%
        </span>
      </div>
      <svg viewBox={`0 0 ${w} ${h}`} width="100%" height={h} role="img" aria-label={`L2 cumulative depth for ${symbol}`}>
        <defs>
          <linearGradient id="ctBidGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#10b981" stopOpacity="0.42" />
            <stop offset="100%" stopColor="#10b981" stopOpacity="0.04" />
          </linearGradient>
          <linearGradient id="ctAskGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#ef4444" stopOpacity="0.42" />
            <stop offset="100%" stopColor="#ef4444" stopOpacity="0.04" />
          </linearGradient>
        </defs>
        <line x1={pad.l} y1={pad.t + plotH} x2={w - pad.r} y2={pad.t + plotH} stroke="rgba(148,163,184,0.22)" />
        <line x1={pad.l} y1={pad.t + plotH / 2} x2={w - pad.r} y2={pad.t + plotH / 2} stroke="rgba(148,163,184,0.1)" strokeDasharray="3 3" />

        {bidArea && <polygon points={bidArea} fill="url(#ctBidGrad)" />}
        {bidLine && <polyline points={bidLine} fill="none" stroke="#10b981" strokeWidth="2" />}

        {askArea && <polygon points={askArea} fill="url(#ctAskGrad)" />}
        {askLine && <polyline points={askLine} fill="none" stroke="#ef4444" strokeWidth="2" />}

        <line x1={midX} y1={pad.t} x2={midX} y2={pad.t + plotH} stroke="#22d3ee" strokeWidth="1" strokeDasharray="3 3" />
        <text x={Math.min(w - 72, Math.max(pad.l + 4, midX - 28))} y={pad.t - 3} fill="#67e8f9" fontSize="9.5" fontFamily="monospace">
          MID ${profile.midPrice.toFixed(2)}
        </text>

        {vwapX !== null && (
          <>
            <line x1={vwapX} y1={pad.t} x2={vwapX} y2={pad.t + plotH} stroke="#f59e0b" strokeWidth="2" />
            <circle cx={vwapX} cy={pad.t + 10} r="3.5" fill="#f59e0b" />
            <text
              x={Math.min(w - 110, Math.max(pad.l + 4, vwapX + 6))}
              y={pad.t + 13}
              fill="#fcd34d"
              fontSize="9.5"
              fontFamily="monospace"
            >
              {side ?? "FILL"} VWAP ${vwapPrice!.toFixed(2)}
            </text>
          </>
        )}

        <text x={pad.l} y={h - 6} fill="#94a3b8" fontSize="9.5" fontFamily="monospace">
          ${minP.toFixed(2)}
        </text>
        <text x={w - pad.r} y={h - 6} textAnchor="end" fill="#94a3b8" fontSize="9.5" fontFamily="monospace">
          ${maxP.toFixed(2)}
        </text>
        <text x={w - pad.r} y={pad.t + 9} textAnchor="end" fill="#64748b" fontSize="9" fontFamily="monospace">
          Peak {fmtUsdCompact(maxY)}
        </text>
      </svg>
    </div>
  );
}

export function OpportunityMatrixChart({
  opportunities,
  selectedSymbol,
  onSelect,
}: {
  opportunities: ScoredOpportunity[];
  selectedSymbol: string;
  onSelect: (symbol: string) => void;
}) {
  const w = 520;
  const h = 174;
  const pad = { l: 38, r: 16, t: 16, b: 24 };
  const plotW = w - pad.l - pad.r;
  const plotH = h - pad.t - pad.b;

  const sample = opportunities.slice(0, 24);
  if (sample.length === 0) return null;

  const basisClamp = (v: number) => Math.max(-45, Math.min(45, v));
  const aprClamp = (v: number) => Math.max(-60, Math.min(60, v));

  const xOf = (b: number) => pad.l + ((basisClamp(b) + 45) / 90) * plotW;
  const yOf = (a: number) => pad.t + ((60 - aprClamp(a)) / 120) * plotH;

  const zeroX = xOf(0);
  const zeroY = yOf(0);

  return (
    <div className="chart-wrap">
      <div className="chart-meta">
        <span>
          <strong>Cross-Asset Basis vs Funding APR Matrix</strong>
          <span className="kpi-sub"> (click dot to inspect)</span>
        </span>
        <span style={{ display: "inline-flex", gap: 10, fontSize: 11 }}>
          <span style={{ color: "#67e8f9" }}>● Crypto</span>
          <span style={{ color: "#fcd34d" }}>◆ Tokenized Equity RWA</span>
        </span>
      </div>
      <svg viewBox={`0 0 ${w} ${h}`} width="100%" height={h} role="img" aria-label="Cross-asset basis versus funding APR scatter plot">
        <rect x={pad.l} y={pad.t} width={plotW} height={plotH} fill="rgba(2,6,23,0.45)" rx="6" />
        <line x1={zeroX} y1={pad.t} x2={zeroX} y2={pad.t + plotH} stroke="rgba(148,163,184,0.28)" strokeDasharray="3 3" />
        <line x1={pad.l} y1={zeroY} x2={pad.l + plotW} y2={zeroY} stroke="rgba(148,163,184,0.28)" strokeDasharray="3 3" />

        <text x={pad.l - 4} y={pad.t + 8} textAnchor="end" fill="#64748b" fontSize="9" fontFamily="monospace">+60%</text>
        <text x={pad.l - 4} y={zeroY + 3} textAnchor="end" fill="#94a3b8" fontSize="9" fontFamily="monospace">0%</text>
        <text x={pad.l - 4} y={pad.t + plotH} textAnchor="end" fill="#64748b" fontSize="9" fontFamily="monospace">-60%</text>
        <text x={pad.l} y={h - 6} fill="#64748b" fontSize="9" fontFamily="monospace">-45 bps Basis</text>
        <text x={zeroX} y={h - 6} textAnchor="middle" fill="#94a3b8" fontSize="9" fontFamily="monospace">0 bps</text>
        <text x={pad.l + plotW} y={h - 6} textAnchor="end" fill="#64748b" fontSize="9" fontFamily="monospace">+45 bps Basis</text>

        {sample.map((o) => {
          const cx = xOf(o.basisBps);
          const cy = yOf(o.fundingAprPct);
          const isSel = o.symbol === selectedSymbol;
          const isRwa = o.assetClass === "EQUITY_RWA";
          const fill = isRwa ? "#f59e0b" : "#22d3ee";
          return (
            <g
              key={o.symbol}
              style={{ cursor: "pointer" }}
              onClick={() => onSelect(o.symbol)}
            >
              <title>{`${o.symbol} (${o.assetClass}) | Basis ${o.basisBps.toFixed(1)} bps | Funding ${o.fundingAprPct.toFixed(1)}% APR | Score ${o.opportunityScore}`}</title>
              {isSel && (
                <circle cx={cx} cy={cy} r="9" fill="none" stroke="#f8fafc" strokeWidth="1.5" strokeDasharray="2 2" />
              )}
              {isRwa ? (
                <rect
                  x={cx - 4.5}
                  y={cy - 4.5}
                  width="9"
                  height="9"
                  transform={`rotate(45 ${cx} ${cy})`}
                  fill={fill}
                  fillOpacity={isSel ? 1 : 0.82}
                  stroke={isSel ? "#fff" : "#070b14"}
                  strokeWidth="1"
                />
              ) : (
                <circle
                  cx={cx}
                  cy={cy}
                  r={isSel ? 5.5 : 4.2}
                  fill={fill}
                  fillOpacity={isSel ? 1 : 0.78}
                  stroke={isSel ? "#fff" : "#070b14"}
                  strokeWidth="1"
                />
              )}
              {isSel && (
                <text
                  x={Math.min(w - 58, Math.max(pad.l + 4, cx + 10))}
                  y={Math.max(pad.t + 11, cy - 6)}
                  fill="#f8fafc"
                  fontSize="9.5"
                  fontWeight="700"
                  fontFamily="monospace"
                >
                  {o.symbol}
                </text>
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
}

export function EtfFlowChart({ flows }: { flows: EtfFlowDay[] }) {
  const w = 520;
  const h = 152;
  const pad = { l: 12, r: 12, t: 20, b: 24 };
  const plotW = w - pad.l - pad.r;
  const plotH = h - pad.t - pad.b;

  const btcFlows = [...flows.filter((f) => f.symbol === "BTC").slice(0, 7)].reverse();
  if (btcFlows.length === 0) return null;

  const maxAbs = Math.max(...btcFlows.map((f) => Math.abs(f.totalNetInflowUsd)), 10_000_000);
  const zeroY = pad.t + plotH / 2;
  const slotW = plotW / btcFlows.length;
  const barW = Math.min(44, slotW * 0.56);
  const sumUsd = btcFlows.reduce((acc, f) => acc + f.totalNetInflowUsd, 0);

  return (
    <div className="chart-wrap">
      <div className="chart-meta">
        <span><strong>US Spot BTC ETF Daily Net Flow</strong></span>
        <span className="mono" style={{ color: sumUsd >= 0 ? "#6ee7b7" : "#fca5a5" }}>
          {btcFlows.length}D Cumulative {sumUsd >= 0 ? "+" : ""}${(sumUsd / 1_000_000).toFixed(1)}M
        </span>
      </div>
      <svg viewBox={`0 0 ${w} ${h}`} width="100%" height={h} role="img" aria-label="US Spot BTC ETF Daily Net Flow Bar Chart">
        <line x1={pad.l} y1={zeroY} x2={w - pad.r} y2={zeroY} stroke="rgba(148,163,184,0.35)" />
        {btcFlows.map((f, i) => {
          const cx = pad.l + slotW * i + slotW / 2;
          const barH = Math.max(4, (Math.abs(f.totalNetInflowUsd) / maxAbs) * (plotH / 2 - 10));
          const pos = f.totalNetInflowUsd >= 0;
          const y = pos ? zeroY - barH : zeroY;
          const mVal = f.totalNetInflowUsd / 1_000_000;
          return (
            <g key={`${f.date}-${i}`}>
              <rect
                x={cx - barW / 2}
                y={y}
                width={barW}
                height={barH}
                rx="3"
                fill={pos ? "#10b981" : "#ef4444"}
                fillOpacity="0.82"
              />
              <text
                x={cx}
                y={pos ? y - 4 : y + barH + 10}
                textAnchor="middle"
                fill={pos ? "#6ee7b7" : "#fca5a5"}
                fontSize="9"
                fontFamily="monospace"
              >
                {pos ? "+" : ""}${mVal.toFixed(0)}M
              </text>
              <text x={cx} y={h - 5} textAnchor="middle" fill="#94a3b8" fontSize="9" fontFamily="monospace">
                {f.date.slice(5)}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

export function SsiOnchainTvlChart({
  tokens,
  totalTvlUsd,
  baseBlockNumber,
}: {
  tokens: SsiOnchainToken[];
  totalTvlUsd: number;
  baseBlockNumber: number;
}) {
  if (tokens.length === 0) return null;
  const w = 520;
  const rowH = 30;
  const pad = { l: 78, r: 108, t: 10, b: 10 };
  const h = pad.t + pad.b + tokens.length * rowH;
  const plotW = w - pad.l - pad.r;
  const maxMcap = Math.max(...tokens.map((t) => t.marketCapUsd), 1_000_000);

  return (
    <div className="chart-wrap">
      <div className="chart-meta">
        <span><strong>Base Mainnet SSI Protocol On-Chain TVL</strong></span>
        <span className="mono" style={{ color: "#6ee7b7" }}>
          Total {fmtUsdCompact(totalTvlUsd)} {baseBlockNumber > 0 ? `· Blk #${baseBlockNumber.toLocaleString()}` : ""}
        </span>
      </div>
      <svg viewBox={`0 0 ${w} ${h}`} width="100%" height={h} role="img" aria-label="Base Mainnet SSI Protocol On-Chain TVL Bar Chart">
        {tokens.map((t, i) => {
          const y = pad.t + i * rowH + 4;
          const barW = Math.max(8, (t.marketCapUsd / maxMcap) * plotW);
          const color = t.strategyType === "DELTA_NEUTRAL_YIELD" ? "#38bdf8" : t.change24hPct >= 0 ? "#10b981" : "#f59e0b";
          return (
            <g key={t.ticker}>
              <text x={pad.l - 8} y={y + 14} textAnchor="end" fill="#e2e8f0" fontSize="11" fontWeight="600" fontFamily="monospace">
                {t.ticker}
              </text>
              <rect x={pad.l} y={y} width={plotW} height={18} rx="4" fill="rgba(148,163,184,0.10)" />
              <rect x={pad.l} y={y} width={barW} height={18} rx="4" fill={color} fillOpacity="0.82" />
              <text x={pad.l + plotW + 8} y={y + 13} fill="#cbd5e1" fontSize="10" fontFamily="monospace">
                {fmtUsdCompact(t.marketCapUsd)} ({t.change24hPct >= 0 ? "+" : ""}{t.change24hPct.toFixed(1)}%)
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}
