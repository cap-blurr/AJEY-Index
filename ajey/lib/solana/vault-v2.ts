import {
  AddressLookupTableAccount,
  ComputeBudgetProgram,
  Connection,
  PublicKey,
  SystemProgram,
  Transaction,
  TransactionInstruction,
  TransactionMessage,
  VersionedTransaction,
} from "@solana/web3.js";
import {
  TOKEN_2022_PROGRAM_ID,
  TOKEN_PROGRAM_ID,
  createAssociatedTokenAccountIdempotentInstruction,
  getAssociatedTokenAddressSync,
} from "@solana/spl-token";
import { Buffer } from "buffer";

export const VAULT_V2_PROGRAM_ID = new PublicKey(
  "EjHrwKTiKvTbCYnCpzK3WSHwG4VA7D5rs7RpnPANqpq",
);
export const DEVNET_GENESIS_HASH = "EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG";

export const SHARE_SCALE = 1_000_000n;
export const K_ONE = 1_000_000_000_000_000_000n;
const HALF_DENOM_SPLIT = 1_000_000_000_000n;
const FULL_SHARE_K_DENOM = 1_000_000_000_000_000_000_000_000n;
export const BPS = 10_000n;
export const SECONDS_PER_DAY = 86_400n;

export const TIER_FLAGSHIP = 0;
export const TIER_CREATOR_STATIC = 1;

export const V2_IX_DISCRIMINATORS = {
  initialize_config: [208, 127, 21, 1, 194, 190, 196, 70],
  initialize_governance: [171, 87, 101, 237, 27, 107, 201, 57],
  rotate_roles: [55, 65, 120, 89, 6, 121, 146, 28],
  propose_admin_transfer: [218, 178, 115, 190, 80, 107, 95, 158],
  accept_admin_transfer: [89, 211, 96, 212, 233, 0, 251, 7],
  set_mint_pause: [103, 88, 153, 34, 135, 17, 220, 85],
  create_basket: [47, 105, 155, 148, 15, 169, 202, 211],
  update_risk_params: [106, 101, 226, 66, 22, 113, 174, 212],
  write_off_frozen_constituent: [189, 113, 151, 88, 145, 157, 27, 68],
  mint_basket: [41, 184, 119, 7, 57, 187, 242, 237],
  burn_for_claim: [9, 98, 81, 254, 171, 176, 153, 244],
  claim_constituents: [146, 112, 182, 121, 169, 84, 224, 124],
  distribute_fees: [120, 56, 27, 7, 53, 176, 113, 186],
  open_zap_order: [117, 48, 127, 118, 159, 212, 242, 44],
  fill_zap_order: [151, 165, 156, 87, 238, 4, 95, 223],
  withdraw_expired_zap: [248, 181, 239, 26, 210, 62, 185, 131],
  propose_rebalance: [11, 89, 222, 191, 238, 93, 94, 177],
  veto_rebalance: [178, 60, 76, 92, 165, 168, 91, 64],
  execute_rebalance: [36, 232, 110, 192, 96, 226, 100, 120],
} as const;

export const V2_ACCOUNT_DISCRIMINATORS = {
  ProtocolConfig: [207, 91, 250, 28, 152, 179, 215, 209],
  GovernanceConfig: [81, 63, 124, 107, 210, 100, 145, 70],
  Basket: [219, 79, 107, 135, 231, 243, 218, 248],
  RedemptionClaim: [149, 237, 45, 152, 22, 195, 42, 72],
  ZapOrder: [109, 157, 139, 148, 25, 235, 57, 188],
  RebalanceProposal: [144, 76, 53, 190, 165, 195, 179, 53],
} as const;

export type V2TestMintMeta = {
  mint: string;
  symbol: string;
  name: string;
  mainnetMint?: string;
  decimals: number;
  isToken2022: boolean;
  referencePriceUsd: number;
};

export type V2RegistryBasket = {
  id: string;
  basketId: string;
  basketPda: string;
  shareMint: string;
  creator: string;
  tier: number;
  name: string;
  symbol: string;
  metaTag: string;
  tagline?: string;
  mintFeeBps: number;
  redeemFeeBps: number;
  streamingFeeBps: number;
  navPerShareUsd: number;
  altAddress?: string;
};

export type V2DeploymentRegistry = {
  network: "devnet";
  programId: string;
  status: string;
  configPda: string | null;
  governancePda?: string | null;
  sharedMintAltAddress?: string | null;
  keeperAltAddress?: string | null;
  admin: string;
  riskKeeper: string;
  guardian: string;
  treasury: string;
  hostFeeRecipient: string;
  hostFeeBps: number;
  zapProtocolFeeBps: number;
  baskets: V2RegistryBasket[];
  testMints: V2TestMintMeta[];
  deployedAt?: string;
};

export type DecodedGovernanceConfig = {
  pendingAdmin: string | null;
  hostFeeRecipient: string;
  adminTransferProposedAt: number;
  roleRotationsCount: bigint;
  lastRotationAt: number;
  bump: number;
};

export type DecodedProtocolConfig = {
  admin: string;
  guardian: string;
  riskKeeper: string;
  treasury: string;
  zapProtocolFeeBps: number;
  maxZapHostFeeBps: number;
  maxBasketFeeBps: number;
  maxStreamingFeeBps: number;
  creatorFeeShareBps: number;
  mintPaused: boolean;
  requireRevokedMintAuthority: boolean;
  bump: number;
};

export type DecodedConstituentSpec = {
  mint: string;
  vaultAta: string;
  baseUnits: bigint;
  decimals: number;
  isToken2022: boolean;
  writtenOff: boolean;
};

export type DecodedBasket = {
  address: string;
  creator: string;
  basketId: bigint;
  tier: number;
  bump: number;
  shareBump: number;
  redeemOnly: boolean;
  mintFeeBps: number;
  redeemFeeBps: number;
  streamingFeeBps: number;
  name: string;
  symbol: string;
  metaTag: string;
  shareMint: string;
  kScale: bigint;
  dailyDecay1e18: bigint;
  lastFeeDay: bigint;
  pendingFeeShares: bigint;
  unitsNonce: bigint;
  supplyCap: bigint;
  capExpiresAt: number;
  constituents: DecodedConstituentSpec[];
};

export type DecodedRedemptionClaim = {
  address: string;
  basket: string;
  redeemer: string;
  claimNonce: bigint;
  bump: number;
  claimedBitmap: number;
  owedAmounts: bigint[];
};

export type DecodedZapOrder = {
  address: string;
  buyer: string;
  basket: string;
  hostFeeRecipient: string;
  orderId: bigint;
  hostFeeBps: number;
  bump: number;
  lamportsEscrowed: bigint;
  startSharesOut: bigint;
  minSharesOut: bigint;
  openedAt: number;
  expiresAt: number;
};

// ---------------------------------------------------------------------------
// Encoders & Fixed-Point Helpers
// ---------------------------------------------------------------------------

export function encodeU8(n: number): Buffer {
  const b = Buffer.alloc(1);
  b.writeUInt8(n);
  return b;
}

export function encodeBool(v: boolean): Buffer {
  return encodeU8(v ? 1 : 0);
}

export function encodeU16(n: number): Buffer {
  const b = Buffer.alloc(2);
  b.writeUInt16LE(n);
  return b;
}

export function encodeU32(n: number): Buffer {
  const b = Buffer.alloc(4);
  b.writeUInt32LE(n >>> 0);
  return b;
}

export function encodeU64(n: bigint | number): Buffer {
  const b = Buffer.alloc(8);
  b.writeBigUInt64LE(BigInt(n));
  return b;
}

export function encodeI64(n: bigint | number): Buffer {
  const b = Buffer.alloc(8);
  b.writeBigInt64LE(BigInt(n));
  return b;
}

export function encodeU128(n: bigint): Buffer {
  const b = Buffer.alloc(16);
  const lo = n & 0xffff_ffff_ffff_ffffn;
  const hi = (n >> 64n) & 0xffff_ffff_ffff_ffffn;
  b.writeBigUInt64LE(lo, 0);
  b.writeBigUInt64LE(hi, 8);
  return b;
}

export function decodeU128(buf: Buffer, offset: number): bigint {
  const lo = buf.readBigUInt64LE(offset);
  const hi = buf.readBigUInt64LE(offset + 8);
  return (hi << 64n) | lo;
}

export function encodeFixedUtf8(text: string, byteLen: number): Buffer {
  const out = Buffer.alloc(byteLen, 0);
  const encoded = Buffer.from(text.trim(), "utf8").subarray(0, byteLen);
  encoded.copy(out, 0);
  return out;
}

const BASE58_ALPHABET = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";

export function encodeBase58(bytes: Uint8Array | readonly number[]): string {
  const input = Uint8Array.from(bytes);
  if (input.length === 0) return "";
  let zeroes = 0;
  while (zeroes < input.length && input[zeroes] === 0) zeroes++;
  let num = 0n;
  for (const b of input) num = (num << 8n) + BigInt(b);
  let out = "";
  while (num > 0n) {
    const rem = Number(num % 58n);
    num /= 58n;
    out = BASE58_ALPHABET[rem] + out;
  }
  return "1".repeat(zeroes) + out;
}

export function decodeFixedUtf8(buf: Buffer, offset: number, len: number): string {
  const slice = buf.subarray(offset, offset + len);
  const zeroIdx = slice.indexOf(0);
  return (zeroIdx >= 0 ? slice.subarray(0, zeroIdx) : slice).toString("utf8");
}

export function mul1e18(a: bigint, b: bigint): bigint {
  return (a * b) / K_ONE;
}

export function pow1e18(base: bigint, exp: bigint): bigint {
  let acc = K_ONE;
  let b = base;
  let e = exp;
  while (e > 0n) {
    if ((e & 1n) === 1n) acc = mul1e18(acc, b);
    e >>= 1n;
    if (e > 0n) b = mul1e18(b, b);
  }
  return acc;
}

/**
 * Binary-searches the exact 1e18 daily decay factor matching `(1 - fee)^(1/365)`
 * so `pow1e18(decay, 365)` matches the on-chain `validate_daily_decay` check.
 */
export function computeDailyDecay1e18(streamingFeeBps: number): bigint {
  if (streamingFeeBps <= 0) return K_ONE;
  const targetAnnual = (K_ONE * (BPS - BigInt(streamingFeeBps))) / BPS;
  let lo = 990_000_000_000_000_000n;
  let hi = K_ONE;
  while (lo < hi) {
    const mid = (lo + hi + 1n) >> 1n;
    if (pow1e18(mid, 365n) <= targetAnnual) {
      lo = mid;
    } else {
      hi = mid - 1n;
    }
  }
  return lo;
}

export function computeConstituentAmount(
  shares: bigint,
  baseUnits: bigint,
  kScale: bigint,
  roundUp: boolean,
): bigint {
  const p = shares * baseUnits;
  const qP = p / FULL_SHARE_K_DENOM;
  const rP = p % FULL_SHARE_K_DENOM;
  const rHi = rP / HALF_DENOM_SPLIT;
  const rLo = rP % HALF_DENOM_SPLIT;
  const mHi = rHi * kScale;
  const lowSum = (mHi % HALF_DENOM_SPLIT) * HALF_DENOM_SPLIT + rLo * kScale;
  let quotient = qP * kScale + mHi / HALF_DENOM_SPLIT + lowSum / FULL_SHARE_K_DENOM;
  const remainder = lowSum % FULL_SHARE_K_DENOM;
  if (roundUp && remainder > 0n) quotient += 1n;
  return quotient;
}

export function computeRequiredZapShares(
  startShares: bigint,
  minShares: bigint,
  openedAt: number,
  expiresAt: number,
  nowSec: number,
): bigint {
  if (nowSec <= openedAt || expiresAt <= openedAt || startShares <= minShares) {
    return startShares;
  }
  if (nowSec >= expiresAt) return minShares;
  const elapsed = BigInt(nowSec - openedAt);
  const duration = BigInt(expiresAt - openedAt);
  const drop = ((startShares - minShares) * elapsed) / duration;
  return startShares - drop;
}

// ---------------------------------------------------------------------------
// PDA Derivations
// ---------------------------------------------------------------------------

export function deriveConfigPda(programId = VAULT_V2_PROGRAM_ID): PublicKey {
  return PublicKey.findProgramAddressSync([Buffer.from("config")], programId)[0];
}

export function deriveGovernancePda(programId = VAULT_V2_PROGRAM_ID): PublicKey {
  return PublicKey.findProgramAddressSync([Buffer.from("governance")], programId)[0];
}

export function deriveBasketPda(
  creator: PublicKey,
  basketId: bigint | number,
  programId = VAULT_V2_PROGRAM_ID,
): PublicKey {
  return PublicKey.findProgramAddressSync(
    [Buffer.from("basket"), creator.toBuffer(), encodeU64(basketId)],
    programId,
  )[0];
}

export function deriveShareMintPda(
  basketPda: PublicKey,
  programId = VAULT_V2_PROGRAM_ID,
): PublicKey {
  return PublicKey.findProgramAddressSync(
    [Buffer.from("shares"), basketPda.toBuffer()],
    programId,
  )[0];
}

export function deriveClaimPda(
  basketPda: PublicKey,
  redeemer: PublicKey,
  claimNonce: bigint | number,
  programId = VAULT_V2_PROGRAM_ID,
): PublicKey {
  return PublicKey.findProgramAddressSync(
    [
      Buffer.from("claim"),
      basketPda.toBuffer(),
      redeemer.toBuffer(),
      encodeU64(claimNonce),
    ],
    programId,
  )[0];
}

export function deriveZapOrderPda(
  buyer: PublicKey,
  orderId: bigint | number,
  programId = VAULT_V2_PROGRAM_ID,
): PublicKey {
  return PublicKey.findProgramAddressSync(
    [Buffer.from("zap"), buyer.toBuffer(), encodeU64(orderId)],
    programId,
  )[0];
}

export function deriveRebalanceProposalPda(
  basketPda: PublicKey,
  proposalNonce: bigint | number,
  programId = VAULT_V2_PROGRAM_ID,
): PublicKey {
  return PublicKey.findProgramAddressSync(
    [Buffer.from("rebalance"), basketPda.toBuffer(), encodeU64(proposalNonce)],
    programId,
  )[0];
}

// ---------------------------------------------------------------------------
// Account Decoders
// ---------------------------------------------------------------------------

function checkDiscriminator(
  data: Buffer,
  name: keyof typeof V2_ACCOUNT_DISCRIMINATORS,
) {
  const expected = Buffer.from(V2_ACCOUNT_DISCRIMINATORS[name]);
  if (data.length < 8 || !data.subarray(0, 8).equals(expected)) {
    throw new Error(`Invalid ${name} account discriminator.`);
  }
}

export function decodeProtocolConfig(raw: Buffer | Uint8Array): DecodedProtocolConfig {
  const data = Buffer.from(raw);
  checkDiscriminator(data, "ProtocolConfig");
  return {
    admin: new PublicKey(data.subarray(8, 40)).toBase58(),
    guardian: new PublicKey(data.subarray(40, 72)).toBase58(),
    riskKeeper: new PublicKey(data.subarray(72, 104)).toBase58(),
    treasury: new PublicKey(data.subarray(104, 136)).toBase58(),
    zapProtocolFeeBps: data.readUInt16LE(136),
    maxZapHostFeeBps: data.readUInt16LE(138),
    maxBasketFeeBps: data.readUInt16LE(140),
    maxStreamingFeeBps: data.readUInt16LE(142),
    creatorFeeShareBps: data.readUInt16LE(144),
    mintPaused: data.readUInt8(146) !== 0,
    requireRevokedMintAuthority: data.readUInt8(147) !== 0,
    bump: data.readUInt8(148),
  };
}

export function decodeGovernanceConfig(raw: Buffer | Uint8Array): DecodedGovernanceConfig {
  const data = Buffer.from(raw);
  checkDiscriminator(data, "GovernanceConfig");
  const pendingPk = new PublicKey(data.subarray(8, 40));
  return {
    pendingAdmin: pendingPk.equals(PublicKey.default) ? null : pendingPk.toBase58(),
    hostFeeRecipient: new PublicKey(data.subarray(40, 72)).toBase58(),
    adminTransferProposedAt: Number(data.readBigInt64LE(72)),
    roleRotationsCount: data.readBigUInt64LE(80),
    lastRotationAt: Number(data.readBigInt64LE(88)),
    bump: data.readUInt8(96),
  };
}

export function decodeBasket(
  address: PublicKey | string,
  raw: Buffer | Uint8Array,
): DecodedBasket {
  const data = Buffer.from(raw);
  checkDiscriminator(data, "Basket");
  const len = data.readUInt32LE(228);
  const constituents: DecodedConstituentSpec[] = [];
  for (let i = 0; i < len; i++) {
    const base = 232 + i * 75;
    constituents.push({
      mint: new PublicKey(data.subarray(base, base + 32)).toBase58(),
      vaultAta: new PublicKey(data.subarray(base + 32, base + 64)).toBase58(),
      baseUnits: data.readBigUInt64LE(base + 64),
      decimals: data.readUInt8(base + 72),
      isToken2022: data.readUInt8(base + 73) !== 0,
      writtenOff: data.readUInt8(base + 74) !== 0,
    });
  }
  return {
    address: typeof address === "string" ? address : address.toBase58(),
    creator: new PublicKey(data.subarray(8, 40)).toBase58(),
    basketId: data.readBigUInt64LE(40),
    tier: data.readUInt8(48),
    bump: data.readUInt8(49),
    shareBump: data.readUInt8(50),
    redeemOnly: data.readUInt8(51) !== 0,
    mintFeeBps: data.readUInt16LE(52),
    redeemFeeBps: data.readUInt16LE(54),
    streamingFeeBps: data.readUInt16LE(56),
    name: decodeFixedUtf8(data, 58, 32),
    symbol: decodeFixedUtf8(data, 90, 10),
    metaTag: decodeFixedUtf8(data, 100, 24),
    shareMint: new PublicKey(data.subarray(124, 156)).toBase58(),
    kScale: decodeU128(data, 156),
    dailyDecay1e18: decodeU128(data, 172),
    lastFeeDay: data.readBigUInt64LE(188),
    pendingFeeShares: data.readBigUInt64LE(196),
    unitsNonce: data.readBigUInt64LE(204),
    supplyCap: data.readBigUInt64LE(212),
    capExpiresAt: Number(data.readBigInt64LE(220)),
    constituents,
  };
}

export function decodeRedemptionClaim(
  address: PublicKey | string,
  raw: Buffer | Uint8Array,
): DecodedRedemptionClaim {
  const data = Buffer.from(raw);
  checkDiscriminator(data, "RedemptionClaim");
  const len = data.readUInt32LE(85);
  const owedAmounts: bigint[] = [];
  for (let i = 0; i < len; i++) {
    owedAmounts.push(data.readBigUInt64LE(89 + i * 8));
  }
  return {
    address: typeof address === "string" ? address : address.toBase58(),
    basket: new PublicKey(data.subarray(8, 40)).toBase58(),
    redeemer: new PublicKey(data.subarray(40, 72)).toBase58(),
    claimNonce: data.readBigUInt64LE(72),
    bump: data.readUInt8(80),
    claimedBitmap: data.readUInt32LE(81),
    owedAmounts,
  };
}

export function decodeZapOrder(
  address: PublicKey | string,
  raw: Buffer | Uint8Array,
): DecodedZapOrder {
  const data = Buffer.from(raw);
  checkDiscriminator(data, "ZapOrder");
  return {
    address: typeof address === "string" ? address : address.toBase58(),
    buyer: new PublicKey(data.subarray(8, 40)).toBase58(),
    basket: new PublicKey(data.subarray(40, 72)).toBase58(),
    hostFeeRecipient: new PublicKey(data.subarray(72, 104)).toBase58(),
    orderId: data.readBigUInt64LE(104),
    hostFeeBps: data.readUInt16LE(112),
    bump: data.readUInt8(114),
    lamportsEscrowed: data.readBigUInt64LE(115),
    startSharesOut: data.readBigUInt64LE(123),
    minSharesOut: data.readBigUInt64LE(131),
    openedAt: Number(data.readBigInt64LE(139)),
    expiresAt: Number(data.readBigInt64LE(147)),
  };
}

// ---------------------------------------------------------------------------
// Instruction & Transaction Builders
// ---------------------------------------------------------------------------

const meta = (pubkey: PublicKey, isWritable = false, isSigner = false) => ({
  pubkey,
  isWritable,
  isSigner,
});

export function buildCreateBasketIx(params: {
  creator: PublicKey;
  basketId: bigint;
  tier: number;
  name: string;
  symbol: string;
  metaTag: string;
  mintFeeBps: number;
  redeemFeeBps: number;
  streamingFeeBps: number;
  initialSupplyCapShares: bigint;
  constituents: Array<{ mint: PublicKey; baseUnits: bigint; isToken2022: boolean }>;
  programId?: PublicKey;
}): {
  ix: TransactionInstruction;
  basketPda: PublicKey;
  shareMintPda: PublicKey;
  ataInitIxs: TransactionInstruction[];
} {
  const programId = params.programId ?? VAULT_V2_PROGRAM_ID;
  const configPda = deriveConfigPda(programId);
  const basketPda = deriveBasketPda(params.creator, params.basketId, programId);
  const shareMintPda = deriveShareMintPda(basketPda, programId);
  const decay = computeDailyDecay1e18(params.streamingFeeBps);

  const inputsBuf = Buffer.concat([
    encodeU32(params.constituents.length),
    ...params.constituents.map((c) => encodeU64(c.baseUnits)),
  ]);

  const data = Buffer.concat([
    Buffer.from(V2_IX_DISCRIMINATORS.create_basket),
    encodeU64(params.basketId),
    encodeU8(params.tier),
    encodeFixedUtf8(params.name, 32),
    encodeFixedUtf8(params.symbol, 10),
    encodeFixedUtf8(params.metaTag, 24),
    encodeU16(params.mintFeeBps),
    encodeU16(params.redeemFeeBps),
    encodeU16(params.streamingFeeBps),
    encodeU128(decay),
    encodeU64(params.initialSupplyCapShares),
    inputsBuf,
  ]);

  const keys = [
    meta(params.creator, true, true),
    meta(configPda, false, false),
    meta(basketPda, true, false),
    meta(shareMintPda, true, false),
    meta(TOKEN_PROGRAM_ID, false, false),
    meta(SystemProgram.programId, false, false),
    ...params.constituents.map((c) => meta(c.mint, false, false)),
  ];

  const ataInitIxs = params.constituents.map((c) => {
    const prog = c.isToken2022 ? TOKEN_2022_PROGRAM_ID : TOKEN_PROGRAM_ID;
    const vaultAta = getAssociatedTokenAddressSync(c.mint, basketPda, true, prog);
    return createAssociatedTokenAccountIdempotentInstruction(
      params.creator,
      vaultAta,
      basketPda,
      c.mint,
      prog,
    );
  });

  return {
    ix: new TransactionInstruction({ programId, keys, data }),
    basketPda,
    shareMintPda,
    ataInitIxs,
  };
}

export function buildMintBasketIx(params: {
  user: PublicKey;
  basket: DecodedBasket;
  grossShares: bigint;
  slippageBps?: number;
  programId?: PublicKey;
}): {
  ix: TransactionInstruction;
  preIxs: TransactionInstruction[];
  requiredAmounts: bigint[];
} {
  const programId = params.programId ?? VAULT_V2_PROGRAM_ID;
  const configPda = deriveConfigPda(programId);
  const basketPda = new PublicKey(params.basket.address);
  const shareMint = new PublicKey(params.basket.shareMint);
  const userShareAta = getAssociatedTokenAddressSync(shareMint, params.user);
  const slip = BigInt(params.slippageBps ?? 50);

  const preIxs: TransactionInstruction[] = [
    ComputeBudgetProgram.setComputeUnitLimit({ units: 450_000 }),
    createAssociatedTokenAccountIdempotentInstruction(
      params.user,
      userShareAta,
      params.user,
      shareMint,
    ),
  ];

  const remKeys: ReturnType<typeof meta>[] = [];
  const requiredAmounts: bigint[] = [];
  const maxAmounts: bigint[] = [];

  for (const c of params.basket.constituents) {
    const mintPk = new PublicKey(c.mint);
    const prog = c.isToken2022 ? TOKEN_2022_PROGRAM_ID : TOKEN_PROGRAM_ID;
    const userAta = getAssociatedTokenAddressSync(mintPk, params.user, false, prog);
    const vaultAta = new PublicKey(c.vaultAta);
    const req = c.writtenOff
      ? 0n
      : computeConstituentAmount(
          params.grossShares,
          c.baseUnits,
          params.basket.kScale,
          true,
        );
    const maxIn = req + (req * slip) / 10_000n + 2n;
    requiredAmounts.push(req);
    maxAmounts.push(maxIn);

    remKeys.push(meta(userAta, true, false));
    remKeys.push(meta(vaultAta, true, false));
    if (c.isToken2022) {
      remKeys.push(meta(mintPk, false, false));
    }
  }

  const data = Buffer.concat([
    Buffer.from(V2_IX_DISCRIMINATORS.mint_basket),
    encodeU64(params.grossShares),
    encodeU64(params.basket.unitsNonce),
    encodeU32(maxAmounts.length),
    ...maxAmounts.map((m) => encodeU64(m)),
  ]);

  const keys = [
    meta(params.user, false, true),
    meta(configPda, false, false),
    meta(basketPda, true, false),
    meta(shareMint, true, false),
    meta(userShareAta, true, false),
    meta(TOKEN_PROGRAM_ID, false, false),
    meta(TOKEN_2022_PROGRAM_ID, false, false),
    ...remKeys,
  ];

  return {
    ix: new TransactionInstruction({ programId, keys, data }),
    preIxs,
    requiredAmounts,
  };
}

export function buildBurnForClaimIx(params: {
  redeemer: PublicKey;
  basket: DecodedBasket;
  burnShares: bigint;
  claimNonce: bigint;
  programId?: PublicKey;
}): {
  ix: TransactionInstruction;
  claimPda: PublicKey;
  expectedOuts: bigint[];
} {
  const programId = params.programId ?? VAULT_V2_PROGRAM_ID;
  const basketPda = new PublicKey(params.basket.address);
  const shareMint = new PublicKey(params.basket.shareMint);
  const redeemerShareAta = getAssociatedTokenAddressSync(shareMint, params.redeemer);
  const claimPda = deriveClaimPda(basketPda, params.redeemer, params.claimNonce, programId);

  const feeShares = (params.burnShares * BigInt(params.basket.redeemFeeBps)) / BPS;
  const netShares = params.burnShares - feeShares;

  const expectedOuts = params.basket.constituents.map((c) =>
    c.writtenOff
      ? 0n
      : computeConstituentAmount(netShares, c.baseUnits, params.basket.kScale, false),
  );
  // Allow tiny 1-day k-decay tolerance on min_amounts_out if clock crosses midnight UTC
  const minOuts = expectedOuts.map((amt) => (amt > 5n ? (amt * 9_990n) / 10_000n : 0n));

  const data = Buffer.concat([
    Buffer.from(V2_IX_DISCRIMINATORS.burn_for_claim),
    encodeU64(params.burnShares),
    encodeU64(params.claimNonce),
    encodeU64(params.basket.unitsNonce),
    encodeU32(minOuts.length),
    ...minOuts.map((m) => encodeU64(m)),
  ]);

  const keys = [
    meta(params.redeemer, true, true),
    meta(basketPda, true, false),
    meta(shareMint, true, false),
    meta(redeemerShareAta, true, false),
    meta(claimPda, true, false),
    meta(TOKEN_PROGRAM_ID, false, false),
    meta(SystemProgram.programId, false, false),
  ];

  return {
    ix: new TransactionInstruction({ programId, keys, data }),
    claimPda,
    expectedOuts,
  };
}

export function buildClaimConstituentsIx(params: {
  caller: PublicKey;
  redeemer: PublicKey;
  basket: DecodedBasket;
  claimPda: PublicKey;
  indices: number[];
  programId?: PublicKey;
}): {
  ix: TransactionInstruction;
  ataInitIxs: TransactionInstruction[];
} {
  const programId = params.programId ?? VAULT_V2_PROGRAM_ID;
  const basketPda = new PublicKey(params.basket.address);
  const ataInitIxs: TransactionInstruction[] = [];
  const remKeys: ReturnType<typeof meta>[] = [];

  for (const idx of params.indices) {
    const c = params.basket.constituents[idx];
    const mintPk = new PublicKey(c.mint);
    const prog = c.isToken2022 ? TOKEN_2022_PROGRAM_ID : TOKEN_PROGRAM_ID;
    const redeemerAta = getAssociatedTokenAddressSync(mintPk, params.redeemer, false, prog);
    const vaultAta = new PublicKey(c.vaultAta);
    ataInitIxs.push(
      createAssociatedTokenAccountIdempotentInstruction(
        params.caller,
        redeemerAta,
        params.redeemer,
        mintPk,
        prog,
      ),
    );
    remKeys.push(meta(vaultAta, true, false));
    remKeys.push(meta(redeemerAta, true, false));
    if (c.isToken2022) {
      remKeys.push(meta(mintPk, false, false));
    }
  }

  const data = Buffer.concat([
    Buffer.from(V2_IX_DISCRIMINATORS.claim_constituents),
    encodeU32(params.indices.length),
    Buffer.from(params.indices),
  ]);

  const keys = [
    meta(params.caller, true, true),
    meta(params.redeemer, true, false),
    meta(basketPda, false, false),
    meta(params.claimPda, true, false),
    meta(TOKEN_PROGRAM_ID, false, false),
    meta(TOKEN_2022_PROGRAM_ID, false, false),
    ...remKeys,
  ];

  return {
    ix: new TransactionInstruction({ programId, keys, data }),
    ataInitIxs,
  };
}

export function buildOpenZapOrderIx(params: {
  buyer: PublicKey;
  basketPda: PublicKey;
  hostFeeRecipient: PublicKey;
  orderId: bigint;
  lamportsIn: bigint;
  startSharesOut: bigint;
  minSharesOut: bigint;
  durationSeconds?: number;
  hostFeeBps?: number;
  programId?: PublicKey;
}): {
  ix: TransactionInstruction;
  zapOrderPda: PublicKey;
} {
  const programId = params.programId ?? VAULT_V2_PROGRAM_ID;
  const configPda = deriveConfigPda(programId);
  const zapOrderPda = deriveZapOrderPda(params.buyer, params.orderId, programId);
  const duration = params.durationSeconds ?? 300;
  const hostFeeBps = params.hostFeeBps ?? 30;

  const data = Buffer.concat([
    Buffer.from(V2_IX_DISCRIMINATORS.open_zap_order),
    encodeU64(params.orderId),
    encodeU64(params.lamportsIn),
    encodeU64(params.startSharesOut),
    encodeU64(params.minSharesOut),
    encodeI64(duration),
    encodeU16(hostFeeBps),
  ]);

  const keys = [
    meta(params.buyer, true, true),
    meta(configPda, false, false),
    meta(params.basketPda, false, false),
    meta(params.hostFeeRecipient, false, false),
    meta(zapOrderPda, true, false),
    meta(SystemProgram.programId, false, false),
  ];

  return {
    ix: new TransactionInstruction({ programId, keys, data }),
    zapOrderPda,
  };
}

export function buildWithdrawExpiredZapIx(params: {
  buyer: PublicKey;
  zapOrderPda: PublicKey;
  programId?: PublicKey;
}): TransactionInstruction {
  const programId = params.programId ?? VAULT_V2_PROGRAM_ID;
  return new TransactionInstruction({
    programId,
    keys: [
      meta(params.buyer, true, true),
      meta(params.zapOrderPda, true, false),
    ],
    data: Buffer.from(V2_IX_DISCRIMINATORS.withdraw_expired_zap),
  });
}

export function buildDistributeFeesIx(params: {
  caller: PublicKey;
  basket: DecodedBasket;
  treasury: PublicKey;
  programId?: PublicKey;
}): {
  ix: TransactionInstruction;
  preIxs: TransactionInstruction[];
} {
  const programId = params.programId ?? VAULT_V2_PROGRAM_ID;
  const configPda = deriveConfigPda(programId);
  const basketPda = new PublicKey(params.basket.address);
  const shareMint = new PublicKey(params.basket.shareMint);
  const creatorPk = new PublicKey(params.basket.creator);
  const treasuryAta = getAssociatedTokenAddressSync(shareMint, params.treasury);
  const creatorAta = getAssociatedTokenAddressSync(shareMint, creatorPk);

  const preIxs = [
    createAssociatedTokenAccountIdempotentInstruction(
      params.caller,
      treasuryAta,
      params.treasury,
      shareMint,
    ),
    createAssociatedTokenAccountIdempotentInstruction(
      params.caller,
      creatorAta,
      creatorPk,
      shareMint,
    ),
  ];

  const keys = [
    meta(params.caller, false, true),
    meta(configPda, false, false),
    meta(basketPda, true, false),
    meta(shareMint, true, false),
    meta(treasuryAta, true, false),
    meta(creatorAta, true, false),
    meta(TOKEN_PROGRAM_ID, false, false),
  ];

  return {
    ix: new TransactionInstruction({
      programId,
      keys,
      data: Buffer.from(V2_IX_DISCRIMINATORS.distribute_fees),
    }),
    preIxs,
  };
}

export function buildSetMintPauseIx(params: {
  authority: PublicKey;
  paused: boolean;
  programId?: PublicKey;
}): TransactionInstruction {
  const programId = params.programId ?? VAULT_V2_PROGRAM_ID;
  const configPda = deriveConfigPda(programId);
  return new TransactionInstruction({
    programId,
    keys: [
      meta(params.authority, false, true),
      meta(configPda, true, false),
    ],
    data: Buffer.concat([
      Buffer.from(V2_IX_DISCRIMINATORS.set_mint_pause),
      encodeBool(params.paused),
    ]),
  });
}

export function buildInitializeGovernanceIx(params: {
  admin: PublicKey;
  newGuardian: PublicKey;
  newRiskKeeper: PublicKey;
  newTreasury: PublicKey;
  hostFeeRecipient: PublicKey;
  programId?: PublicKey;
}): { ix: TransactionInstruction; governancePda: PublicKey } {
  const programId = params.programId ?? VAULT_V2_PROGRAM_ID;
  const configPda = deriveConfigPda(programId);
  const governancePda = deriveGovernancePda(programId);
  const data = Buffer.concat([
    Buffer.from(V2_IX_DISCRIMINATORS.initialize_governance),
    params.newGuardian.toBuffer(),
    params.newRiskKeeper.toBuffer(),
    params.newTreasury.toBuffer(),
    params.hostFeeRecipient.toBuffer(),
  ]);
  return {
    ix: new TransactionInstruction({
      programId,
      keys: [
        meta(params.admin, true, true),
        meta(configPda, true, false),
        meta(governancePda, true, false),
        meta(SystemProgram.programId, false, false),
      ],
      data,
    }),
    governancePda,
  };
}

export function buildRotateRolesIx(params: {
  admin: PublicKey;
  newGuardian: PublicKey;
  newRiskKeeper: PublicKey;
  newTreasury: PublicKey;
  newHostFeeRecipient: PublicKey;
  programId?: PublicKey;
}): TransactionInstruction {
  const programId = params.programId ?? VAULT_V2_PROGRAM_ID;
  const configPda = deriveConfigPda(programId);
  const governancePda = deriveGovernancePda(programId);
  return new TransactionInstruction({
    programId,
    keys: [
      meta(params.admin, false, true),
      meta(configPda, true, false),
      meta(governancePda, true, false),
    ],
    data: Buffer.concat([
      Buffer.from(V2_IX_DISCRIMINATORS.rotate_roles),
      params.newGuardian.toBuffer(),
      params.newRiskKeeper.toBuffer(),
      params.newTreasury.toBuffer(),
      params.newHostFeeRecipient.toBuffer(),
    ]),
  });
}

export function buildProposeAdminTransferIx(params: {
  admin: PublicKey;
  proposedAdmin: PublicKey;
  programId?: PublicKey;
}): TransactionInstruction {
  const programId = params.programId ?? VAULT_V2_PROGRAM_ID;
  const configPda = deriveConfigPda(programId);
  const governancePda = deriveGovernancePda(programId);
  return new TransactionInstruction({
    programId,
    keys: [
      meta(params.admin, false, true),
      meta(configPda, false, false),
      meta(governancePda, true, false),
    ],
    data: Buffer.concat([
      Buffer.from(V2_IX_DISCRIMINATORS.propose_admin_transfer),
      params.proposedAdmin.toBuffer(),
    ]),
  });
}

export function buildAcceptAdminTransferIx(params: {
  newAdmin: PublicKey;
  programId?: PublicKey;
}): TransactionInstruction {
  const programId = params.programId ?? VAULT_V2_PROGRAM_ID;
  const configPda = deriveConfigPda(programId);
  const governancePda = deriveGovernancePda(programId);
  return new TransactionInstruction({
    programId,
    keys: [
      meta(params.newAdmin, false, true),
      meta(configPda, true, false),
      meta(governancePda, true, false),
    ],
    data: Buffer.from(V2_IX_DISCRIMINATORS.accept_admin_transfer),
  });
}

export async function finalizeUnsignedTx(
  connection: Connection,
  feePayer: PublicKey,
  ixs: TransactionInstruction[],
): Promise<{ transaction: Transaction; lastValidBlockHeight: number }> {
  const tx = new Transaction();
  for (const ix of ixs) tx.add(ix);
  const latest = await connection.getLatestBlockhash("confirmed");
  tx.feePayer = feePayer;
  tx.recentBlockhash = latest.blockhash;
  return { transaction: tx, lastValidBlockHeight: latest.lastValidBlockHeight };
}

export async function finalizeVersionedTx(
  connection: Connection,
  feePayer: PublicKey,
  ixs: TransactionInstruction[],
  lookupTables: AddressLookupTableAccount[] = [],
): Promise<{ transaction: VersionedTransaction; lastValidBlockHeight: number }> {
  const latest = await connection.getLatestBlockhash("confirmed");
  const msg = new TransactionMessage({
    payerKey: feePayer,
    recentBlockhash: latest.blockhash,
    instructions: ixs,
  }).compileToV0Message(lookupTables);
  return {
    transaction: new VersionedTransaction(msg),
    lastValidBlockHeight: latest.lastValidBlockHeight,
  };
}
