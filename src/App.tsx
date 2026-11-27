// SPDX-License-Identifier: MIT
import React, { useEffect, useMemo, useState } from "react";
import {
  fetchSoDexOrderbook,
  fetchSoDexSnapshot,
  type SoDexNetwork,
  type SoDexOrderbook,
  type SoDexPerpTicker,
  type SoDexSpotTicker,
} from "./api/sodexClient";
import {
  DEMO_BASELINE_BUNDLE,
  fetchSoSoValueBundle,
  type SoSoMacroBundle,
} from "./api/sosovalueClient";
import {
  fetchLiveSsiOnchain,
  SSI_FALLBACK_BUNDLE,
  type SsiContractSpec,
  type SsiOnchainBundle,
} from "./api/ssiOnchainClient";
import {
  buildDeskBriefing,
  buildHtmlNewsletter,
  buildOpportunitiesCsv,
  buildOrderbookDepthProfile,
  buildSsiHedgePlan,
  buildWebhookPayload,
  computeSoloBusinessModel,
  scoreOpportunities,
  simulateOrderExecution,
  type RiskGuardrails,
  type SoloBusinessInputs,
} from "./engine/analytics";
import { EtfFlowChart, L2DepthChart, OpportunityMatrixChart, SsiOnchainTvlChart } from "./components/Charts";

type TabKey = "radar" | "execution" | "macro" | "publisher";

export function App() {
  const [network, setNetwork] = useState<SoDexNetwork>("mainnet");
  const [tab, setTab] = useState<TabKey>("radar");
  const [assetFilter, setAssetFilter] = useState<"ALL" | "CRYPTO" | "EQUITY_RWA">("ALL");

  const [perps, setPerps] = useState<SoDexPerpTicker[]>([]);
  const [spots, setSpots] = useState<SoDexSpotTicker[]>([]);
  const [selectedSymbol, setSelectedSymbol] = useState("BTC-USD");
  const [orderbook, setOrderbook] = useState<SoDexOrderbook | null>(null);
  const [sodexStatus, setSodexStatus] = useState("Syncing live SoDEX feeds…");

  const [sosoApiKey, setSosoApiKey] = useState("");
  const [macro, setMacro] = useState<SoSoMacroBundle>({
    ...DEMO_BASELINE_BUNDLE,
    fetchedAt: new Date().toISOString(),
  });
  const [ssiBundle, setSsiBundle] = useState<SsiOnchainBundle>(SSI_FALLBACK_BUNDLE);
  const [selectedSsiTicker, setSelectedSsiTicker] = useState<SsiContractSpec["ticker"]>("MAG7.ssi");
  const [ssiHedgeNotional, setSsiHedgeNotional] = useState("25000");

  // Risk-controlled ticket composer state
  const [side, setSide] = useState<"BUY" | "SELL">("BUY");
  const [notionalUsd, setNotionalUsd] = useState("15000");
  const [guardrails, setGuardrails] = useState<RiskGuardrails>({
    maxSlippageBps: 25,
    maxSpreadBps: 15,
    maxFundingAprPct: 65,
    maxNotionalUsd: 50000,
  });
  const [confirmedTicket, setConfirmedTicket] = useState<string | null>(null);
  const [copyStatus, setCopyStatus] = useState<string | null>(null);
  const [exportTab, setExportTab] = useState<"markdown" | "webhook" | "csv">("markdown");
  const [refreshNonce, setRefreshNonce] = useState(0);
  const [bizInputs, setBizInputs] = useState<SoloBusinessInputs>({
    paidSubscribers: 120,
    subscriptionPriceUsd: 49,
    referredTraders: 35,
    avgTraderMonthlyVolumeUsd: 250_000,
    builderRebateBps: 3,
    proApiSeats: 15,
    proApiPriceUsd: 149,
    dailyBriefsPublished: 2,
  });

  useEffect(() => {
    let alive = true;
    setSodexStatus(`Fetching live SoDEX ${network} feeds…`);
    fetchSoDexSnapshot(network)
      .then((snap) => {
        if (!alive) return;
        setPerps(snap.perps);
        setSpots(snap.spots);
        setSodexStatus(`Live ${network.toUpperCase()} · ${snap.perps.length} perps + ${snap.spots.length} spots`);
        if (snap.perps.length && !snap.perps.some((p) => p.symbol === selectedSymbol)) {
          setSelectedSymbol(snap.perps[0].symbol);
        }
      })
      .catch((e) => {
        if (!alive) return;
        setSodexStatus(`Feed error: ${e instanceof Error ? e.message : String(e)}`);
      });
    return () => {
      alive = false;
    };
  }, [network, refreshNonce]);

  useEffect(() => {
    let alive = true;
    if (!selectedSymbol) return;
    fetchSoDexOrderbook(selectedSymbol, network)
      .then((ob) => {
        if (alive) setOrderbook(ob);
      })
      .catch(() => {
        if (alive) setOrderbook(null);
      });
    return () => {
      alive = false;
    };
  }, [selectedSymbol, network, refreshNonce]);

  useEffect(() => {
    let alive = true;
    fetchLiveSsiOnchain()
      .then((res) => {
        if (alive) setSsiBundle(res);
      })
      .catch(() => {
        // Fallback bundle already populated
      });
    return () => {
      alive = false;
    };
  }, [refreshNonce]);

  const opportunities = useMemo(() => scoreOpportunities(perps), [perps]);
  const filteredOpps = useMemo(
    () =>
      assetFilter === "ALL"
        ? opportunities
        : opportunities.filter((o) => o.assetClass === assetFilter),
    [opportunities, assetFilter]
  );

  const activeOpp = useMemo(
    () => opportunities.find((o) => o.symbol === selectedSymbol) ?? opportunities[0] ?? null,
    [opportunities, selectedSymbol]
  );

  const executionSim = useMemo(() => {
    if (!orderbook) return null;
    return simulateOrderExecution(
      orderbook,
      side,
      Number(notionalUsd) || 0,
      activeOpp?.fundingAprPct ?? 0,
      guardrails
    );
  }, [orderbook, side, notionalUsd, activeOpp, guardrails]);

  const briefing = useMemo(
    () => buildDeskBriefing(macro, opportunities, network, orderbook?.blockHeight ?? 0),
    [macro, opportunities, network, orderbook]
  );

  const bizModel = useMemo(() => computeSoloBusinessModel(bizInputs), [bizInputs]);
  const depthProfile = useMemo(() => buildOrderbookDepthProfile(orderbook), [orderbook]);
  const webhookJson = useMemo(
    () =>
      JSON.stringify(
        buildWebhookPayload(briefing, opportunities, orderbook, bizModel, network, macro.fetchedAt),
        null,
        2
      ),
    [briefing, opportunities, orderbook, bizModel, network, macro.fetchedAt]
  );
  const signalsCsv = useMemo(() => buildOpportunitiesCsv(opportunities), [opportunities]);
  const activeSsiToken = useMemo(
    () => ssiBundle.tokens.find((t) => t.ticker === selectedSsiTicker) ?? ssiBundle.tokens[0],
    [ssiBundle, selectedSsiTicker]
  );
  const ssiHedgePlan = useMemo(
    () => buildSsiHedgePlan(activeSsiToken, Number(ssiHedgeNotional) || 0, perps),
    [activeSsiToken, ssiHedgeNotional, perps]
  );

  function handleDownloadFile(filename: string, content: string, mime: string) {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
    setCopyStatus(`Exported ${filename} ready for subscriber dispatch`);
  }

  async function handleFetchSoSoLive() {
    const res = await fetchSoSoValueBundle(sosoApiKey);
    setMacro(res);
  }

  function handleConfirmTicket() {
    if (!executionSim || executionSim.verdict !== "APPROVED") return;
    setConfirmedTicket(
      `Ticket staged for EIP-712 signing: ${executionSim.side} $${executionSim.notionalUsd.toLocaleString()} ${executionSim.symbol} @ VWAP $${executionSim.vwapPrice.toFixed(2)} (slippage ${executionSim.slippageBps.toFixed(1)} bps, ValueChain block #${orderbook?.blockHeight.toLocaleString()})`
    );
  }

  async function handleCopyNewsletter() {
    try {
      await navigator.clipboard.writeText(briefing.markdownNewsletter);
      setCopyStatus("Copied Markdown newsletter brief to clipboard");
    } catch {
      setCopyStatus("Markdown brief ready below for export");
    }
  }

  return (
    <div className="shell">
      <header className="topbar">
        <div className="brand">
          <div className="brand-mark">CT</div>
          <div>
            <h1>CrossTape Desk</h1>
            <div className="brand-sub">
              One-Person On-Chain Finance Business · SoSoValue OpenAPI v1 + Live Base SSI Protocol + Live SoDEX Orderbook
            </div>
          </div>
        </div>
        <div className="top-right">
          <span className="pill live">
            <span className="dot" />
            {sodexStatus}
          </span>
          <button
            className="pill"
            onClick={() => setRefreshNonce((n) => n + 1)}
            title="Poll fresh SoDEX tickers and ValueChain L1 orderbook block"
          >
            ↻ Refresh Tape
          </button>
          <button
            className={`pill ${network === "mainnet" ? "amber" : ""}`}
            onClick={() => setNetwork(network === "mainnet" ? "testnet" : "mainnet")}
          >
            Switch Venue: {network === "mainnet" ? "Mainnet" : "Testnet"}
          </button>
          <a
            className="pill"
            href="./deck.html"
            target="_blank"
            rel="noreferrer"
          >
            Pitch Deck ↗
          </a>
          <a
            className="pill"
            href="https://github.com/z121245017-ai/crosstape-desk"
            target="_blank"
            rel="noreferrer"
          >
            GitHub (MIT) ↗
          </a>
        </div>
      </header>

      <section className="kpis">
        <div className="kpi">
          <div className="kpi-label">Live ValueChain L1 Block</div>
          <div className="kpi-val mono">
            {orderbook?.blockHeight ? `#${orderbook.blockHeight.toLocaleString()}` : "Syncing…"}
            <span className="kpi-sub">SoDEX L2 Book</span>
          </div>
        </div>
        <div className="kpi">
          <div className="kpi-label">Desk Market Regime</div>
          <div className="kpi-val">
            <span className="tag amber">{briefing.regime}</span>
          </div>
        </div>
        <div className="kpi">
          <div className="kpi-label">US Spot BTC ETF (3D Flow)</div>
          <div className="kpi-val" style={{ color: briefing.etf3dNetFlowUsd >= 0 ? "#6ee7b7" : "#fca5a5" }}>
            {briefing.etf3dNetFlowUsd >= 0 ? "+" : ""}${(briefing.etf3dNetFlowUsd / 1_000_000).toFixed(1)}M
            <span className="kpi-sub">{macro.mode === "LIVE_SOSOVALUE_API" ? "Live Key" : "Baseline"}</span>
          </div>
        </div>
        <div className="kpi">
          <div className="kpi-label">Top Live Signal</div>
          <div className="kpi-val">
            {briefing.topOpportunity ? briefing.topOpportunity.symbol : "—"}
            <span className="kpi-sub">
              {briefing.topOpportunity ? `Score ${briefing.topOpportunity.opportunityScore}/100` : ""}
            </span>
          </div>
        </div>
      </section>

      <nav className="tabs">
        <button className={`tab ${tab === "radar" ? "active" : ""}`} onClick={() => setTab("radar")}>
          1. Live Basis & Carry Radar ({filteredOpps.length})
        </button>
        <button className={`tab ${tab === "execution" ? "active" : ""}`} onClick={() => setTab("execution")}>
          2. L2 Orderbook & Risk Guardrail Desk
        </button>
        <button className={`tab ${tab === "macro" ? "active" : ""}`} onClick={() => setTab("macro")}>
          3. SoSoValue OpenAPI (ETF · SSI · News)
        </button>
        <button className={`tab ${tab === "publisher" ? "active" : ""}`} onClick={() => setTab("publisher")}>
          4. Solo Business &amp; Brief Publisher
        </button>
      </nav>

      {tab === "radar" && (
        <div className="grid-2">
          <div className="card">
            <div className="card-head">
              <h2 className="card-title">Live SoDEX Crypto & Tokenized Equity Perps</h2>
              <div style={{ display: "flex", gap: 6 }}>
                {(["ALL", "CRYPTO", "EQUITY_RWA"] as const).map((k) => (
                  <button
                    key={k}
                    className={`pill ${assetFilter === k ? "amber" : ""}`}
                    onClick={() => setAssetFilter(k)}
                  >
                    {k}
                  </button>
                ))}
              </div>
            </div>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Market</th>
                    <th>Mark Px</th>
                    <th>Basis</th>
                    <th>Funding APR</th>
                    <th>Spread</th>
                    <th>Signal</th>
                    <th>Score</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredOpps.slice(0, 20).map((o) => (
                    <tr
                      key={o.symbol}
                      className={`clickable ${o.symbol === selectedSymbol ? "selected" : ""}`}
                      onClick={() => setSelectedSymbol(o.symbol)}
                    >
                      <td className="mono">
                        <strong>{o.symbol}</strong>{" "}
                        <span className="kpi-sub">{o.assetClass === "EQUITY_RWA" ? "RWA" : ""}</span>
                      </td>
                      <td className="mono">${o.markPrice.toLocaleString(undefined, { maximumFractionDigits: 3 })}</td>
                      <td className="mono" style={{ color: Math.abs(o.basisBps) >= 12 ? "#fcd34d" : "#cbd5e1" }}>
                        {o.basisBps >= 0 ? "+" : ""}
                        {o.basisBps.toFixed(1)} bps
                      </td>
                      <td className="mono" style={{ color: o.fundingAprPct >= 10 ? "#6ee7b7" : o.fundingAprPct <= -8 ? "#67e8f9" : "#cbd5e1" }}>
                        {o.fundingAprPct >= 0 ? "+" : ""}
                        {o.fundingAprPct.toFixed(1)}%
                      </td>
                      <td className="mono">{o.spreadBps < 900 ? `${o.spreadBps.toFixed(1)} bps` : "Illiquid"}</td>
                      <td>
                        <span className={`tag ${o.action === "WATCH" ? "cyan" : "ok"}`}>{o.action}</span>
                      </td>
                      <td className="mono"><strong>{o.opportunityScore}</strong></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="card">
            <div className="card-head">
              <h2 className="card-title">Selected Market Deep-Dive: {selectedSymbol}</h2>
              <span className="tag cyan">LIVE L2 DEPTH</span>
            </div>
            {activeOpp && (
              <div className="box">
                <div className="kv"><span>Opportunity Action</span><span className="tag ok">{activeOpp.action}</span></div>
                <div className="kv"><span>Signal Rationale</span><span style={{ textAlign: "right" }}>{activeOpp.rationale}</span></div>
                <div className="kv"><span>Mark / Index Price</span><code className="mono">${activeOpp.markPrice.toFixed(3)} / ${activeOpp.indexPrice.toFixed(3)}</code></div>
                <div className="kv"><span>Open Interest</span><code className="mono">${Math.round(activeOpp.openInterestUsd).toLocaleString()}</code></div>
              </div>
            )}
            <L2DepthChart profile={depthProfile} symbol={selectedSymbol} />
            <OpportunityMatrixChart
              opportunities={opportunities}
              selectedSymbol={selectedSymbol}
              onSelect={(sym) => setSelectedSymbol(sym)}
            />
            <div className="box">
              <div className="card-head" style={{ marginBottom: 6 }}>
                <strong style={{ fontSize: 12 }}>Top 4 Live SoDEX Orderbook Levels</strong>
                <span className="kpi-sub mono">Block #{orderbook?.blockHeight.toLocaleString() ?? "—"}</span>
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                <div>
                  <div className="kpi-label" style={{ color: "#6ee7b7" }}>BIDS (Price / Size)</div>
                  {(orderbook?.bids.slice(0, 4) ?? []).map((b, i) => (
                    <div key={i} className="kv mono"><span>${b.price.toFixed(2)}</span><span>{b.size.toFixed(4)}</span></div>
                  ))}
                </div>
                <div>
                  <div className="kpi-label" style={{ color: "#fca5a5" }}>ASKS (Price / Size)</div>
                  {(orderbook?.asks.slice(0, 4) ?? []).map((a, i) => (
                    <div key={i} className="kv mono"><span>${a.price.toFixed(2)}</span><span>{a.size.toFixed(4)}</span></div>
                  ))}
                </div>
              </div>
            </div>
            <div className="actions">
              <button className="btn btn-primary" onClick={() => setTab("execution")}>
                Simulate Execution & Risk Guardrails →
              </button>
              <button className="btn btn-secondary" onClick={() => setTab("publisher")}>
                Export Subscriber Brief
              </button>
            </div>
          </div>
        </div>
      )}

      {tab === "execution" && (
        <div className="grid-2">
          <div className="card">
            <div className="card-head">
              <h2 className="card-title">Pre-Trade Risk Guardrail & Confirmation Gate</h2>
              <span className={`tag ${executionSim?.verdict === "APPROVED" ? "ok" : "err"}`}>
                {executionSim?.verdict ?? "LOADING"}
              </span>
            </div>
            <div className="form-grid">
              <div className="field">
                <label>Perp Symbol (Live L2 Book)</label>
                <select value={selectedSymbol} onChange={(e) => setSelectedSymbol(e.target.value)}>
                  {opportunities.slice(0, 25).map((o) => (
                    <option key={o.symbol} value={o.symbol}>{o.symbol} (${o.markPrice.toFixed(2)})</option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label>Direction</label>
                <select value={side} onChange={(e) => setSide(e.target.value as "BUY" | "SELL")}>
                  <option value="BUY">BUY / LONG</option>
                  <option value="SELL">SELL / SHORT</option>
                </select>
              </div>
              <div className="field">
                <label>Ticket Notional (USD)</label>
                <input type="number" value={notionalUsd} onChange={(e) => setNotionalUsd(e.target.value)} />
              </div>
              <div className="field">
                <label>Max Slippage Guardrail (bps)</label>
                <input
                  type="number"
                  value={guardrails.maxSlippageBps}
                  onChange={(e) => setGuardrails({ ...guardrails, maxSlippageBps: Number(e.target.value) })}
                />
              </div>
              <div className="field">
                <label>Max Top-of-Book Spread (bps)</label>
                <input
                  type="number"
                  value={guardrails.maxSpreadBps}
                  onChange={(e) => setGuardrails({ ...guardrails, maxSpreadBps: Number(e.target.value) })}
                />
              </div>
              <div className="field">
                <label>Position Cap (USD)</label>
                <input
                  type="number"
                  value={guardrails.maxNotionalUsd}
                  onChange={(e) => setGuardrails({ ...guardrails, maxNotionalUsd: Number(e.target.value) })}
                />
              </div>
            </div>
            <div className="actions">
              <button
                className="btn btn-primary"
                disabled={!executionSim || executionSim.verdict !== "APPROVED"}
                onClick={handleConfirmTicket}
              >
                Confirm & Stage EIP-712 Execution Payload
              </button>
              <button className="btn btn-danger" onClick={() => setNotionalUsd("125000")}>
                Stress-Test $125k Cap Breach
              </button>
            </div>
            {executionSim && executionSim.violations.length > 0 && (
              <div className="banner err">
                <strong>Pre-Trade Risk Gate Blocked Ticket:</strong>
                <ul style={{ margin: "6px 0 0 18px", padding: 0 }}>
                  {executionSim.violations.map((v, i) => <li key={i}>{v}</li>)}
                </ul>
              </div>
            )}
            {confirmedTicket && <div className="banner ok">{confirmedTicket}</div>}
          </div>

          <div className="card">
            <div className="card-head">
              <h2 className="card-title">L2 Book VWAP Impact & EIP-712 Payload Preview</h2>
              <span className="tag cyan">ZERO AUTO-SIGN</span>
            </div>
            {executionSim && (
              <>
                <L2DepthChart
                  profile={depthProfile}
                  vwapPrice={executionSim.vwapPrice}
                  side={executionSim.side}
                  symbol={executionSim.symbol}
                />
                <div className="box">
                  <div className="kv"><span>Simulated VWAP</span><code className="mono">${executionSim.vwapPrice.toFixed(3)}</code></div>
                  <div className="kv"><span>L2 Market Impact (Slippage)</span><code className="mono">{executionSim.slippageBps.toFixed(2)} bps</code></div>
                  <div className="kv"><span>Top-of-Book Spread</span><code className="mono">{executionSim.topSpreadBps.toFixed(2)} bps</code></div>
                  <div className="kv"><span>Fillable Depth / Levels</span><code className="mono">{executionSim.fillRatioPct.toFixed(1)}% ({executionSim.levelsConsumed} levels)</code></div>
                </div>
                <pre className="codebox">{JSON.stringify(executionSim.eip712Preview, null, 2)}</pre>
              </>
            )}
          </div>
        </div>
      )}

      {tab === "macro" && (
        <div className="grid-2">
          <div className="card">
            <div className="card-head">
              <h2 className="card-title">Live Base Mainnet SSI Protocol Telemetry</h2>
              <span className={`tag ${ssiBundle.mode === "LIVE_BASE_RPC_AND_DEXSCREENER" ? "ok" : "amber"}`}>
                {ssiBundle.mode === "LIVE_BASE_RPC_AND_DEXSCREENER" ? "LIVE BASE RPC + DEX" : "SNAPSHOT"}
              </span>
            </div>
            <SsiOnchainTvlChart
              tokens={ssiBundle.tokens}
              totalTvlUsd={ssiBundle.totalTvlUsd}
              baseBlockNumber={ssiBundle.baseBlockNumber}
            />
            <div className="box" style={{ marginBottom: 12 }}>
              <div className="kpi-label" style={{ marginBottom: 6 }}>
                Verified Base Mainnet SSI ERC-20s (Zero-API-Key Live `totalSupply()` + Base Uniswap Liquidity)
              </div>
              {ssiBundle.tokens.map((t) => (
                <div key={t.ticker} className="kv" style={{ gap: 8 }}>
                  <span>
                    <a
                      href={t.basescanUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="mono"
                      style={{ color: "#38bdf8", textDecoration: "none", fontWeight: 700 }}
                    >
                      {t.ticker}
                    </a>{" "}
                    <span className="kpi-sub">
                      · {(t.totalSupply / 1_000_000).toFixed(2)}M supply · Liq ${(t.liquidityUsd / 1_000).toFixed(0)}k
                    </span>
                  </span>
                  <span className="mono" style={{ color: t.change24hPct >= 0 ? "#6ee7b7" : "#fca5a5" }}>
                    ${t.priceUsd.toFixed(4)} ({t.change24hPct >= 0 ? "+" : ""}{t.change24hPct.toFixed(2)}%)
                  </span>
                </div>
              ))}
            </div>

            <div className="card-head" style={{ marginTop: 14 }}>
              <h2 className="card-title">SoSoValue OpenAPI v1 ETF Connector</h2>
              <span className={`tag ${macro.mode === "LIVE_SOSOVALUE_API" ? "ok" : "amber"}`}>{macro.mode}</span>
            </div>
            <div className="field" style={{ marginBottom: 8 }}>
              <label>Optional BYOK `x-soso-api-key` (calls openapi.sosovalue.com/openapi/v1 live)</label>
              <div style={{ display: "flex", gap: 8 }}>
                <input
                  type="password"
                  placeholder="SOSO-..."
                  value={sosoApiKey}
                  onChange={(e) => setSosoApiKey(e.target.value)}
                  style={{ flex: 1 }}
                />
                <button className="btn btn-primary" onClick={handleFetchSoSoLive}>
                  Fetch Live SoSoValue API
                </button>
              </div>
            </div>
            {macro.warning && <div className="banner err" style={{ marginBottom: 10 }}>{macro.warning}</div>}
            <EtfFlowChart flows={macro.etfFlows} />
            <div className="box">
              <div className="kpi-label" style={{ marginBottom: 6 }}>US Spot ETF Net Inflow History (`/etfs/summary-history`)</div>
              {macro.etfFlows.map((f, i) => (
                <div key={i} className="kv mono">
                  <span>{f.date} · {f.symbol}</span>
                  <span style={{ color: f.totalNetInflowUsd >= 0 ? "#6ee7b7" : "#fca5a5" }}>
                    {f.totalNetInflowUsd >= 0 ? "+" : ""}${(f.totalNetInflowUsd / 1_000_000).toFixed(1)}M
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div className="card">
            <div className="card-head">
              <h2 className="card-title">SSI × SoDEX Delta-Neutral Hedge Builder</h2>
              <span className={`tag ${ssiHedgePlan.netCarryAprPct >= 0 ? "ok" : "amber"}`}>
                NET {ssiHedgePlan.netCarryAprPct >= 0 ? "+" : ""}{ssiHedgePlan.netCarryAprPct.toFixed(2)}% APR
              </span>
            </div>
            <div className="form-grid" style={{ marginBottom: 10 }}>
              <div className="field">
                <label>Base SSI Protocol Index</label>
                <select
                  value={selectedSsiTicker}
                  onChange={(e) => setSelectedSsiTicker(e.target.value as SsiContractSpec["ticker"])}
                >
                  {ssiBundle.tokens.map((t) => (
                    <option key={t.ticker} value={t.ticker}>
                      {t.ticker} (${t.priceUsd.toFixed(4)})
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label>Long SSI Position (USD)</label>
                <input
                  type="number"
                  value={ssiHedgeNotional}
                  onChange={(e) => setSsiHedgeNotional(e.target.value)}
                />
              </div>
            </div>
            <div className="box" style={{ marginBottom: 10 }}>
              <div className="kv">
                <span>Live SoDEX Short Funding Yield</span>
                <code className="mono" style={{ color: ssiHedgePlan.weightedShortFundingAprPct >= 0 ? "#6ee7b7" : "#fca5a5" }}>
                  {ssiHedgePlan.weightedShortFundingAprPct >= 0 ? "+" : ""}{ssiHedgePlan.weightedShortFundingAprPct.toFixed(2)}% APR
                </code>
              </div>
              <div className="kv">
                <span>SSI Protocol Mgmt Fee (0.45%)</span>
                <code className="mono">-{ssiHedgePlan.ssiMgmtFeeAprPct.toFixed(2)}% APR</code>
              </div>
              <div className="kv">
                <span><strong>Projected Net Annual Carry</strong></span>
                <code className="mono" style={{ color: ssiHedgePlan.estAnnualCarryUsd >= 0 ? "#6ee7b7" : "#fca5a5" }}>
                  <strong>{ssiHedgePlan.estAnnualCarryUsd >= 0 ? "+" : ""}${Math.round(ssiHedgePlan.estAnnualCarryUsd).toLocaleString()}/yr</strong>
                </code>
              </div>
              <div className="kpi-sub" style={{ marginTop: 6 }}>{ssiHedgePlan.note}</div>
            </div>
            {ssiHedgePlan.legs.length > 0 && (
              <div className="box" style={{ marginBottom: 12 }}>
                <div className="kpi-label" style={{ marginBottom: 6 }}>
                  Live SoDEX Short Hedge Basket ({ssiHedgePlan.matchedCount}/{ssiHedgePlan.totalConstituents} Constituents Matched)
                </div>
                {ssiHedgePlan.legs.map((leg) => (
                  <div key={leg.sodexSymbol} className="kv mono">
                    <span>
                      SHORT <strong>{leg.sodexSymbol}</strong> ({leg.weightPct.toFixed(1)}%)
                    </span>
                    <span>
                      ${Math.round(leg.notionalUsd).toLocaleString()} ·{" "}
                      <span style={{ color: leg.fundingAprPct >= 0 ? "#6ee7b7" : "#fca5a5" }}>
                        {leg.fundingAprPct >= 0 ? "+" : ""}{leg.fundingAprPct.toFixed(1)}% APR
                      </span>
                    </span>
                  </div>
                ))}
                <div className="actions" style={{ marginTop: 10, marginBottom: 0 }}>
                  <button
                    className="btn btn-primary"
                    onClick={() => {
                      const topLeg = ssiHedgePlan.legs[0];
                      setSelectedSymbol(topLeg.sodexSymbol);
                      setSide("SELL");
                      setNotionalUsd(String(Math.round(topLeg.notionalUsd)));
                      setConfirmedTicket(null);
                      setTab("execution");
                    }}
                  >
                    Stage Top Hedge Leg ({ssiHedgePlan.legs[0].sodexSymbol}) in Risk Composer →
                  </button>
                </div>
              </div>
            )}

            <div className="card-head" style={{ marginTop: 12 }}>
              <h2 className="card-title">SoSoValue Hot News & SoDEX Tokenized Equities</h2>
              <span className="tag cyan">/news/hot + SoDEX Spot</span>
            </div>
            <div className="box">
              {macro.hotNews.map((n) => (
                <div key={n.id} style={{ padding: "6px 0", borderBottom: "1px solid var(--border)" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", gap: 6 }}>
                    <span className={`tag ${n.sentiment === "BULLISH" ? "ok" : n.sentiment === "BEARISH" ? "err" : "cyan"}`}>{n.sentiment}</span>
                    <span className="kpi-sub">{n.source}</span>
                  </div>
                  <div style={{ marginTop: 4 }}>{n.title}</div>
                </div>
              ))}
            </div>
            <div className="box">
              <div className="kpi-label" style={{ marginBottom: 4 }}>Live SoDEX Spot Tokenized Stocks ({spots.length} pairs)</div>
              {spots.slice(0, 4).map((s) => (
                <div key={s.symbol} className="kv mono">
                  <span>{s.symbol}</span>
                  <span>${s.lastPx.toFixed(2)}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {tab === "publisher" && (
        <div className="grid-2">
          <div className="card">
            <div className="card-head">
              <h2 className="card-title">Automated Subscriber Brief Publisher</h2>
              <span className="tag ok">READY TO MONETIZE</span>
            </div>
            <div className="subtabs">
              <button
                className={`subtab ${exportTab === "markdown" ? "active" : ""}`}
                onClick={() => setExportTab("markdown")}
              >
                Newsletter Brief (.md / .html)
              </button>
              <button
                className={`subtab ${exportTab === "webhook" ? "active" : ""}`}
                onClick={() => setExportTab("webhook")}
              >
                Pro Signal Webhook (.json)
              </button>
              <button
                className={`subtab ${exportTab === "csv" ? "active" : ""}`}
                onClick={() => setExportTab("csv")}
              >
                Quant Signal Feed (.csv)
              </button>
            </div>
            <div className="actions" style={{ marginTop: 0, marginBottom: 10 }}>
              <button className="btn btn-primary" onClick={handleCopyNewsletter}>
                Copy Markdown
              </button>
              <button
                className="btn btn-secondary"
                onClick={() =>
                  handleDownloadFile(
                    `crosstape-brief-${macro.fetchedAt.slice(0, 10)}.md`,
                    briefing.markdownNewsletter,
                    "text/markdown;charset=utf-8"
                  )
                }
              >
                Download .md
              </button>
              <button
                className="btn btn-secondary"
                onClick={() =>
                  handleDownloadFile(
                    `crosstape-brief-${macro.fetchedAt.slice(0, 10)}.html`,
                    buildHtmlNewsletter(briefing, bizModel),
                    "text/html;charset=utf-8"
                  )
                }
              >
                Export HTML
              </button>
              <button
                className="btn btn-secondary"
                onClick={() =>
                  handleDownloadFile(
                    `crosstape-webhook-${macro.fetchedAt.slice(0, 10)}.json`,
                    webhookJson,
                    "application/json;charset=utf-8"
                  )
                }
              >
                Export Webhook JSON
              </button>
              <button
                className="btn btn-secondary"
                onClick={() =>
                  handleDownloadFile(
                    `crosstape-signals-${macro.fetchedAt.slice(0, 10)}.csv`,
                    signalsCsv,
                    "text/csv;charset=utf-8"
                  )
                }
              >
                Export CSV Feed
              </button>
            </div>
            {copyStatus && <div className="banner ok" style={{ marginTop: 0, marginBottom: 10 }}>{copyStatus}</div>}
            <pre className="codebox">
              {exportTab === "markdown"
                ? briefing.markdownNewsletter
                : exportTab === "webhook"
                  ? webhookJson
                  : signalsCsv}
            </pre>
          </div>

          <div className="card">
            <div className="card-head">
              <h2 className="card-title">One-Person Desk Unit Economics Simulator</h2>
              <span className="tag amber">{bizModel.netMarginPct.toFixed(1)}% MARGIN</span>
            </div>
            <div className="form-grid">
              <div className="field">
                <label>Paid Newsletter Subscribers</label>
                <input
                  type="number"
                  value={bizInputs.paidSubscribers}
                  onChange={(e) => setBizInputs({ ...bizInputs, paidSubscribers: Number(e.target.value) })}
                />
              </div>
              <div className="field">
                <label>Subscription Price ($/mo)</label>
                <input
                  type="number"
                  value={bizInputs.subscriptionPriceUsd}
                  onChange={(e) => setBizInputs({ ...bizInputs, subscriptionPriceUsd: Number(e.target.value) })}
                />
              </div>
              <div className="field">
                <label>SoDEX Referred Active Traders</label>
                <input
                  type="number"
                  value={bizInputs.referredTraders}
                  onChange={(e) => setBizInputs({ ...bizInputs, referredTraders: Number(e.target.value) })}
                />
              </div>
              <div className="field">
                <label>Avg Monthly Trader Vol ($)</label>
                <input
                  type="number"
                  value={bizInputs.avgTraderMonthlyVolumeUsd}
                  onChange={(e) => setBizInputs({ ...bizInputs, avgTraderMonthlyVolumeUsd: Number(e.target.value) })}
                />
              </div>
              <div className="field">
                <label>SoDEX Builder Rebate (bps)</label>
                <input
                  type="number"
                  value={bizInputs.builderRebateBps}
                  onChange={(e) => setBizInputs({ ...bizInputs, builderRebateBps: Number(e.target.value) })}
                />
              </div>
              <div className="field">
                <label>Pro Signal Webhook Seats ($149/mo)</label>
                <input
                  type="number"
                  value={bizInputs.proApiSeats}
                  onChange={(e) => setBizInputs({ ...bizInputs, proApiSeats: Number(e.target.value) })}
                />
              </div>
            </div>
            <div className="box" style={{ marginTop: 12 }}>
              <div className="kv"><span>Newsletter Subscriptions MRR</span><code className="mono">${Math.round(bizModel.newsletterMrrUsd).toLocaleString()}/mo</code></div>
              <div className="kv"><span>SoDEX Builder / Referral Rebates</span><code className="mono">${Math.round(bizModel.builderRebateMrrUsd).toLocaleString()}/mo</code></div>
              <div className="kv"><span>Pro Signal API / Webhook Tier</span><code className="mono">${Math.round(bizModel.apiTierMrrUsd).toLocaleString()}/mo</code></div>
              <div className="kv">
                <span><strong>Projected Solo Desk MRR / ARR</strong></span>
                <code className="mono" style={{ color: "#6ee7b7" }}>
                  <strong>${Math.round(bizModel.totalMrrUsd).toLocaleString()}/mo · ${Math.round(bizModel.projectedArrUsd).toLocaleString()}/yr</strong>
                </code>
              </div>
              <div className="kv">
                <span>SoSoValue OpenAPI Quota Usage</span>
                <code className="mono">{bizModel.monthlySosoApiCalls.toLocaleString()} / 100,000 ({bizModel.sosoQuotaUtilizationPct.toFixed(1)}%)</code>
              </div>
              <div className="kv">
                <span>Direct Cloud / API Cost</span>
                <code className="mono" style={{ color: "#6ee7b7" }}>${bizModel.estimatedInfraCostUsd}/mo (Zero-Backend Edge)</code>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
