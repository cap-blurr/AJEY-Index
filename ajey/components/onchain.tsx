"use client";
import { Buffer } from "buffer";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowUpRight,
  RefreshCw,
  Shield,
  Layers,
  ExternalLink,
  Info,
} from "lucide-react";
import { PublicKey, Transaction, VersionedTransaction } from "@solana/web3.js";
import {
  accruedDebt,
  buildAction,
  confirmTransaction,
  makeConnection,
  readSnapshot,
  type ChainAction,
  type PendingTx,
  type ProtocolConfig,
  type Snapshot,
} from "@/lib/solana/client";
import {
  debtAmount,
  formatUnits,
  healthFactor,
  parseUnits,
} from "@/lib/solana/amounts";
type Props = {
  address: string;
  connect: () => void;
  sign: (tx: Transaction) => Promise<Transaction>;
};
const actionNames: Record<ChainAction, string> = {
  mint: "Mint index",
  redeem: "Redeem index",
  supply: "Supply USDC",
  withdraw: "Withdraw supply",
  collateral: "Add collateral",
  release: "Release collateral",
  borrow: "Borrow USDC",
  repay: "Repay USDC",
};
export default function Onchain({ address, connect, sign }: Props) {
  const submitting = useRef(false);
  const [config, setConfig] = useState<ProtocolConfig | null>(null),
    [snapshot, setSnapshot] = useState<Snapshot | null>(null),
    [action, setAction] = useState<ChainAction>("mint"),
    [amount, setAmount] = useState("10"),
    [phase, setPhase] = useState(""),
    [error, setError] = useState(""),
    [pending, setPending] = useState<PendingTx[]>([]),
    [loading, setLoading] = useState(false),
    [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    fetch("/api/protocol")
      .then((r) => r.json())
      .then(setConfig)
      .catch(() => setError("Unable to load the deployment registry."));
    try {
      const saved = JSON.parse(
        localStorage.getItem("ajey-transactions-v1") ?? "[]",
      );
      if (Array.isArray(saved))
        setPending(
          saved
            .filter(
              (t) =>
                t &&
                typeof t.signature === "string" &&
                typeof t.owner === "string" &&
                Number.isInteger(t.lastValidBlockHeight),
            )
            .slice(0, 30),
        );
    } catch {}
    const t = setInterval(() => setNow(Date.now()), 5000);
    return () => clearInterval(t);
  }, []);
  const refresh = useCallback(async () => {
    if (!address || !config || config.status !== "deployed") return;
    setLoading(true);
    try {
      setSnapshot(
        await readSnapshot(makeConnection(), config, new PublicKey(address)),
      );
      setError("");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [address, config]);
  useEffect(() => {
    setSnapshot(null);
    void refresh();
    const t = setInterval(() => void refresh(), 30000);
    return () => clearInterval(t);
  }, [refresh]);
  function journal(tx: PendingTx) {
    setPending((current) => {
      const updated = [
        tx,
        ...current.filter((t) => t.signature !== tx.signature),
      ].slice(0, 30);
      try {
        localStorage.setItem("ajey-transactions-v1", JSON.stringify(updated));
      } catch {
        setError(
          "Transaction submitted, but recovery storage is unavailable. Save the explorer link.",
        );
      }
      return updated;
    });
  }
  async function submit(kind?: "faucet" | "nav") {
    if (submitting.current) return;
    if (!address) return connect();
    if (!config || !snapshot) return;
    submitting.current = true;
    setError("");
    setPhase("Checking accounts and simulating…");
    let submitted: PendingTx | undefined;
    try {
      const connection = makeConnection();
      const fresh = await readSnapshot(
        connection,
        config,
        new PublicKey(address),
      );
      let built;
      if (kind) {
        const response = await fetch("/api/devnet/prepare", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ address, kind }),
        });
        const prepared = await response.json();
        if (!response.ok) throw new Error(prepared.error);
        if (prepared.network !== "devnet")
          throw new Error("Unexpected network");
        const transaction = Transaction.from(
          Buffer.from(prepared.transaction, "base64"),
        );
        if (transaction.feePayer?.toBase58() !== address)
          throw new Error("Unexpected fee payer");
        const simulation = await connection.simulateTransaction(
          new VersionedTransaction(transaction.compileMessage()),
          { sigVerify: false },
        );
        if (simulation.value.err)
          throw new Error(
            "Devnet preparation simulation failed. Ensure your wallet has devnet SOL.",
          );
        built = {
          transaction,
          lastValidBlockHeight: prepared.lastValidBlockHeight,
        };
      } else {
        built = await buildAction(
          connection,
          config,
          new PublicKey(address),
          action,
          parseUnits(amount),
          fresh,
        );
      }
      setPhase("Review the devnet transaction in your wallet…");
      const expectedMessage = Buffer.from(built.transaction.serializeMessage());
      const signed = await sign(built.transaction);
      if (!signed.serializeMessage().equals(expectedMessage))
        throw new Error("Wallet returned a different transaction.");
      if (!signed.verifySignatures())
        throw new Error("Wallet signature verification failed.");
      // Derive and journal the signature BEFORE broadcast so uncertain sends are recoverable.
      const signature = encode58(signed.signature!);
      submitted = {
        signature,
        owner: address,
        action:
          kind === "faucet"
            ? "Claim test tokens"
            : kind === "nav"
              ? "Refresh test NAV"
              : actionNames[action],
        network: "devnet",
        createdAt: Date.now(),
        lastValidBlockHeight: built.lastValidBlockHeight,
        status: "submitted",
      };
      journal(submitted);
      setPhase("Submitting to Solana devnet…");
      try {
        await connection.sendRawTransaction(signed.serialize(), {
          skipPreflight: false,
          maxRetries: 3,
        });
      } catch {
        setPhase("Checking whether Solana received your transaction…");
      }
      const result = await confirmTransaction(
        connection,
        signature,
        built.lastValidBlockHeight,
      );
      journal({ ...submitted, status: result });
      setPhase(
        result === "confirmed"
          ? "Confirmed on Solana devnet."
          : result === "unknown"
            ? "Confirmation is pending. Check its status before retrying."
            : `Transaction ${result}.`,
      );
      await refresh();
    } catch (e) {
      setError((e as Error).message);
      setPhase(
        submitted
          ? "Submission status is uncertain. Check the saved transaction."
          : "",
      );
    } finally {
      submitting.current = false;
    }
  }
  async function reconcile(t: PendingTx) {
    setPhase("Checking saved transaction…");
    try {
      const status = await confirmTransaction(
        makeConnection(),
        t.signature,
        t.lastValidBlockHeight,
      );
      journal({ ...t, status });
      setPhase(`Transaction ${status}.`);
      await refresh();
    } catch (e) {
      setError((e as Error).message);
      setPhase("");
    }
  }
  const busy = phase.includes("…"),
    unresolved = pending.some(
      (t) => t.owner === address && ["submitted", "unknown"].includes(t.status),
    );
  const market = snapshot?.market,
    debt = market
      ? debtAmount(
          snapshot?.position?.debtShares ?? 0n,
          accruedDebt(market, Math.floor(now / 1000)),
          market.debtShares,
        )
      : 0n,
    collateral = snapshot?.position?.collateral ?? 0n,
    price = market ? market.price - market.confidence : 0n,
    hf = healthFactor(collateral, price, debt),
    stale = market ? now / 1000 - market.priceTime > 60 : true;
  const unit =
    action === "supply" || action === "borrow" || action === "repay"
      ? "test USDC"
      : action === "withdraw"
        ? "aUSDC"
        : (config?.ticker ?? "iAJEY");
  return (
    <section className="workspace-section">
      <div className="eyebrow">THE REAL TRANSACTION LAYER</div>
      <div className="section-heading">
        <div>
          <h1>Index. Collateral. Liquidity.</h1>
          <p className="workspace-intro">
            Wallet-signed transactions. On-chain balances. Your keys stay with
            you.
          </p>
        </div>
        <span className="chain-badge">SOLANA DEVNET</span>
      </div>
      <p className="notice">
        <Info size={16} /> Devnet tokens have no monetary value. This is the
        complete testing environment; mainnet deposits are disabled pending an
        independent review and production NAV pricing.
      </p>
      {config?.status !== "deployed" && (
        <div className="panel pending-deploy">
          <Layers size={25} />
          <h2>Devnet market is being prepared.</h2>
          <p>
            The client, transaction builders and contracts are installed.
            Funding and a verified deployed market are required before wallet
            transactions can be enabled.
          </p>
          {config && (
            <a
              href={`https://explorer.solana.com/address/${config.programId}?cluster=devnet`}
              target="_blank"
              rel="noreferrer"
            >
              Program address <ExternalLink size={14} />
            </a>
          )}
        </div>
      )}
      <div className="lending-stats">
        <div>
          <span>Index receipts</span>
          <strong>
            {snapshot ? formatUnits(snapshot.receiptBalance) : "—"}
          </strong>
          <small>{config?.ticker ?? "iAJEY"} · wallet balance</small>
        </div>
        <div>
          <span>Test USDC</span>
          <strong>{snapshot ? formatUnits(snapshot.loanBalance) : "—"}</strong>
          <small>Available in your wallet</small>
        </div>
        <div>
          <span>Collateral</span>
          <strong>{snapshot ? formatUnits(collateral) : "—"}</strong>
          <small>Locked in your position</small>
        </div>
        <div>
          <span>Debt + interest</span>
          <strong>{snapshot ? formatUnits(debt) : "—"}</strong>
          <small>Test USDC · estimated accrual</small>
        </div>
      </div>
      <div className="composer-grid">
        <div className="panel">
          <div className="panel-heading">
            <h3>{config?.name ?? "Ajey Index"}</h3>
            <button
              className="icon-button"
              aria-label="Refresh on-chain balances"
              onClick={refresh}
              disabled={loading || !address}
            >
              <RefreshCw size={16} className={loading ? "spin" : ""} />
            </button>
          </div>
          <div className="chain-actions">
            {(Object.keys(actionNames) as ChainAction[]).map((a) => (
              <button
                key={a}
                className={action === a ? "selected" : ""}
                onClick={() => {
                  setAction(a);
                  setError("");
                  setPhase("");
                }}
              >
                {actionNames[a]}
              </button>
            ))}
          </div>
          <label className="field-label" htmlFor="chain-amount">
            {actionNames[action]} amount
          </label>
          <label className="amount-input">
            <input
              id="chain-amount"
              inputMode="decimal"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
            />
            <b>{unit}</b>
          </label>
          {action === "repay" && debt > 0n && (
            <button
              className="text-button"
              onClick={() => setAmount(formatUnits(debt + debt / 100n + 100n))}
            >
              Set maximum repayment including interest buffer
            </button>
          )}
          {action === "withdraw" && (
            <p className="subtle">
              Enter supply receipt units. Available:{" "}
              {snapshot ? formatUnits(snapshot.supplyBalance) : "—"} aUSDC.
            </p>
          )}
          {config &&
            config.components.length > 0 &&
            (action === "mint" || action === "redeem") && (
              <div className="chain-components">
                <h3>Backing per whole index token</h3>
                {config.components.map((c, i) => (
                  <div key={c.mint}>
                    <span>
                      {formatUnits(BigInt(c.units), c.decimals)} {c.symbol}
                    </span>
                    <span>
                      Wallet:{" "}
                      {snapshot
                        ? formatUnits(
                            snapshot.componentBalances[i] ?? 0n,
                            c.decimals,
                          )
                        : "—"}
                    </span>
                  </div>
                ))}
              </div>
            )}
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          {phase && (
            <p className="success" role="status">
              {phase}
            </p>
          )}
          {unresolved && (
            <p className="notice">
              A submitted transaction needs reconciliation. Check its status
              below before starting another.
            </p>
          )}
          <button
            className="primary full"
            disabled={
              busy ||
              (!!address &&
                (!config?.transactionsEnabled || !snapshot || unresolved))
            }
            onClick={() => submit()}
          >
            {!address
              ? "Connect wallet"
              : busy
                ? "Working…"
                : `Review ${actionNames[action].toLowerCase()}`}
            <ArrowUpRight size={16} />
          </button>
          <p className="subtle">
            Every action is simulated before your wallet signs. Never share your
            recovery phrase. Network fees and token-account rent are paid in
            devnet SOL.
          </p>
        </div>
        <div className="panel">
          <div className="eyebrow">POSITION HEALTH</div>
          <div
            className={`health-panel ${hf !== null && hf < 1 ? "danger" : ""}`}
            style={{ marginTop: 24 }}
          >
            <div>
              <Shield size={18} />
              <span>Health factor</span>
              <strong>
                {!snapshot ? "—" : hf === null ? "∞" : hf.toFixed(2)}
              </strong>
            </div>
            <p>
              Liquidatable below 1.00. Borrowing limit: 35% LTV. Liquidation
              threshold: 50%.
            </p>
          </div>
          <div className="loan-details">
            <div>
              <span>Oracle freshness</span>
              <b>
                {!market
                  ? "—"
                  : stale
                    ? "Stale · borrowing blocked"
                    : `${Math.max(0, Math.floor(now / 1000 - market.priceTime))} seconds ago`}
              </b>
            </div>
            <div>
              <span>Market liquidity</span>
              <b>{market ? `${formatUnits(market.cash)} test USDC` : "—"}</b>
            </div>
            <div>
              <span>Borrow APR</span>
              <b>{market ? `${market.aprBps / 100}% fixed` : "—"}</b>
            </div>
            <div>
              <span>Wallet SOL</span>
              <b>{snapshot ? formatUnits(snapshot.sol, 9) : "—"}</b>
            </div>
            <div>
              <span>Account data slot</span>
              <b>{snapshot?.slot ?? "—"}</b>
            </div>
          </div>
          <p className="notice">
            The devnet NAV is published by a trusted operator. It is not a
            decentralized production oracle.
          </p>
          <a
            className="secondary full"
            href="https://faucet.solana.com/"
            target="_blank"
            rel="noreferrer"
          >
            Get devnet SOL <ExternalLink size={14} />
          </a>
          <button
            className="text-button full"
            disabled={!address || busy || !config?.transactionsEnabled}
            onClick={async () => {
              setPhase("Requesting test tokens…");
              setError("");
              try {
                const r = await fetch("/api/devnet/faucet", {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({ owner: address }),
                });
                const d = await r.json();
                if (!r.ok) throw new Error(d.error ?? "Faucet unavailable");
                setPhase(
                  "Test tokens requested. Refresh balances in a moment.",
                );
                await refresh();
              } catch (e) {
                setError((e as Error).message);
                setPhase("");
              }
            }}
          >
            Get test basket tokens and test USDC
          </button>
        </div>
      </div>
      <div className="panel transaction-panel">
        <h3>Transaction history</h3>
        <p className="subtle">
          Saved on this device. Confirmations are checked against Solana.
        </p>
        {pending.filter((t) => t.owner === address).length === 0 ? (
          <p className="subtle">
            Your submitted transactions will appear here.
          </p>
        ) : (
          pending
            .filter((t) => t.owner === address)
            .map((t) => (
              <div className="transaction-row" key={t.signature}>
                <div>
                  <b>{t.action}</b>
                  <small>{new Date(t.createdAt).toLocaleString()}</small>
                </div>
                <span>{t.status}</span>
                <a
                  href={`https://explorer.solana.com/tx/${t.signature}?cluster=devnet`}
                  target="_blank"
                  rel="noreferrer"
                  aria-label={`View ${t.action} transaction`}
                >
                  <ExternalLink size={15} />
                </a>
                {["submitted", "unknown"].includes(t.status) && (
                  <button
                    className="secondary"
                    disabled={busy}
                    onClick={() => reconcile(t)}
                  >
                    Check status
                  </button>
                )}
              </div>
            ))
        )}
      </div>
    </section>
  );
}
// Base58 without a Node-only dependency in the wallet bundle.
function encode58(bytes: Uint8Array) {
  const alphabet = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
  let n = 0n;
  for (const b of bytes) n = n * 256n + BigInt(b);
  let out = "";
  while (n) {
    out = alphabet[Number(n % 58n)] + out;
    n /= 58n;
  }
  for (const b of bytes) {
    if (b !== 0) break;
    out = "1" + out;
  }
  return out;
}
