"use client";
import { Slider } from "@/components/ui/slider";
import { useEffect, useState } from "react";
import {
  ArrowUpRight,
  ArrowRight,
  Info,
  Shield,
  Plus,
  Wallet,
  Layers,
} from "lucide-react";
import { indexes, type Position } from "@/lib/index-engine";
import {
  initialLending,
  parseLending,
  lendingAction,
  health,
  LTV,
  type LendingState,
} from "@/lib/lending-engine";
const usd = (n: number) =>
  new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 2,
  }).format(n);
type Action =
  "supply" | "withdraw" | "collateral" | "release" | "borrow" | "repay";
const labels: Record<Action, string> = {
  supply: "Supply USDC",
  withdraw: "Withdraw USDC",
  collateral: "Supply index collateral",
  release: "Release collateral",
  borrow: "Borrow USDC",
  repay: "Repay USDC",
};
export default function Lending({
  positions,
  onExplore,
  onUpdate,
}: {
  positions: Position[];
  onExplore: () => void;
  onUpdate: (s: LendingState) => void;
}) {
  const [state, setState] = useState(initialLending),
    [ready, setReady] = useState(false),
    [market, setMarket] = useState("ajey500"),
    [price, setPrice] = useState(1),
    [action, setAction] = useState<Action>("collateral"),
    [amount, setAmount] = useState(""),
    [error, setError] = useState(""),
    [message, setMessage] = useState("");
  useEffect(() => {
    try {
      const s = parseLending(
        JSON.parse(localStorage.getItem("ajey-lending-v1") || "null"),
      );
      setState(s);
    } catch {}
    setReady(true);
  }, []);
  function commit() {
    try {
      if (!/^\d+(\.\d{1,2})?$/.test(amount))
        throw new Error("Enter a positive amount with up to two decimals.");
      const next = lendingAction(
        state,
        action,
        Number(amount),
        market,
        receipts,
        price,
      );
      localStorage.setItem("ajey-lending-v1", JSON.stringify(next));
      setState(next);
      onUpdate(next);
      setAmount("");
      setError("");
      setMessage(
        `${labels[action]} complete in your simulation. No real funds moved.`,
      );
    } catch (e) {
      setError((e as Error).message);
      setMessage("");
    }
  }
  const collateral = state.collateral[market] ?? 0,
    debt = state.debt[market] ?? 0,
    hf = health(collateral, debt, price),
    borrowLimit = Math.max(0, collateral * price * LTV - debt);
  const receipts = positions
    .filter((p) => p.indexId === market)
    .reduce((s, p) => s + p.amount / 100, 0);
  const totalDebt = Object.values(state.debt).reduce((s, v) => s + v, 0),
    totalCollateral = Object.values(state.collateral).reduce(
      (s, v) => s + v,
      0,
    );
  const m = indexes.find((i) => i.id === market)!;
  const max = {
    supply: state.cash,
    withdraw: state.supply,
    collateral: Math.max(0, receipts - collateral),
    release: Math.max(0, collateral - debt / (price * LTV)),
    borrow: borrowLimit,
    repay: Math.min(debt, state.cash),
  }[action];
  return (
    <section className="workspace-section lending-section">
      <div className="eyebrow">PUT YOUR MEMES TO WORK</div>
      <div className="section-heading">
        <div>
          <h1>Culture is collateral.</h1>
          <p className="workspace-intro">
            Hold the index. Keep the exposure. Unlock liquidity.
          </p>
        </div>
        <span className="sample-label">
          <span /> Lending sandbox
        </span>
      </div>
      <div className="lending-stats">
        <div>
          <span>Paper wallet</span>
          <strong>{usd(state.cash)}</strong>
          <small>10,000 USDC starting balance</small>
        </div>
        <div>
          <span>Your supplied USDC</span>
          <strong>{usd(state.supply)}</strong>
          <small>aUSDC receipt · simulated</small>
        </div>
        <div>
          <span>Index collateral</span>
          <strong>{usd(totalCollateral)}</strong>
          <small>At the $1 entry value</small>
        </div>
        <div>
          <span>Your total debt</span>
          <strong>{usd(totalDebt)}</strong>
          <small>Across isolated index markets</small>
        </div>
      </div>
      <div className="lending-grid">
        <div>
          <div className="panel market-panel">
            <div className="panel-heading">
              <h3>Isolated index markets</h3>
              <span>35% max LTV</span>
            </div>
            <p className="subtle">
              Each index has its own collateral and debt. Pick a market to
              manage your position.
            </p>
            <div className="market-list">
              {indexes.map((i) => (
                <button
                  key={i.id}
                  className={market === i.id ? "chosen" : ""}
                  onClick={() => {
                    setMarket(i.id);
                    setPrice(1);
                    setError("");
                    setMessage("");
                    setAmount("");
                  }}
                >
                  <span className="index-icon" style={{ color: i.color }}>
                    {i.icon}
                  </span>
                  <span>
                    <b>{i.name}</b>
                    <small>i{i.ticker} · liquid index token</small>
                  </span>
                  <div>
                    <b>{usd(state.collateral[i.id] ?? 0)}</b>
                    <small>collateral at entry</small>
                  </div>
                  <ArrowUpRight size={15} />
                </button>
              ))}
            </div>
          </div>
          <div className="panel supply-panel">
            <div>
              <span className="usdc-icon">$</span>
              <div>
                <h3>Supply USDC</h3>
                <p>Lend to index holders. Receive aUSDC.</p>
              </div>
            </div>
            <div className="supply-bottom">
              <span>
                Interest-bearing supply model
                <small>No yield accrues in this simulation.</small>
              </span>
              <button
                className="secondary"
                onClick={() => {
                  setAction("supply");
                  setAmount("");
                  setError("");
                  document
                    .getElementById("lending-action")
                    ?.scrollIntoView({ behavior: "smooth", block: "center" });
                }}
              >
                Supply <Plus size={14} />
              </button>
              <button
                className="text-button"
                onClick={() => {
                  setAction("withdraw");
                  setAmount("");
                  setError("");
                  document
                    .getElementById("lending-action")
                    ?.scrollIntoView({ behavior: "smooth", block: "center" });
                }}
              >
                Withdraw
              </button>
            </div>
          </div>
        </div>
        <div className="panel loan-panel" id="lending-action">
          <div className="eyebrow">YOUR POSITION</div>
          <h2>{m.name}</h2>
          <div className="loan-values">
            <div>
              <span>Collateral</span>
              <b>
                {collateral.toFixed(2)} <small>i{m.ticker}</small>
              </b>
            </div>
            <ArrowRight size={16} />
            <div>
              <span>Borrowed</span>
              <b>
                {usd(debt)} <small>USDC</small>
              </b>
            </div>
          </div>
          <div
            className={`health-panel ${hf < 1 ? "danger" : hf < 1.4 ? "caution" : ""}`}
          >
            <div>
              <Shield size={17} />
              <span>Health factor</span>
              <strong>{hf === Infinity ? "∞" : hf.toFixed(2)}</strong>
            </div>
            <div className="health-track">
              <span
                style={{
                  width: `${debt ? Math.min(100, Math.max(0, (hf / 3) * 100)) : 100}%`,
                }}
              />
            </div>
            <p>
              {hf < 1
                ? "Liquidatable at this hypothetical price. Repay or add collateral."
                : debt
                  ? "Liquidation becomes possible below 1.00."
                  : "No debt. Your collateral is not at risk of liquidation."}
            </p>
          </div>
          <div className="loan-details">
            <div>
              <span>Available to borrow</span>
              <b>{usd(borrowLimit)}</b>
            </div>
            <div>
              <span>Liquidation threshold</span>
              <b>50% LTV</b>
            </div>
            <div>
              <span>Index receipts available</span>
              <b>{Math.max(0, receipts - collateral).toFixed(2)}</b>
            </div>
          </div>
          <div className="action-tabs">
            {(["collateral", "borrow", "repay", "release"] as Action[]).map(
              (a) => (
                <button
                  key={a}
                  className={action === a ? "active" : ""}
                  onClick={() => {
                    setAction(a);
                    setAmount("");
                    setError("");
                    setMessage("");
                  }}
                >
                  {a === "collateral"
                    ? "Collateral"
                    : a === "release"
                      ? "Release"
                      : a === "borrow"
                        ? "Borrow"
                        : "Repay"}
                </button>
              ),
            )}
          </div>
          <div className="panel-heading">
            <h3>{labels[action]}</h3>
            <button
              className="max-button"
              onClick={() =>
                setAmount((Math.floor((max + 1e-9) * 100) / 100).toFixed(2))
              }
            >
              Max
            </button>
          </div>
          <label className="amount-input">
            <input
              inputMode="decimal"
              aria-label="Lending amount"
              placeholder="0.00"
              value={amount}
              onChange={(e) => {
                setAmount(e.target.value);
                setError("");
                setMessage("");
              }}
            />
            <b>
              {action === "collateral" || action === "release"
                ? `i${m.ticker}`
                : "USDC"}
            </b>
          </label>
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          {message && (
            <p className="success" role="status">
              {message}
            </p>
          )}
          <button className="primary full" disabled={!ready} onClick={commit}>
            Simulate {action === "collateral" ? "collateral deposit" : action}{" "}
            <ArrowUpRight size={16} />
          </button>
          {!receipts && action === "collateral" && (
            <button className="text-button full" onClick={onExplore}>
              Get index receipts by simulating an allocation{" "}
              <ArrowRight size={14} />
            </button>
          )}
          <div className="stress-test">
            <div className="panel-heading">
              <h3>What if the index moves?</h3>
              <span>
                {price >= 1 ? "+" : ""}
                {Math.round((price - 1) * 100)}%
              </span>
            </div>
            <Slider
              aria-label="Hypothetical index price"
              min={0.1}
              max={1.5}
              step={0.01}
              value={[price]}
              onValueChange={([v]) => {
                setPrice(v);
                setError("");
                setMessage("");
              }}
            />
            <p>
              Hypothetical NAV: {usd(price)} per receipt. Adjusting this price
              changes the simulated borrowing limit and health factor.
            </p>
          </div>
        </div>
      </div>
      <div className="receipt-flow">
        <div>
          <span>01</span>
          <Layers size={18} />
          <b>Memecoin basket</b>
        </div>
        <ArrowRight size={17} />
        <div>
          <span>02</span>
          <Wallet size={18} />
          <b>Liquid index token</b>
        </div>
        <ArrowRight size={17} />
        <div>
          <span>03</span>
          <Shield size={18} />
          <b>Collateral → USDC</b>
        </div>
      </div>
      <p className="notice">
        <Info size={16} /> This is a paper lending market. Receipts start at $1
        for illustration; these are liquid index tokens, not staking
        derivatives. No live loans, automatic liquidations, accrued interest, or
        guaranteed yield. Production markets need reliable NAV pricing and
        liquidators.
      </p>
    </section>
  );
}
