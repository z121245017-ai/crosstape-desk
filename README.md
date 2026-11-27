# CrossTape Desk

[![License: MIT](https://img.shields.io/badge/License-MIT-amber.svg)](./LICENSE)

**One-Person On-Chain Finance Business Desk — powered by SoSoValue OpenAPI v1 & Live SoDEX Mainnet/Testnet Orderbook.**

> Built for **Build Your One-Person On-Chain Finance Business with SoSoValue (Wave 3)** on AKINDO · Licensed under **MIT**.

- **Live Interactive Terminal (GitHub Pages):** https://z121245017-ai.github.io/crosstape-desk/
- **7-Slide Interactive Pitch Deck:** https://z121245017-ai.github.io/crosstape-desk/deck.html
- **HD Walkthrough Video (YouTube):** https://youtu.be/iXUQXiAis7c (local copy: `docs/demo.mp4`)
- **AKINDO Wave 3 Submission:** https://app.akindo.io/communities/o6qvaZ91nTq2LLJ38/products/gXlRmKXBBiJ3vZzO7
- **GitHub Repository:** https://github.com/z121245017-ai/crosstape-desk

## What It Does

CrossTape Desk empowers a solo quant researcher or independent newsletter operator to run a complete **research → signal → pre-trade risk check → subscriber publishing** workflow on top of SoSoValue's ecosystem:

1. **Live SoDEX Multi-Asset Basis & Funding Carry Radar (`mainnet-gw.sodex.dev` & `testnet-gw.sodex.dev`):**
   - Streams live perpetual & spot markets across both crypto (`BTC-USD`, `ETH-USD`, `SOL-USD`) and tokenized US equities (`NVDA-USD`, `ORCL-USD`, `vGOOGL_vUSDC`, `vMETA_vUSDC`).
   - Computes real-time Mark-vs-Index Basis (bps), Annualized Funding Carry APR, Top-of-Book Spread (bps), Open Interest USD, and a composite Opportunity Score (`0–100`).
2. **SoSoValue OpenAPI v1 Intelligence Fusion (`src/api/sosovalueClient.ts`):**
   - Typed client wired to `https://openapi.sosovalue.com/openapi/v1` (`GET /etfs/summary-history`, `GET /indices`, `GET /news/hot`) via `x-soso-api-key` BYOK header with live rate-limit header tracking and seamless baseline fallback for instant zero-setup evaluation.
3. **Live L2 Orderbook Slippage & Pre-Trade Risk Guardrail Gate (`src/engine/analytics.ts`):**
   - Fetches real-time `GET /perps/markets/{symbol}/orderbook` (displaying live ValueChain L1 `blockHeight`), walks actual L2 bids/asks for any ticket notional, computes exact VWAP and market impact (bps), and enforces hard guardrails (Max Slippage, Max Spread, Max Funding Crowding, Position Notional Cap) before staging a human-confirmed EIP-712 execution payload.
4. **One-Person Finance Brief Publisher:**
   - Synthesizes ETF flows, SSI index leadership, live SoDEX opportunities, and ValueChain L1 state into a copy-ready Markdown subscriber newsletter.

## Quick Start

```bash
npm install
npm run test     # Vitest quantitative, L2 slippage & guardrail tests
npm run build    # tsc --noEmit && vite build
npm run dev      # http://localhost:5173
```

## Wave 3 Changelog
- Built complete SoSoValue OpenAPI v1 + live SoDEX Mainnet/Testnet REST v1 integration (`src/api/sosovalueClient.ts`, `src/api/sodexClient.ts`).
- Added zero-dependency institutional **SVG Visualizations** (`src/components/Charts.tsx`): Live Cumulative **L2 Orderbook Depth Curve** (with Bid/Ask USD totals, imbalance %, and simulated VWAP fill overlay), interactive **Cross-Asset Basis vs Funding APR Matrix** (Crypto vs Tokenized Equity RWA click-to-inspect), and **US Spot BTC ETF Daily Net Flow Bar Chart**.
- Added interactive **One-Person Desk Unit Economics Simulator** (`computeSoloBusinessModel` — newsletter MRR, SoDEX builder rebate, Pro webhook seats, and SoSoValue OpenAPI 100k free-tier utilization & net margin).
- Added deterministic opportunity scoring, live L2 VWAP slippage simulator, 4-rule pre-trade risk guardrail engine, and 1-click `.md`, XSS-escaped `.html`, schema-versioned **Pro Signal Webhook JSON** (`crosstape.signal.v1`), and formula-safe **RFC-4180 CSV Signal Feed** exports.
- Added standalone **7-Slide Interactive Pitch Deck** ([deck.html](https://z121245017-ai.github.io/crosstape-desk/deck.html)), expanded quantitative, depth-profile & monetization suite to **20/20 passing Vitest tests**, and verified with Headless Chrome (`1440×900`, zero console errors, responsive layout) + HD demo walkthrough.
