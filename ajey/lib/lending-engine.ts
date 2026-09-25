export const LTV = 0.35;
export const LIQUIDATION_THRESHOLD = 0.5;
export type LendingState = {
  cash: number;
  supply: number;
  collateral: Record<string, number>;
  debt: Record<string, number>;
};
export const initialLending: LendingState = {
  cash: 10000,
  supply: 0,
  collateral: {},
  debt: {},
};
export function health(collateral: number, debt: number, price = 1) {
  return debt === 0
    ? Infinity
    : (collateral * price * LIQUIDATION_THRESHOLD) / debt;
}
export function lendingAction(
  state: LendingState,
  action: "supply" | "withdraw" | "collateral" | "release" | "borrow" | "repay",
  amount: number,
  market: string,
  availableReceipts: number,
  price = 1,
): LendingState {
  if (
    !Number.isFinite(amount) ||
    amount <= 0 ||
    (Math.round(amount * 100) !== amount * 100 &&
      Math.abs(Math.round(amount * 100) - amount * 100) > 1e-7) ||
    amount > 1000000
  )
    throw new Error("Enter a positive amount with up to two decimals.");
  if (!Number.isFinite(price) || price <= 0) throw new Error("Invalid price.");
  const s: LendingState = {
    ...state,
    collateral: { ...state.collateral },
    debt: { ...state.debt },
  };
  const c = s.collateral[market] ?? 0,
    d = s.debt[market] ?? 0;
  if (action === "supply") {
    if (amount > s.cash) throw new Error("Not enough paper USDC.");
    s.cash -= amount;
    s.supply += amount;
  }
  if (action === "withdraw") {
    if (amount > s.supply) throw new Error("Amount exceeds your supply.");
    s.supply -= amount;
    s.cash += amount;
  }
  if (action === "collateral") {
    if (amount > availableReceipts - c + 1e-8)
      throw new Error(
        "Not enough index receipts. Simulate an index allocation first.",
      );
    s.collateral[market] = c + amount;
  }
  if (action === "release") {
    if (amount > c) throw new Error("Amount exceeds your collateral.");
    if ((c - amount) * price * LTV + 1e-8 < d)
      throw new Error("Repay debt before releasing this collateral.");
    s.collateral[market] = c - amount;
  }
  if (action === "borrow") {
    if (d + amount > c * price * LTV + 1e-8)
      throw new Error("Amount exceeds the 35% borrowing limit.");
    s.debt[market] = d + amount;
    s.cash += amount;
  }
  if (action === "repay") {
    if (amount > d + 1e-8) throw new Error("Amount exceeds your debt.");
    if (amount > s.cash) throw new Error("Not enough paper USDC.");
    s.debt[market] = Math.max(0, d - amount);
    s.cash -= amount;
  }
  s.cash = Math.round(s.cash * 100) / 100;
  s.supply = Math.round(s.supply * 100) / 100;
  return s;
}
export function parseLending(raw: unknown): LendingState {
  if (!raw || typeof raw !== "object") return initialLending;
  const s = raw as LendingState;
  if (
    !Number.isFinite(s.cash) ||
    s.cash < 0 ||
    !Number.isFinite(s.supply) ||
    s.supply < 0 ||
    !s.collateral ||
    typeof s.collateral !== "object" ||
    !s.debt ||
    typeof s.debt !== "object" ||
    [...Object.values(s.collateral), ...Object.values(s.debt)].some(
      (v) => !Number.isFinite(v) || v < 0,
    )
  )
    return initialLending;
  return s;
}
