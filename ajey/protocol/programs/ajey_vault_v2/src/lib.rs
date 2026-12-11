#![allow(unexpected_cfgs)]

use anchor_lang::prelude::*;
use anchor_lang::solana_program::program_pack::Pack;
use anchor_lang::system_program::{self, Transfer as SystemTransfer};
use anchor_lang::AccountsClose;
use anchor_spl::{
    associated_token::get_associated_token_address_with_program_id,
    token::{self, Burn, Mint, MintTo, Token, TokenAccount, Transfer},
    token_2022::{self, TransferChecked as TransferChecked2022},
};

declare_id!("EjHrwKTiKvTbCYnCpzK3WSHwG4VA7D5rs7RpnPANqpq");

pub const SHARE_SCALE: u64 = 1_000_000;
pub const K_ONE: u128 = 1_000_000_000_000_000_000;
pub const HALF_DENOM_SPLIT: u128 = 1_000_000_000_000; // 1e12
pub const FULL_SHARE_K_DENOM: u128 = 1_000_000_000_000_000_000_000_000; // 1e24 = SHARE_SCALE * K_ONE
pub const BPS: u128 = 10_000;
pub const SECONDS_PER_DAY: i64 = 86_400;
pub const MIN_CONSTITUENTS: usize = 5;
pub const MAX_CONSTITUENTS: usize = 20;
pub const MAX_TX_ACCOUNTS: usize = 64;
pub const DEFAULT_CREATOR_CAP_SHARES: u64 = 25_000 * SHARE_SCALE;
pub const MIN_REBALANCE_DELAY_SECS: i64 = 86_400;
pub const DECAY_ANNUAL_TOLERANCE_1E18: u128 = 2_000_000_000_000; // 2e-6 tolerance on (daily_decay)^365

pub const TIER_FLAGSHIP: u8 = 0;
pub const TIER_CREATOR_STATIC: u8 = 1;

#[program]
pub mod ajey_vault_v2 {
    use super::*;

    pub fn initialize_config(ctx: Context<InitializeConfig>, args: InitConfigArgs) -> Result<()> {
        let admin_key = ctx.accounts.admin.key();
        require!(
            admin_key != Pubkey::default()
                && args.guardian != Pubkey::default()
                && args.risk_keeper != Pubkey::default()
                && args.treasury != Pubkey::default(),
            VaultError::InvalidRoleKey
        );
        require!(
            admin_key != args.guardian
                && admin_key != args.risk_keeper
                && admin_key != args.treasury
                && args.guardian != args.risk_keeper
                && args.treasury != args.risk_keeper
                && args.treasury != args.guardian,
            VaultError::RoleSeparationViolation
        );
        require!(
            args.zap_protocol_fee_bps <= 200
                && args.max_zap_host_fee_bps <= 200
                && args.max_basket_fee_bps <= 100
                && args.max_streaming_fee_bps <= 1_000
                && args.creator_fee_share_bps <= 10_000,
            VaultError::FeeOutOfBounds
        );

        let cfg = &mut ctx.accounts.config;
        cfg.admin = admin_key;
        cfg.guardian = args.guardian;
        cfg.risk_keeper = args.risk_keeper;
        cfg.treasury = args.treasury;
        cfg.zap_protocol_fee_bps = args.zap_protocol_fee_bps;
        cfg.max_zap_host_fee_bps = args.max_zap_host_fee_bps;
        cfg.max_basket_fee_bps = args.max_basket_fee_bps;
        cfg.max_streaming_fee_bps = args.max_streaming_fee_bps;
        cfg.creator_fee_share_bps = args.creator_fee_share_bps;
        cfg.mint_paused = false;
        cfg.require_revoked_mint_authority = args.require_revoked_mint_authority;
        cfg.bump = ctx.bumps.config;
        Ok(())
    }

    pub fn initialize_governance(
        ctx: Context<InitializeGovernance>,
        new_guardian: Pubkey,
        new_risk_keeper: Pubkey,
        new_treasury: Pubkey,
        host_fee_recipient: Pubkey,
    ) -> Result<()> {
        let cfg = &mut ctx.accounts.config;
        require_keys_eq!(
            ctx.accounts.admin.key(),
            cfg.admin,
            VaultError::Unauthorized
        );
        validate_role_separation(
            cfg.admin,
            new_guardian,
            new_risk_keeper,
            new_treasury,
            host_fee_recipient,
        )?;

        cfg.guardian = new_guardian;
        cfg.risk_keeper = new_risk_keeper;
        cfg.treasury = new_treasury;

        let now = Clock::get()?.unix_timestamp;
        let gov = &mut ctx.accounts.governance;
        gov.pending_admin = Pubkey::default();
        gov.host_fee_recipient = host_fee_recipient;
        gov.admin_transfer_proposed_at = 0;
        gov.role_rotations_count = 1;
        gov.last_rotation_at = now;
        gov.bump = ctx.bumps.governance;
        Ok(())
    }

    pub fn rotate_roles(
        ctx: Context<RotateRoles>,
        new_guardian: Pubkey,
        new_risk_keeper: Pubkey,
        new_treasury: Pubkey,
        new_host_fee_recipient: Pubkey,
    ) -> Result<()> {
        let cfg = &mut ctx.accounts.config;
        require_keys_eq!(
            ctx.accounts.admin.key(),
            cfg.admin,
            VaultError::Unauthorized
        );
        validate_role_separation(
            cfg.admin,
            new_guardian,
            new_risk_keeper,
            new_treasury,
            new_host_fee_recipient,
        )?;

        cfg.guardian = new_guardian;
        cfg.risk_keeper = new_risk_keeper;
        cfg.treasury = new_treasury;

        let now = Clock::get()?.unix_timestamp;
        let gov = &mut ctx.accounts.governance;
        gov.host_fee_recipient = new_host_fee_recipient;
        gov.role_rotations_count = gov
            .role_rotations_count
            .checked_add(1)
            .ok_or(VaultError::MathOverflow)?;
        gov.last_rotation_at = now;
        Ok(())
    }

    pub fn propose_admin_transfer(
        ctx: Context<ProposeAdminTransfer>,
        proposed_admin: Pubkey,
    ) -> Result<()> {
        let cfg = &ctx.accounts.config;
        require_keys_eq!(
            ctx.accounts.admin.key(),
            cfg.admin,
            VaultError::Unauthorized
        );
        let gov = &mut ctx.accounts.governance;
        // Passing Pubkey::default() or current admin cancels an open pending transfer.
        if proposed_admin == Pubkey::default() || proposed_admin == cfg.admin {
            gov.pending_admin = Pubkey::default();
            gov.admin_transfer_proposed_at = 0;
            return Ok(());
        }
        validate_role_separation(
            proposed_admin,
            cfg.guardian,
            cfg.risk_keeper,
            cfg.treasury,
            gov.host_fee_recipient,
        )?;
        gov.pending_admin = proposed_admin;
        gov.admin_transfer_proposed_at = Clock::get()?.unix_timestamp;
        Ok(())
    }

    pub fn accept_admin_transfer(ctx: Context<AcceptAdminTransfer>) -> Result<()> {
        let cfg = &mut ctx.accounts.config;
        let gov = &mut ctx.accounts.governance;
        let caller = ctx.accounts.new_admin.key();
        require!(
            gov.pending_admin != Pubkey::default() && caller == gov.pending_admin,
            VaultError::NoPendingAdminTransfer
        );
        validate_role_separation(
            caller,
            cfg.guardian,
            cfg.risk_keeper,
            cfg.treasury,
            gov.host_fee_recipient,
        )?;

        cfg.admin = caller;
        gov.pending_admin = Pubkey::default();
        gov.admin_transfer_proposed_at = 0;
        gov.role_rotations_count = gov
            .role_rotations_count
            .checked_add(1)
            .ok_or(VaultError::MathOverflow)?;
        gov.last_rotation_at = Clock::get()?.unix_timestamp;
        Ok(())
    }

    pub fn set_mint_pause(ctx: Context<SetMintPause>, paused: bool) -> Result<()> {
        let cfg = &mut ctx.accounts.config;
        let caller = ctx.accounts.authority.key();
        if paused {
            require!(
                caller == cfg.admin || caller == cfg.guardian,
                VaultError::Unauthorized
            );
        } else {
            require!(caller == cfg.admin, VaultError::Unauthorized);
        }
        cfg.mint_paused = paused;
        Ok(())
    }

    pub fn create_basket(ctx: Context<CreateBasket>, args: CreateBasketArgs) -> Result<()> {
        let cfg = &ctx.accounts.config;
        require!(
            args.tier == TIER_FLAGSHIP || args.tier == TIER_CREATOR_STATIC,
            VaultError::InvalidTier
        );
        let creator_key = ctx.accounts.creator.key();
        if args.tier == TIER_FLAGSHIP {
            require!(
                creator_key == cfg.admin || creator_key == cfg.risk_keeper,
                VaultError::Unauthorized
            );
        }

        require!(
            args.mint_fee_bps <= cfg.max_basket_fee_bps
                && args.redeem_fee_bps <= cfg.max_basket_fee_bps
                && args.streaming_fee_bps <= cfg.max_streaming_fee_bps,
            VaultError::FeeOutOfBounds
        );
        validate_daily_decay(args.streaming_fee_bps, args.daily_decay_1e18)?;

        let n = args.base_units.len();
        require!(
            (MIN_CONSTITUENTS..=MAX_CONSTITUENTS).contains(&n),
            VaultError::InvalidBasketSize
        );
        require!(
            ctx.remaining_accounts.len() == n,
            VaultError::AccountCountMismatch
        );

        let basket_key = ctx.accounts.basket.key();
        let share_mint_key = ctx.accounts.share_mint.key();

        let mut specs = Vec::with_capacity(n);
        let mut n_spl: usize = 0;
        let mut n_t22: usize = 0;

        for (i, &base_units) in args.base_units.iter().enumerate() {
            let mint_info = &ctx.remaining_accounts[i];
            let mint_key = mint_info.key();
            require!(
                base_units > 0 && mint_key != share_mint_key,
                VaultError::InvalidConstituent
            );
            require!(
                !specs.iter().any(|prev: &ConstituentSpec| prev.mint == mint_key),
                VaultError::DuplicateConstituent
            );

            let is_t22 = if *mint_info.owner == token::ID {
                n_spl += 1;
                false
            } else if *mint_info.owner == token_2022::ID {
                n_t22 += 1;
                true
            } else {
                return err!(VaultError::UnsupportedTokenProgram);
            };

            let decimals = inspect_and_validate_mint(
                mint_info,
                is_t22,
                cfg.require_revoked_mint_authority,
                cfg.risk_keeper,
            )?;

            let vault_ata = get_associated_token_address_with_program_id(
                &basket_key,
                &mint_key,
                mint_info.owner,
            );

            specs.push(ConstituentSpec {
                mint: mint_key,
                vault_ata,
                base_units,
                decimals,
                is_token_2022: is_t22,
                written_off: false,
            });
        }

        let shared_overhead = if args.tier == TIER_FLAGSHIP { 14 } else { 12 };
        let required_accounts = shared_overhead + 2 * n_spl + 3 * n_t22;
        require!(
            required_accounts <= MAX_TX_ACCOUNTS,
            VaultError::AccountBudgetExceeded
        );

        let now = Clock::get()?.unix_timestamp;
        require!(now >= 0, VaultError::InvalidTimestamp);
        let now_day = (now / SECONDS_PER_DAY) as u64;

        let initial_cap = if creator_key == cfg.admin || creator_key == cfg.risk_keeper {
            require!(args.initial_supply_cap >= SHARE_SCALE, VaultError::InvalidSupplyCap);
            args.initial_supply_cap
        } else {
            args.initial_supply_cap
                .clamp(SHARE_SCALE, DEFAULT_CREATOR_CAP_SHARES)
        };

        let b = &mut ctx.accounts.basket;
        b.creator = creator_key;
        b.basket_id = args.basket_id;
        b.tier = args.tier;
        b.bump = ctx.bumps.basket;
        b.share_bump = ctx.bumps.share_mint;
        b.redeem_only = false;
        b.mint_fee_bps = args.mint_fee_bps;
        b.redeem_fee_bps = args.redeem_fee_bps;
        b.streaming_fee_bps = args.streaming_fee_bps;
        b.name = args.name;
        b.symbol = args.symbol;
        b.meta_tag = args.meta_tag;
        b.share_mint = share_mint_key;
        b.k_scale = K_ONE;
        b.daily_decay_1e18 = args.daily_decay_1e18;
        b.last_fee_day = now_day;
        b.pending_fee_shares = 0;
        b.units_nonce = 1;
        b.supply_cap = initial_cap;
        b.cap_expires_at = now
            .checked_add(SECONDS_PER_DAY)
            .ok_or(VaultError::MathOverflow)?;
        b.constituents = specs;

        Ok(())
    }

    pub fn update_risk_params(
        ctx: Context<UpdateRiskParams>,
        new_supply_cap: u64,
        validity_seconds: i64,
        redeem_only: bool,
    ) -> Result<()> {
        let cfg = &ctx.accounts.config;
        let caller = ctx.accounts.authority.key();
        require!(
            caller == cfg.risk_keeper || caller == cfg.admin,
            VaultError::Unauthorized
        );
        require!(
            validity_seconds > 0 && validity_seconds <= SECONDS_PER_DAY,
            VaultError::InvalidCapValidity
        );

        let now = Clock::get()?.unix_timestamp;
        let b = &mut ctx.accounts.basket;
        accrue_streaming_fee(b, ctx.accounts.share_mint.supply, now)?;

        b.supply_cap = new_supply_cap;
        b.cap_expires_at = now
            .checked_add(validity_seconds)
            .ok_or(VaultError::MathOverflow)?;
        b.redeem_only = redeem_only;
        Ok(())
    }

    pub fn write_off_frozen_constituent(
        ctx: Context<WriteOffConstituent>,
        constituent_index: u8,
    ) -> Result<()> {
        let cfg = &ctx.accounts.config;
        let caller = ctx.accounts.authority.key();
        require!(
            caller == cfg.guardian || caller == cfg.admin,
            VaultError::Unauthorized
        );

        let now = Clock::get()?.unix_timestamp;
        let b = &mut ctx.accounts.basket;
        accrue_streaming_fee(b, ctx.accounts.share_mint.supply, now)?;

        let idx = constituent_index as usize;
        require!(idx < b.constituents.len(), VaultError::InvalidConstituentIndex);
        let spec = &b.constituents[idx];
        require!(!spec.written_off, VaultError::AlreadyWrittenOff);
        require_keys_eq!(
            ctx.accounts.vault_ata.key(),
            spec.vault_ata,
            VaultError::AccountMismatch
        );

        // Verify the vault's token account for this constituent is actually frozen on-chain.
        require!(
            is_token_account_frozen(&ctx.accounts.vault_ata)?,
            VaultError::ConstituentNotFrozen
        );

        let spec_mut = &mut b.constituents[idx];
        spec_mut.written_off = true;
        spec_mut.base_units = 0;
        b.units_nonce = b
            .units_nonce
            .checked_add(1)
            .ok_or(VaultError::MathOverflow)?;
        Ok(())
    }

    pub fn mint_basket<'info>(
        ctx: Context<'_, '_, '_, 'info, MintBasket<'info>>,
        gross_shares: u64,
        expected_units_nonce: u64,
        max_amounts_in: Vec<u64>,
    ) -> Result<()> {
        let cfg = &ctx.accounts.config;
        require!(!cfg.mint_paused, VaultError::MintPaused);
        require!(gross_shares >= SHARE_SCALE, VaultError::BelowMinimumShares);

        let now = Clock::get()?.unix_timestamp;
        let b = &mut ctx.accounts.basket;
        require!(!b.redeem_only, VaultError::BasketRedeemOnly);
        require!(now <= b.cap_expires_at, VaultError::SupplyCapExpired);
        require!(
            b.units_nonce == expected_units_nonce,
            VaultError::UnitsNonceMismatch
        );
        require!(
            max_amounts_in.len() == b.constituents.len(),
            VaultError::InvalidArgumentLength
        );

        accrue_streaming_fee(b, ctx.accounts.share_mint.supply, now)?;

        let effective_supply = ctx
            .accounts
            .share_mint
            .supply
            .checked_add(b.pending_fee_shares)
            .ok_or(VaultError::MathOverflow)?;
        let post_supply = effective_supply
            .checked_add(gross_shares)
            .ok_or(VaultError::MathOverflow)?;
        require!(post_supply <= b.supply_cap, VaultError::SupplyCapExceeded);

        let has_t22 = b.constituents.iter().any(|c| c.is_token_2022 && !c.written_off);
        if has_t22 {
            require_keys_eq!(
                ctx.accounts.token_2022_program.key(),
                token_2022::ID,
                VaultError::UnsupportedTokenProgram
            );
        }

        let expected_rem: usize = b
            .constituents
            .iter()
            .map(|c| if c.is_token_2022 { 3 } else { 2 })
            .sum();
        require!(
            ctx.remaining_accounts.len() == expected_rem,
            VaultError::AccountCountMismatch
        );

        let basket_key = b.key();
        let user_key = ctx.accounts.user.key();
        let k_scale = b.k_scale;

        let mut cursor = 0usize;
        for (i, c) in b.constituents.iter().enumerate() {
            let step = if c.is_token_2022 { 3 } else { 2 };
            if c.written_off {
                cursor += step;
                continue;
            }

            let user_ata = &ctx.remaining_accounts[cursor];
            let vault_ata = &ctx.remaining_accounts[cursor + 1];
            require_keys_eq!(vault_ata.key(), c.vault_ata, VaultError::AccountMismatch);

            let amount_in = compute_constituent_amount(gross_shares, c.base_units, k_scale, true)?;
            require!(amount_in <= max_amounts_in[i], VaultError::SlippageExceeded);

            if !c.is_token_2022 {
                verify_token_account(user_ata, &token::ID, &c.mint, &user_key)?;
                verify_token_account(vault_ata, &token::ID, &c.mint, &basket_key)?;
                if amount_in > 0 {
                    token::transfer(
                        CpiContext::new(
                            ctx.accounts.token_program.to_account_info(),
                            Transfer {
                                from: user_ata.clone(),
                                to: vault_ata.clone(),
                                authority: ctx.accounts.user.to_account_info(),
                            },
                        ),
                        amount_in,
                    )?;
                }
            } else {
                let mint_info = &ctx.remaining_accounts[cursor + 2];
                require_keys_eq!(mint_info.key(), c.mint, VaultError::AccountMismatch);
                verify_token_account(user_ata, &token_2022::ID, &c.mint, &user_key)?;
                verify_token_account(vault_ata, &token_2022::ID, &c.mint, &basket_key)?;
                if amount_in > 0 {
                    token_2022::transfer_checked(
                        CpiContext::new(
                            ctx.accounts.token_2022_program.to_account_info(),
                            TransferChecked2022 {
                                from: user_ata.clone(),
                                mint: mint_info.clone(),
                                to: vault_ata.clone(),
                                authority: ctx.accounts.user.to_account_info(),
                            },
                        ),
                        amount_in,
                        c.decimals,
                    )?;
                }
            }

            cursor += step;
        }

        let fee_shares = (((gross_shares as u128) * (b.mint_fee_bps as u128)) / BPS) as u64;
        let net_shares = gross_shares
            .checked_sub(fee_shares)
            .ok_or(VaultError::MathOverflow)?;
        b.pending_fee_shares = b
            .pending_fee_shares
            .checked_add(fee_shares)
            .ok_or(VaultError::MathOverflow)?;

        let id_bytes = b.basket_id.to_le_bytes();
        let bump = [b.bump];
        let creator_bytes = b.creator;
        let signer_seeds: &[&[u8]] = &[b"basket", creator_bytes.as_ref(), &id_bytes, &bump];

        token::mint_to(
            CpiContext::new_with_signer(
                ctx.accounts.token_program.to_account_info(),
                MintTo {
                    mint: ctx.accounts.share_mint.to_account_info(),
                    to: ctx.accounts.user_share_ata.to_account_info(),
                    authority: b.to_account_info(),
                },
                &[signer_seeds],
            ),
            net_shares,
        )?;

        Ok(())
    }

    /// Unconditional exit step 1: never checks mint_paused, redeem_only, or cap_expires_at.
    pub fn burn_for_claim(
        ctx: Context<BurnForClaim>,
        burn_shares: u64,
        claim_nonce: u64,
        expected_units_nonce: u64,
        min_amounts_out: Vec<u64>,
    ) -> Result<()> {
        require!(burn_shares >= SHARE_SCALE, VaultError::BelowMinimumShares);

        let now = Clock::get()?.unix_timestamp;
        let b = &mut ctx.accounts.basket;
        require!(
            b.units_nonce == expected_units_nonce,
            VaultError::UnitsNonceMismatch
        );
        require!(
            min_amounts_out.len() == b.constituents.len(),
            VaultError::InvalidArgumentLength
        );

        accrue_streaming_fee(b, ctx.accounts.share_mint.supply, now)?;

        token::burn(
            CpiContext::new(
                ctx.accounts.token_program.to_account_info(),
                Burn {
                    mint: ctx.accounts.share_mint.to_account_info(),
                    from: ctx.accounts.redeemer_share_ata.to_account_info(),
                    authority: ctx.accounts.redeemer.to_account_info(),
                },
            ),
            burn_shares,
        )?;

        let fee_shares = (((burn_shares as u128) * (b.redeem_fee_bps as u128)) / BPS) as u64;
        let net_shares = burn_shares
            .checked_sub(fee_shares)
            .ok_or(VaultError::MathOverflow)?;
        b.pending_fee_shares = b
            .pending_fee_shares
            .checked_add(fee_shares)
            .ok_or(VaultError::MathOverflow)?;

        let mut owed = Vec::with_capacity(b.constituents.len());
        let mut bitmap: u32 = 0;

        for (i, c) in b.constituents.iter().enumerate() {
            let amt = if c.written_off {
                0
            } else {
                compute_constituent_amount(net_shares, c.base_units, b.k_scale, false)?
            };
            require!(amt >= min_amounts_out[i], VaultError::SlippageExceeded);
            if amt == 0 {
                bitmap |= 1u32 << i;
            }
            owed.push(amt);
        }

        let cl = &mut ctx.accounts.claim;
        cl.basket = b.key();
        cl.redeemer = ctx.accounts.redeemer.key();
        cl.claim_nonce = claim_nonce;
        cl.bump = ctx.bumps.claim;
        cl.claimed_bitmap = bitmap;
        cl.owed_amounts = owed;

        Ok(())
    }

    /// Unconditional exit step 2: claims any subset of constituent slices independently.
    /// Anyone may crank payouts directly to the redeemer's verified token accounts.
    pub fn claim_constituents<'info>(
        ctx: Context<'_, '_, '_, 'info, ClaimConstituents<'info>>,
        indices: Vec<u8>,
    ) -> Result<()> {
        require!(!indices.is_empty(), VaultError::EmptyClaimBatch);

        let b = &ctx.accounts.basket;
        let cl = &mut ctx.accounts.claim;
        let n = b.constituents.len();
        require!(cl.owed_amounts.len() == n, VaultError::AccountMismatch);

        let expected_rem: usize = indices
            .iter()
            .map(|&idx| {
                b.constituents
                    .get(idx as usize)
                    .map(|c| if c.is_token_2022 { 3 } else { 2 })
                    .unwrap_or(0)
            })
            .sum();
        require!(
            ctx.remaining_accounts.len() == expected_rem,
            VaultError::AccountCountMismatch
        );

        let any_t22 = indices.iter().any(|&idx| {
            b.constituents
                .get(idx as usize)
                .map(|c| c.is_token_2022)
                .unwrap_or(false)
        });
        if any_t22 {
            require_keys_eq!(
                ctx.accounts.token_2022_program.key(),
                token_2022::ID,
                VaultError::UnsupportedTokenProgram
            );
        }

        let basket_key = b.key();
        let redeemer_key = cl.redeemer;
        let id_bytes = b.basket_id.to_le_bytes();
        let bump = [b.bump];
        let creator_bytes = b.creator;
        let signer_seeds: &[&[u8]] = &[b"basket", creator_bytes.as_ref(), &id_bytes, &bump];

        let mut cursor = 0usize;
        for &raw_idx in indices.iter() {
            let idx = raw_idx as usize;
            require!(idx < n, VaultError::InvalidConstituentIndex);
            let mask = 1u32 << idx;
            require!(
                (cl.claimed_bitmap & mask) == 0,
                VaultError::ConstituentAlreadyClaimed
            );

            let c = &b.constituents[idx];
            let step = if c.is_token_2022 { 3 } else { 2 };
            let vault_ata = &ctx.remaining_accounts[cursor];
            let redeemer_ata = &ctx.remaining_accounts[cursor + 1];
            require_keys_eq!(vault_ata.key(), c.vault_ata, VaultError::AccountMismatch);

            let owed = cl.owed_amounts[idx];
            if !c.is_token_2022 {
                verify_token_account(vault_ata, &token::ID, &c.mint, &basket_key)?;
                verify_token_account(redeemer_ata, &token::ID, &c.mint, &redeemer_key)?;
                if owed > 0 {
                    token::transfer(
                        CpiContext::new_with_signer(
                            ctx.accounts.token_program.to_account_info(),
                            Transfer {
                                from: vault_ata.clone(),
                                to: redeemer_ata.clone(),
                                authority: b.to_account_info(),
                            },
                            &[signer_seeds],
                        ),
                        owed,
                    )?;
                }
            } else {
                let mint_info = &ctx.remaining_accounts[cursor + 2];
                require_keys_eq!(mint_info.key(), c.mint, VaultError::AccountMismatch);
                verify_token_account(vault_ata, &token_2022::ID, &c.mint, &basket_key)?;
                verify_token_account(redeemer_ata, &token_2022::ID, &c.mint, &redeemer_key)?;
                if owed > 0 {
                    token_2022::transfer_checked(
                        CpiContext::new_with_signer(
                            ctx.accounts.token_2022_program.to_account_info(),
                            TransferChecked2022 {
                                from: vault_ata.clone(),
                                mint: mint_info.clone(),
                                to: redeemer_ata.clone(),
                                authority: b.to_account_info(),
                            },
                            &[signer_seeds],
                        ),
                        owed,
                        c.decimals,
                    )?;
                }
            }

            cl.claimed_bitmap |= mask;
            cursor += step;
        }

        let full_mask = if n == 32 { u32::MAX } else { (1u32 << n) - 1 };
        if cl.claimed_bitmap == full_mask {
            ctx.accounts
                .claim
                .close(ctx.accounts.redeemer.to_account_info())?;
        }

        Ok(())
    }

    /// Mints accrued fee shares: 100% protocol treasury on Flagship, 60/40 creator/protocol on CreatorStatic.
    pub fn distribute_fees(ctx: Context<DistributeFees>) -> Result<()> {
        let cfg = &ctx.accounts.config;
        let now = Clock::get()?.unix_timestamp;
        let b = &mut ctx.accounts.basket;
        accrue_streaming_fee(b, ctx.accounts.share_mint.supply, now)?;

        let pending = b.pending_fee_shares;
        if pending == 0 {
            return Ok(());
        }
        b.pending_fee_shares = 0;

        let (creator_shares, treasury_shares) = if b.tier == TIER_CREATOR_STATIC {
            let c_part = (((pending as u128) * (cfg.creator_fee_share_bps as u128)) / BPS) as u64;
            (c_part, pending - c_part)
        } else {
            (0u64, pending)
        };

        let id_bytes = b.basket_id.to_le_bytes();
        let bump = [b.bump];
        let creator_bytes = b.creator;
        let signer_seeds: &[&[u8]] = &[b"basket", creator_bytes.as_ref(), &id_bytes, &bump];

        if creator_shares > 0 {
            token::mint_to(
                CpiContext::new_with_signer(
                    ctx.accounts.token_program.to_account_info(),
                    MintTo {
                        mint: ctx.accounts.share_mint.to_account_info(),
                        to: ctx.accounts.creator_share_ata.to_account_info(),
                        authority: b.to_account_info(),
                    },
                    &[signer_seeds],
                ),
                creator_shares,
            )?;
        }

        if treasury_shares > 0 {
            token::mint_to(
                CpiContext::new_with_signer(
                    ctx.accounts.token_program.to_account_info(),
                    MintTo {
                        mint: ctx.accounts.share_mint.to_account_info(),
                        to: ctx.accounts.treasury_share_ata.to_account_info(),
                        authority: b.to_account_info(),
                    },
                    &[signer_seeds],
                ),
                treasury_shares,
            )?;
        }

        Ok(())
    }

    pub fn open_zap_order(
        ctx: Context<OpenZapOrder>,
        order_id: u64,
        lamports_in: u64,
        start_shares_out: u64,
        min_shares_out: u64,
        duration_seconds: i64,
        host_fee_bps: u16,
    ) -> Result<()> {
        let cfg = &ctx.accounts.config;
        let b = &ctx.accounts.basket;
        let now = Clock::get()?.unix_timestamp;

        require!(!cfg.mint_paused, VaultError::MintPaused);
        require!(!b.redeem_only, VaultError::BasketRedeemOnly);
        require!(now <= b.cap_expires_at, VaultError::SupplyCapExpired);
        require!(lamports_in > 0, VaultError::InvalidZapAmount);
        require!(
            min_shares_out > 0 && start_shares_out >= min_shares_out,
            VaultError::InvalidZapQuote
        );
        require!(
            (10..=3_600).contains(&duration_seconds),
            VaultError::InvalidZapDuration
        );
        require!(
            host_fee_bps <= cfg.max_zap_host_fee_bps,
            VaultError::FeeOutOfBounds
        );

        let expires_at = now
            .checked_add(duration_seconds)
            .ok_or(VaultError::MathOverflow)?;

        system_program::transfer(
            CpiContext::new(
                ctx.accounts.system_program.to_account_info(),
                SystemTransfer {
                    from: ctx.accounts.buyer.to_account_info(),
                    to: ctx.accounts.zap_order.to_account_info(),
                },
            ),
            lamports_in,
        )?;

        let z = &mut ctx.accounts.zap_order;
        z.buyer = ctx.accounts.buyer.key();
        z.basket = b.key();
        z.host_fee_recipient = ctx.accounts.host_fee_recipient.key();
        z.order_id = order_id;
        z.host_fee_bps = host_fee_bps;
        z.bump = ctx.bumps.zap_order;
        z.lamports_escrowed = lamports_in;
        z.start_shares_out = start_shares_out;
        z.min_shares_out = min_shares_out;
        z.opened_at = now;
        z.expires_at = expires_at;

        Ok(())
    }

    pub fn fill_zap_order(ctx: Context<FillZapOrder>, shares_to_deliver: u64) -> Result<()> {
        let cfg = &ctx.accounts.config;
        let b = &ctx.accounts.basket;
        let z = &ctx.accounts.zap_order;
        let now = Clock::get()?.unix_timestamp;

        require!(!cfg.mint_paused, VaultError::MintPaused);
        require!(!b.redeem_only, VaultError::BasketRedeemOnly);
        require!(now <= z.expires_at, VaultError::ZapExpired);

        let required = compute_required_zap_shares(
            z.start_shares_out,
            z.min_shares_out,
            z.opened_at,
            z.expires_at,
            now,
        );
        require!(shares_to_deliver >= required, VaultError::ZapInsufficientShares);

        token::transfer(
            CpiContext::new(
                ctx.accounts.token_program.to_account_info(),
                Transfer {
                    from: ctx.accounts.filler_share_ata.to_account_info(),
                    to: ctx.accounts.buyer_share_ata.to_account_info(),
                    authority: ctx.accounts.filler.to_account_info(),
                },
            ),
            shares_to_deliver,
        )?;

        let escrow = z.lamports_escrowed;
        let proto_fee = (((escrow as u128) * (cfg.zap_protocol_fee_bps as u128)) / BPS) as u64;
        let host_fee = (((escrow as u128) * (z.host_fee_bps as u128)) / BPS) as u64;
        let filler_proceeds = escrow
            .checked_sub(proto_fee)
            .and_then(|v| v.checked_sub(host_fee))
            .ok_or(VaultError::MathOverflow)?;

        let zap_info = ctx.accounts.zap_order.to_account_info();
        transfer_lamports_from_pda(&zap_info, &ctx.accounts.treasury.to_account_info(), proto_fee)?;
        transfer_lamports_from_pda(
            &zap_info,
            &ctx.accounts.host_fee_recipient.to_account_info(),
            host_fee,
        )?;
        transfer_lamports_from_pda(
            &zap_info,
            &ctx.accounts.filler.to_account_info(),
            filler_proceeds,
        )?;
        // Remaining rent-exempt lamports on `zap_order` are refunded to `buyer` via `close = buyer`.
        Ok(())
    }

    pub fn withdraw_expired_zap(ctx: Context<WithdrawExpiredZap>) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        require!(now > ctx.accounts.zap_order.expires_at, VaultError::ZapNotExpired);
        // `close = buyer` returns 100% of escrowed lamports + rent directly to `buyer`.
        Ok(())
    }

    pub fn propose_rebalance(
        ctx: Context<ProposeRebalance>,
        proposal_nonce: u64,
        proposed_units: Vec<u64>,
        delay_seconds: i64,
    ) -> Result<()> {
        let cfg = &ctx.accounts.config;
        let caller = ctx.accounts.proposer.key();
        require!(
            caller == cfg.risk_keeper || caller == cfg.admin,
            VaultError::Unauthorized
        );

        let b = &ctx.accounts.basket;
        require!(b.tier == TIER_FLAGSHIP, VaultError::StaticBasketImmutable);
        require!(
            delay_seconds >= MIN_REBALANCE_DELAY_SECS,
            VaultError::TimelockTooShort
        );
        require!(
            proposed_units.len() == b.constituents.len(),
            VaultError::InvalidArgumentLength
        );

        // Enforce capped per-constituent step change (<= 50% move per timelocked proposal).
        for (i, &target) in proposed_units.iter().enumerate() {
            let c = &b.constituents[i];
            if c.written_off {
                require!(target == 0, VaultError::InvalidRebalanceTarget);
                continue;
            }
            let min_allowed = c.base_units / 2;
            let max_allowed = c
                .base_units
                .checked_add(c.base_units / 2)
                .ok_or(VaultError::MathOverflow)?;
            require!(
                target >= min_allowed && target <= max_allowed && target > 0,
                VaultError::RebalanceStepTooLarge
            );
        }

        let now = Clock::get()?.unix_timestamp;
        let p = &mut ctx.accounts.proposal;
        p.basket = b.key();
        p.proposer = caller;
        p.proposal_nonce = proposal_nonce;
        p.bump = ctx.bumps.proposal;
        p.vetoed = false;
        p.proposed_at = now;
        p.executable_after = now
            .checked_add(delay_seconds)
            .ok_or(VaultError::MathOverflow)?;
        p.proposed_units = proposed_units;

        Ok(())
    }

    pub fn veto_rebalance(ctx: Context<VetoRebalance>) -> Result<()> {
        let cfg = &ctx.accounts.config;
        let caller = ctx.accounts.guardian.key();
        require!(
            caller == cfg.guardian || caller == cfg.admin,
            VaultError::Unauthorized
        );
        let p = &mut ctx.accounts.proposal;
        require!(!p.vetoed, VaultError::ProposalAlreadyVetoed);
        p.vetoed = true;
        Ok(())
    }

    /// Executes an unvetoed Flagship rebalance proposal after the >=24h timelock while
    /// settling exact physical token deltas so active shares AND open RedemptionClaims stay 100% backed.
    pub fn execute_rebalance<'info>(
        ctx: Context<'_, '_, '_, 'info, ExecuteRebalance<'info>>,
    ) -> Result<()> {
        let cfg = &ctx.accounts.config;
        let caller = ctx.accounts.executor.key();
        require!(
            caller == cfg.risk_keeper || caller == cfg.admin,
            VaultError::Unauthorized
        );
        require!(!cfg.mint_paused, VaultError::MintPaused);

        let p = &ctx.accounts.proposal;
        require!(!p.vetoed, VaultError::ProposalAlreadyVetoed);

        let now = Clock::get()?.unix_timestamp;
        require!(now >= p.executable_after, VaultError::TimelockNotElapsed);

        let b = &mut ctx.accounts.basket;
        require!(b.tier == TIER_FLAGSHIP, VaultError::StaticBasketImmutable);
        require!(
            p.proposed_units.len() == b.constituents.len(),
            VaultError::InvalidArgumentLength
        );

        accrue_streaming_fee(b, ctx.accounts.share_mint.supply, now)?;
        let s_eff = ctx
            .accounts
            .share_mint
            .supply
            .checked_add(b.pending_fee_shares)
            .ok_or(VaultError::MathOverflow)?;

        let has_t22 = b
            .constituents
            .iter()
            .any(|c| c.is_token_2022 && !c.written_off);
        if has_t22 {
            require_keys_eq!(
                ctx.accounts.token_2022_program.key(),
                token_2022::ID,
                VaultError::UnsupportedTokenProgram
            );
        }

        let expected_rem: usize = b
            .constituents
            .iter()
            .map(|c| if c.is_token_2022 { 3 } else { 2 })
            .sum();
        require!(
            ctx.remaining_accounts.len() == expected_rem,
            VaultError::AccountCountMismatch
        );

        let basket_key = b.key();
        let id_bytes = b.basket_id.to_le_bytes();
        let bump = [b.bump];
        let creator_bytes = b.creator;
        let signer_seeds: &[&[u8]] = &[b"basket", creator_bytes.as_ref(), &id_bytes, &bump];
        let k_scale = b.k_scale;

        let mut cursor = 0usize;
        for (i, c) in b.constituents.iter().enumerate() {
            let step = if c.is_token_2022 { 3 } else { 2 };
            let target_units = p.proposed_units[i];
            if c.written_off {
                require!(target_units == 0, VaultError::InvalidRebalanceTarget);
                cursor += step;
                continue;
            }

            let executor_ata = &ctx.remaining_accounts[cursor];
            let vault_ata = &ctx.remaining_accounts[cursor + 1];
            require_keys_eq!(vault_ata.key(), c.vault_ata, VaultError::AccountMismatch);

            let (delta_in, delta_out) =
                compute_rebalance_collateral_delta(s_eff, c.base_units, target_units, k_scale)?;

            if !c.is_token_2022 {
                verify_token_account(executor_ata, &token::ID, &c.mint, &caller)?;
                verify_token_account(vault_ata, &token::ID, &c.mint, &basket_key)?;
                if delta_in > 0 {
                    token::transfer(
                        CpiContext::new(
                            ctx.accounts.token_program.to_account_info(),
                            Transfer {
                                from: executor_ata.clone(),
                                to: vault_ata.clone(),
                                authority: ctx.accounts.executor.to_account_info(),
                            },
                        ),
                        delta_in,
                    )?;
                } else if delta_out > 0 {
                    token::transfer(
                        CpiContext::new_with_signer(
                            ctx.accounts.token_program.to_account_info(),
                            Transfer {
                                from: vault_ata.clone(),
                                to: executor_ata.clone(),
                                authority: b.to_account_info(),
                            },
                            &[signer_seeds],
                        ),
                        delta_out,
                    )?;
                }
            } else {
                let mint_info = &ctx.remaining_accounts[cursor + 2];
                require_keys_eq!(mint_info.key(), c.mint, VaultError::AccountMismatch);
                verify_token_account(executor_ata, &token_2022::ID, &c.mint, &caller)?;
                verify_token_account(vault_ata, &token_2022::ID, &c.mint, &basket_key)?;
                if delta_in > 0 {
                    token_2022::transfer_checked(
                        CpiContext::new(
                            ctx.accounts.token_2022_program.to_account_info(),
                            TransferChecked2022 {
                                from: executor_ata.clone(),
                                mint: mint_info.clone(),
                                to: vault_ata.clone(),
                                authority: ctx.accounts.executor.to_account_info(),
                            },
                        ),
                        delta_in,
                        c.decimals,
                    )?;
                } else if delta_out > 0 {
                    token_2022::transfer_checked(
                        CpiContext::new_with_signer(
                            ctx.accounts.token_2022_program.to_account_info(),
                            TransferChecked2022 {
                                from: vault_ata.clone(),
                                mint: mint_info.clone(),
                                to: executor_ata.clone(),
                                authority: b.to_account_info(),
                            },
                            &[signer_seeds],
                        ),
                        delta_out,
                        c.decimals,
                    )?;
                }
            }

            cursor += step;
        }

        for (i, &target_units) in p.proposed_units.iter().enumerate() {
            if !b.constituents[i].written_off {
                b.constituents[i].base_units = target_units;
            }
        }
        b.units_nonce = b
            .units_nonce
            .checked_add(1)
            .ok_or(VaultError::MathOverflow)?;

        Ok(())
    }
}

// ---------------------------------------------------------------------------
// Pure Fixed-Point, Accrual & Account Inspection Helpers
// ---------------------------------------------------------------------------

pub fn validate_role_separation(
    admin: Pubkey,
    guardian: Pubkey,
    risk_keeper: Pubkey,
    treasury: Pubkey,
    host_fee_recipient: Pubkey,
) -> Result<()> {
    require!(
        admin != Pubkey::default()
            && guardian != Pubkey::default()
            && risk_keeper != Pubkey::default()
            && treasury != Pubkey::default()
            && host_fee_recipient != Pubkey::default(),
        VaultError::InvalidRoleKey
    );
    require!(
        admin != guardian
            && admin != risk_keeper
            && admin != treasury
            && admin != host_fee_recipient
            && guardian != risk_keeper
            && guardian != treasury
            && guardian != host_fee_recipient
            && risk_keeper != treasury
            && risk_keeper != host_fee_recipient
            && treasury != host_fee_recipient,
        VaultError::RoleSeparationViolation
    );
    Ok(())
}

/// Computes exact `(delta_in, delta_out)` physical collateral adjustment for `s_eff` active shares
/// without ever dipping into unclaimed `RedemptionClaim` reserves sitting inside `vault_ata`.
pub fn compute_rebalance_collateral_delta(
    s_eff: u64,
    old_base_units: u64,
    new_base_units: u64,
    k_scale: u128,
) -> Result<(u64, u64)> {
    if s_eff == 0 || old_base_units == new_base_units {
        return Ok((0, 0));
    }
    let old_floor = compute_constituent_amount(s_eff, old_base_units, k_scale, false)?;
    let new_ceil = compute_constituent_amount(s_eff, new_base_units, k_scale, true)?;
    if new_ceil >= old_floor {
        Ok((new_ceil - old_floor, 0))
    } else {
        Ok((0, old_floor - new_ceil))
    }
}

pub fn mul_1e18(a: u128, b: u128) -> Result<u128> {
    // Valid for 0 <= a, b <= 2 * 1e18 (product <= 4e36 < u128::MAX = 3.40e38).
    a.checked_mul(b)
        .map(|p| p / K_ONE)
        .ok_or_else(|| error!(VaultError::MathOverflow))
}

pub fn pow_1e18(mut base: u128, mut exp: u64) -> Result<u128> {
    let mut acc = K_ONE;
    while exp > 0 {
        if (exp & 1) == 1 {
            acc = mul_1e18(acc, base)?;
        }
        exp >>= 1;
        if exp > 0 {
            base = mul_1e18(base, base)?;
        }
    }
    Ok(acc)
}

pub fn validate_daily_decay(streaming_fee_bps: u16, daily_decay_1e18: u128) -> Result<()> {
    if streaming_fee_bps == 0 {
        require!(daily_decay_1e18 == K_ONE, VaultError::InvalidDailyDecay);
        return Ok(());
    }
    require!(
        daily_decay_1e18 > 0 && daily_decay_1e18 < K_ONE,
        VaultError::InvalidDailyDecay
    );
    let annual = pow_1e18(daily_decay_1e18, 365)?;
    let expected = (K_ONE * (BPS - streaming_fee_bps as u128)) / BPS;
    let diff = annual.abs_diff(expected);
    require!(
        diff <= DECAY_ANNUAL_TOLERANCE_1E18,
        VaultError::InvalidDailyDecay
    );
    Ok(())
}

/// Exact overflow-free `(shares * base_units * k_scale) / (SHARE_SCALE * K_ONE)`
/// for all `u64` `shares` and `base_units` and `k_scale <= K_ONE`.
pub fn compute_constituent_amount(
    shares: u64,
    base_units: u64,
    k_scale: u128,
    round_up: bool,
) -> Result<u64> {
    let p: u128 = (shares as u128) * (base_units as u128);
    let q_p = p / FULL_SHARE_K_DENOM;
    let r_p = p % FULL_SHARE_K_DENOM;

    let r_hi = r_p / HALF_DENOM_SPLIT;
    let r_lo = r_p % HALF_DENOM_SPLIT;

    let m_hi = r_hi
        .checked_mul(k_scale)
        .ok_or(VaultError::MathOverflow)?;
    let low_sum = (m_hi % HALF_DENOM_SPLIT)
        .checked_mul(HALF_DENOM_SPLIT)
        .and_then(|v| v.checked_add(r_lo.checked_mul(k_scale)?))
        .ok_or(VaultError::MathOverflow)?;

    let mut quotient = q_p
        .checked_mul(k_scale)
        .and_then(|v| v.checked_add(m_hi / HALF_DENOM_SPLIT))
        .and_then(|v| v.checked_add(low_sum / FULL_SHARE_K_DENOM))
        .ok_or(VaultError::MathOverflow)?;
    let remainder = low_sum % FULL_SHARE_K_DENOM;

    if round_up && remainder > 0 {
        quotient = quotient.checked_add(1).ok_or(VaultError::MathOverflow)?;
    }

    u64::try_from(quotient).map_err(|_| error!(VaultError::MathOverflow))
}

pub fn accrue_streaming_fee(
    basket: &mut Basket,
    minted_supply: u64,
    now_ts: i64,
) -> Result<()> {
    if now_ts < 0 {
        return Ok(());
    }
    let now_day = (now_ts / SECONDS_PER_DAY) as u64;
    if now_day <= basket.last_fee_day {
        return Ok(());
    }
    let elapsed_days = now_day - basket.last_fee_day;
    let s_old = minted_supply
        .checked_add(basket.pending_fee_shares)
        .ok_or(VaultError::MathOverflow)?;

    // Clock rule 2: advance last_fee_day at zero supply without changing k_scale.
    if s_old == 0 || basket.streaming_fee_bps == 0 {
        basket.last_fee_day = now_day;
        return Ok(());
    }

    let decay = pow_1e18(basket.daily_decay_1e18, elapsed_days)?;
    let k_old = basket.k_scale;
    let k_new = mul_1e18(k_old, decay)?;
    require!(k_new > 0, VaultError::MathOverflow);

    // S_new = floor((S_old * k_old) / k_new) guarantees S_new * k_new <= S_old * k_old (Invariant 1).
    let s_new_u128 = ((s_old as u128)
        .checked_mul(k_old)
        .ok_or(VaultError::MathOverflow)?)
        / k_new;
    let s_new = u64::try_from(s_new_u128).map_err(|_| error!(VaultError::MathOverflow))?;
    if s_new > s_old {
        let minted_fee = s_new - s_old;
        basket.pending_fee_shares = basket
            .pending_fee_shares
            .checked_add(minted_fee)
            .ok_or(VaultError::MathOverflow)?;
    }

    basket.k_scale = k_new;
    basket.last_fee_day = now_day;
    Ok(())
}

pub fn compute_required_zap_shares(
    start_shares: u64,
    min_shares: u64,
    opened_at: i64,
    expires_at: i64,
    now: i64,
) -> u64 {
    if now <= opened_at || expires_at <= opened_at || start_shares <= min_shares {
        return start_shares;
    }
    if now >= expires_at {
        return min_shares;
    }
    let elapsed = (now - opened_at) as u128;
    let duration = (expires_at - opened_at) as u128;
    let span = (start_shares - min_shares) as u128;
    let drop = (span * elapsed) / duration; // floor drop => rounds required shares UP in buyer's favor
    start_shares - (drop as u64)
}

fn transfer_lamports_from_pda(from_pda: &AccountInfo, to: &AccountInfo, amount: u64) -> Result<()> {
    if amount == 0 {
        return Ok(());
    }
    let from_bal = from_pda.lamports();
    let to_bal = to.lamports();
    **from_pda.try_borrow_mut_lamports()? = from_bal
        .checked_sub(amount)
        .ok_or(VaultError::MathOverflow)?;
    **to.try_borrow_mut_lamports()? = to_bal
        .checked_add(amount)
        .ok_or(VaultError::MathOverflow)?;
    Ok(())
}

pub fn validate_token_2022_extensions(data: &[u8]) -> Result<()> {
    if data.len() == 82 {
        return Ok(());
    }
    require!(data.len() > 165, VaultError::InvalidMintAccount);
    // Byte 165 is AccountType::Mint (1) in SPL Token-2022.
    require!(data[165] == 1, VaultError::InvalidMintAccount);

    let mut offset = 166usize;
    while offset < data.len() {
        if offset + 4 > data.len() {
            require!(data[offset..].iter().all(|&b| b == 0), VaultError::InvalidMintAccount);
            break;
        }
        let ext_type = u16::from_le_bytes([data[offset], data[offset + 1]]);
        let ext_len = u16::from_le_bytes([data[offset + 2], data[offset + 3]]) as usize;
        if ext_type == 0 && ext_len == 0 {
            offset += 4;
            continue;
        }
        require!(
            offset + 4 + ext_len <= data.len(),
            VaultError::InvalidMintAccount
        );
        // Allow ONLY harmless metadata / group extensions (18..=23):
        // 18 = MetadataPointer, 19 = TokenMetadata, 20 = GroupPointer,
        // 21 = TokenGroup, 22 = GroupMemberPointer, 23 = TokenGroupMember.
        require!(
            (18..=23).contains(&ext_type),
            VaultError::UnsafeToken2022Extension
        );
        offset += 4 + ext_len;
    }
    Ok(())
}

fn inspect_and_validate_mint(
    mint_info: &AccountInfo,
    is_t22: bool,
    require_revoked_mint_authority: bool,
    allowed_devnet_keeper: Pubkey,
) -> Result<u8> {
    let data = mint_info.try_borrow_data()?;
    require!(data.len() >= 82, VaultError::InvalidMintAccount);

    let base = anchor_spl::token::spl_token::state::Mint::unpack(&data[..82])
        .map_err(|_| error!(VaultError::InvalidMintAccount))?;
    require!(base.is_initialized, VaultError::InvalidMintAccount);
    require!(
        base.freeze_authority.is_none(),
        VaultError::FreezeAuthorityPresent
    );

    if let Some(mint_auth) = Option::<Pubkey>::from(base.mint_authority) {
        if require_revoked_mint_authority || mint_auth != allowed_devnet_keeper {
            return err!(VaultError::MintAuthorityPresent);
        }
    }

    if is_t22 {
        validate_token_2022_extensions(&data)?;
    }

    Ok(base.decimals)
}

fn verify_token_account(
    info: &AccountInfo,
    expected_program: &Pubkey,
    expected_mint: &Pubkey,
    expected_owner: &Pubkey,
) -> Result<()> {
    require_keys_eq!(*info.owner, *expected_program, VaultError::AccountMismatch);
    let data = info.try_borrow_data()?;
    require!(data.len() >= 165, VaultError::AccountMismatch);
    let mint = Pubkey::new_from_array(data[0..32].try_into().unwrap());
    let owner = Pubkey::new_from_array(data[32..64].try_into().unwrap());
    let state = data[108]; // 1 = Initialized
    require_keys_eq!(mint, *expected_mint, VaultError::AccountMismatch);
    require_keys_eq!(owner, *expected_owner, VaultError::AccountMismatch);
    require!(state == 1, VaultError::InvalidTokenAccountState);
    Ok(())
}

fn is_token_account_frozen(info: &AccountInfo) -> Result<bool> {
    let data = info.try_borrow_data()?;
    require!(data.len() >= 165, VaultError::AccountMismatch);
    Ok(data[108] == 2) // SPL AccountState::Frozen == 2
}

// ---------------------------------------------------------------------------
// State Structs & Arguments
// ---------------------------------------------------------------------------

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Debug)]
pub struct InitConfigArgs {
    pub guardian: Pubkey,
    pub risk_keeper: Pubkey,
    pub treasury: Pubkey,
    pub zap_protocol_fee_bps: u16,
    pub max_zap_host_fee_bps: u16,
    pub max_basket_fee_bps: u16,
    pub max_streaming_fee_bps: u16,
    pub creator_fee_share_bps: u16,
    pub require_revoked_mint_authority: bool,
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Debug)]
pub struct CreateBasketArgs {
    pub basket_id: u64,
    pub tier: u8,
    pub name: [u8; 32],
    pub symbol: [u8; 10],
    pub meta_tag: [u8; 24],
    pub mint_fee_bps: u16,
    pub redeem_fee_bps: u16,
    pub streaming_fee_bps: u16,
    pub daily_decay_1e18: u128,
    pub initial_supply_cap: u64,
    pub base_units: Vec<u64>,
}

#[account]
pub struct ProtocolConfig {
    pub admin: Pubkey,
    pub guardian: Pubkey,
    pub risk_keeper: Pubkey,
    pub treasury: Pubkey,
    pub zap_protocol_fee_bps: u16,
    pub max_zap_host_fee_bps: u16,
    pub max_basket_fee_bps: u16,
    pub max_streaming_fee_bps: u16,
    pub creator_fee_share_bps: u16,
    pub mint_paused: bool,
    pub require_revoked_mint_authority: bool,
    pub bump: u8,
}

impl ProtocolConfig {
    pub const SPACE: usize = 8 + 32 * 4 + 2 * 5 + 1 + 1 + 1;
}

#[account]
pub struct GovernanceConfig {
    pub pending_admin: Pubkey,
    pub host_fee_recipient: Pubkey,
    pub admin_transfer_proposed_at: i64,
    pub role_rotations_count: u64,
    pub last_rotation_at: i64,
    pub bump: u8,
}

impl GovernanceConfig {
    pub const SPACE: usize = 8 + 32 + 32 + 8 + 8 + 8 + 1;
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, Debug, PartialEq, Eq)]
pub struct ConstituentSpec {
    pub mint: Pubkey,
    pub vault_ata: Pubkey,
    pub base_units: u64,
    pub decimals: u8,
    pub is_token_2022: bool,
    pub written_off: bool,
}

impl ConstituentSpec {
    pub const SIZE: usize = 32 + 32 + 8 + 1 + 1 + 1;
}

#[account]
pub struct Basket {
    pub creator: Pubkey,
    pub basket_id: u64,
    pub tier: u8,
    pub bump: u8,
    pub share_bump: u8,
    pub redeem_only: bool,
    pub mint_fee_bps: u16,
    pub redeem_fee_bps: u16,
    pub streaming_fee_bps: u16,
    pub name: [u8; 32],
    pub symbol: [u8; 10],
    pub meta_tag: [u8; 24],
    pub share_mint: Pubkey,
    pub k_scale: u128,
    pub daily_decay_1e18: u128,
    pub last_fee_day: u64,
    pub pending_fee_shares: u64,
    pub units_nonce: u64,
    pub supply_cap: u64,
    pub cap_expires_at: i64,
    pub constituents: Vec<ConstituentSpec>,
}

impl Basket {
    pub fn space(n: usize) -> usize {
        8 + 32
            + 8
            + 1 * 4
            + 2 * 3
            + 32
            + 10
            + 24
            + 32
            + 16 * 2
            + 8 * 5
            + 4
            + n * ConstituentSpec::SIZE
    }
}

#[account]
pub struct RedemptionClaim {
    pub basket: Pubkey,
    pub redeemer: Pubkey,
    pub claim_nonce: u64,
    pub bump: u8,
    pub claimed_bitmap: u32,
    pub owed_amounts: Vec<u64>,
}

impl RedemptionClaim {
    pub fn space(n: usize) -> usize {
        8 + 32 + 32 + 8 + 1 + 4 + 4 + n * 8
    }
}

#[account]
pub struct ZapOrder {
    pub buyer: Pubkey,
    pub basket: Pubkey,
    pub host_fee_recipient: Pubkey,
    pub order_id: u64,
    pub host_fee_bps: u16,
    pub bump: u8,
    pub lamports_escrowed: u64,
    pub start_shares_out: u64,
    pub min_shares_out: u64,
    pub opened_at: i64,
    pub expires_at: i64,
}

impl ZapOrder {
    pub const SPACE: usize = 8 + 32 * 3 + 8 + 2 + 1 + 8 * 5;
}

#[account]
pub struct RebalanceProposal {
    pub basket: Pubkey,
    pub proposer: Pubkey,
    pub proposal_nonce: u64,
    pub bump: u8,
    pub vetoed: bool,
    pub proposed_at: i64,
    pub executable_after: i64,
    pub proposed_units: Vec<u64>,
}

impl RebalanceProposal {
    pub fn space(n: usize) -> usize {
        8 + 32 + 32 + 8 + 1 + 1 + 8 + 8 + 4 + n * 8
    }
}

// ---------------------------------------------------------------------------
// Instruction Accounts Contexts
// ---------------------------------------------------------------------------

#[derive(Accounts)]
pub struct InitializeConfig<'info> {
    #[account(mut)]
    pub admin: Signer<'info>,
    #[account(
        init,
        payer = admin,
        space = ProtocolConfig::SPACE,
        seeds = [b"config"],
        bump
    )]
    pub config: Account<'info, ProtocolConfig>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct InitializeGovernance<'info> {
    #[account(mut)]
    pub admin: Signer<'info>,
    #[account(mut, seeds = [b"config"], bump = config.bump)]
    pub config: Account<'info, ProtocolConfig>,
    #[account(
        init,
        payer = admin,
        space = GovernanceConfig::SPACE,
        seeds = [b"governance"],
        bump
    )]
    pub governance: Account<'info, GovernanceConfig>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct RotateRoles<'info> {
    pub admin: Signer<'info>,
    #[account(mut, seeds = [b"config"], bump = config.bump)]
    pub config: Account<'info, ProtocolConfig>,
    #[account(mut, seeds = [b"governance"], bump = governance.bump)]
    pub governance: Account<'info, GovernanceConfig>,
}

#[derive(Accounts)]
pub struct ProposeAdminTransfer<'info> {
    pub admin: Signer<'info>,
    #[account(seeds = [b"config"], bump = config.bump)]
    pub config: Account<'info, ProtocolConfig>,
    #[account(mut, seeds = [b"governance"], bump = governance.bump)]
    pub governance: Account<'info, GovernanceConfig>,
}

#[derive(Accounts)]
pub struct AcceptAdminTransfer<'info> {
    pub new_admin: Signer<'info>,
    #[account(mut, seeds = [b"config"], bump = config.bump)]
    pub config: Account<'info, ProtocolConfig>,
    #[account(mut, seeds = [b"governance"], bump = governance.bump)]
    pub governance: Account<'info, GovernanceConfig>,
}

#[derive(Accounts)]
pub struct SetMintPause<'info> {
    pub authority: Signer<'info>,
    #[account(mut, seeds = [b"config"], bump = config.bump)]
    pub config: Account<'info, ProtocolConfig>,
}

#[derive(Accounts)]
#[instruction(args: CreateBasketArgs)]
pub struct CreateBasket<'info> {
    #[account(mut)]
    pub creator: Signer<'info>,
    #[account(seeds = [b"config"], bump = config.bump)]
    pub config: Box<Account<'info, ProtocolConfig>>,
    #[account(
        init,
        payer = creator,
        space = Basket::space(args.base_units.len().min(MAX_CONSTITUENTS)),
        seeds = [b"basket", creator.key().as_ref(), &args.basket_id.to_le_bytes()],
        bump
    )]
    pub basket: Box<Account<'info, Basket>>,
    #[account(
        init,
        payer = creator,
        seeds = [b"shares", basket.key().as_ref()],
        bump,
        mint::decimals = 6,
        mint::authority = basket
    )]
    pub share_mint: Box<Account<'info, Mint>>,
    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct UpdateRiskParams<'info> {
    pub authority: Signer<'info>,
    #[account(seeds = [b"config"], bump = config.bump)]
    pub config: Box<Account<'info, ProtocolConfig>>,
    #[account(
        mut,
        seeds = [b"basket", basket.creator.as_ref(), &basket.basket_id.to_le_bytes()],
        bump = basket.bump
    )]
    pub basket: Box<Account<'info, Basket>>,
    #[account(address = basket.share_mint)]
    pub share_mint: Box<Account<'info, Mint>>,
}

#[derive(Accounts)]
pub struct WriteOffConstituent<'info> {
    pub authority: Signer<'info>,
    #[account(seeds = [b"config"], bump = config.bump)]
    pub config: Box<Account<'info, ProtocolConfig>>,
    #[account(
        mut,
        seeds = [b"basket", basket.creator.as_ref(), &basket.basket_id.to_le_bytes()],
        bump = basket.bump
    )]
    pub basket: Box<Account<'info, Basket>>,
    #[account(address = basket.share_mint)]
    pub share_mint: Box<Account<'info, Mint>>,
    /// CHECK: Verified against pinned `basket.constituents[idx].vault_ata` and frozen state byte.
    pub vault_ata: UncheckedAccount<'info>,
}

#[derive(Accounts)]
pub struct MintBasket<'info> {
    pub user: Signer<'info>,
    #[account(seeds = [b"config"], bump = config.bump)]
    pub config: Box<Account<'info, ProtocolConfig>>,
    #[account(
        mut,
        seeds = [b"basket", basket.creator.as_ref(), &basket.basket_id.to_le_bytes()],
        bump = basket.bump
    )]
    pub basket: Box<Account<'info, Basket>>,
    #[account(mut, address = basket.share_mint)]
    pub share_mint: Box<Account<'info, Mint>>,
    #[account(
        mut,
        constraint = user_share_ata.mint == share_mint.key() @ VaultError::AccountMismatch,
        constraint = user_share_ata.owner == user.key() @ VaultError::AccountMismatch
    )]
    pub user_share_ata: Box<Account<'info, TokenAccount>>,
    pub token_program: Program<'info, Token>,
    /// CHECK: Verified against `anchor_spl::token_2022::ID` whenever a Token-2022 constituent is active.
    pub token_2022_program: UncheckedAccount<'info>,
}

#[derive(Accounts)]
#[instruction(burn_shares: u64, claim_nonce: u64)]
pub struct BurnForClaim<'info> {
    #[account(mut)]
    pub redeemer: Signer<'info>,
    #[account(
        mut,
        seeds = [b"basket", basket.creator.as_ref(), &basket.basket_id.to_le_bytes()],
        bump = basket.bump
    )]
    pub basket: Box<Account<'info, Basket>>,
    #[account(mut, address = basket.share_mint)]
    pub share_mint: Box<Account<'info, Mint>>,
    #[account(
        mut,
        constraint = redeemer_share_ata.mint == share_mint.key() @ VaultError::AccountMismatch,
        constraint = redeemer_share_ata.owner == redeemer.key() @ VaultError::AccountMismatch
    )]
    pub redeemer_share_ata: Box<Account<'info, TokenAccount>>,
    #[account(
        init,
        payer = redeemer,
        space = RedemptionClaim::space(basket.constituents.len()),
        seeds = [b"claim", basket.key().as_ref(), redeemer.key().as_ref(), &claim_nonce.to_le_bytes()],
        bump
    )]
    pub claim: Box<Account<'info, RedemptionClaim>>,
    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct ClaimConstituents<'info> {
    #[account(mut)]
    pub caller: Signer<'info>,
    /// CHECK: Verified against `claim.redeemer`; receives rent refund on final slice claim.
    #[account(mut, address = claim.redeemer @ VaultError::AccountMismatch)]
    pub redeemer: UncheckedAccount<'info>,
    #[account(
        seeds = [b"basket", basket.creator.as_ref(), &basket.basket_id.to_le_bytes()],
        bump = basket.bump,
        constraint = claim.basket == basket.key() @ VaultError::AccountMismatch
    )]
    pub basket: Box<Account<'info, Basket>>,
    #[account(
        mut,
        seeds = [b"claim", basket.key().as_ref(), claim.redeemer.as_ref(), &claim.claim_nonce.to_le_bytes()],
        bump = claim.bump
    )]
    pub claim: Box<Account<'info, RedemptionClaim>>,
    pub token_program: Program<'info, Token>,
    /// CHECK: Verified against `anchor_spl::token_2022::ID` when claiming any Token-2022 slice.
    pub token_2022_program: UncheckedAccount<'info>,
}

#[derive(Accounts)]
pub struct DistributeFees<'info> {
    pub caller: Signer<'info>,
    #[account(seeds = [b"config"], bump = config.bump)]
    pub config: Box<Account<'info, ProtocolConfig>>,
    #[account(
        mut,
        seeds = [b"basket", basket.creator.as_ref(), &basket.basket_id.to_le_bytes()],
        bump = basket.bump
    )]
    pub basket: Box<Account<'info, Basket>>,
    #[account(mut, address = basket.share_mint)]
    pub share_mint: Box<Account<'info, Mint>>,
    #[account(
        mut,
        constraint = treasury_share_ata.mint == share_mint.key() @ VaultError::AccountMismatch,
        constraint = treasury_share_ata.owner == config.treasury @ VaultError::AccountMismatch
    )]
    pub treasury_share_ata: Box<Account<'info, TokenAccount>>,
    #[account(
        mut,
        constraint = creator_share_ata.mint == share_mint.key() @ VaultError::AccountMismatch,
        constraint = creator_share_ata.owner == basket.creator @ VaultError::AccountMismatch
    )]
    pub creator_share_ata: Box<Account<'info, TokenAccount>>,
    pub token_program: Program<'info, Token>,
}

#[derive(Accounts)]
#[instruction(order_id: u64)]
pub struct OpenZapOrder<'info> {
    #[account(mut)]
    pub buyer: Signer<'info>,
    #[account(seeds = [b"config"], bump = config.bump)]
    pub config: Box<Account<'info, ProtocolConfig>>,
    #[account(
        seeds = [b"basket", basket.creator.as_ref(), &basket.basket_id.to_le_bytes()],
        bump = basket.bump
    )]
    pub basket: Box<Account<'info, Basket>>,
    /// CHECK: Routing frontend / Blink host recipient chosen by order router.
    pub host_fee_recipient: UncheckedAccount<'info>,
    #[account(
        init,
        payer = buyer,
        space = ZapOrder::SPACE,
        seeds = [b"zap", buyer.key().as_ref(), &order_id.to_le_bytes()],
        bump
    )]
    pub zap_order: Box<Account<'info, ZapOrder>>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct FillZapOrder<'info> {
    #[account(mut)]
    pub filler: Signer<'info>,
    /// CHECK: Verified against `zap_order.buyer`; receives rent refund on order close.
    #[account(mut, address = zap_order.buyer @ VaultError::AccountMismatch)]
    pub buyer: UncheckedAccount<'info>,
    /// CHECK: Verified against `config.treasury`.
    #[account(mut, address = config.treasury @ VaultError::AccountMismatch)]
    pub treasury: UncheckedAccount<'info>,
    /// CHECK: Verified against `zap_order.host_fee_recipient`.
    #[account(mut, address = zap_order.host_fee_recipient @ VaultError::AccountMismatch)]
    pub host_fee_recipient: UncheckedAccount<'info>,
    #[account(seeds = [b"config"], bump = config.bump)]
    pub config: Box<Account<'info, ProtocolConfig>>,
    #[account(
        address = zap_order.basket @ VaultError::AccountMismatch,
        seeds = [b"basket", basket.creator.as_ref(), &basket.basket_id.to_le_bytes()],
        bump = basket.bump
    )]
    pub basket: Box<Account<'info, Basket>>,
    #[account(
        mut,
        close = buyer,
        seeds = [b"zap", zap_order.buyer.as_ref(), &zap_order.order_id.to_le_bytes()],
        bump = zap_order.bump
    )]
    pub zap_order: Box<Account<'info, ZapOrder>>,
    #[account(
        mut,
        constraint = filler_share_ata.mint == basket.share_mint @ VaultError::AccountMismatch,
        constraint = filler_share_ata.owner == filler.key() @ VaultError::AccountMismatch
    )]
    pub filler_share_ata: Box<Account<'info, TokenAccount>>,
    #[account(
        mut,
        constraint = buyer_share_ata.mint == basket.share_mint @ VaultError::AccountMismatch,
        constraint = buyer_share_ata.owner == zap_order.buyer @ VaultError::AccountMismatch
    )]
    pub buyer_share_ata: Box<Account<'info, TokenAccount>>,
    pub token_program: Program<'info, Token>,
}

#[derive(Accounts)]
pub struct WithdrawExpiredZap<'info> {
    #[account(mut, address = zap_order.buyer @ VaultError::Unauthorized)]
    pub buyer: Signer<'info>,
    #[account(
        mut,
        close = buyer,
        seeds = [b"zap", zap_order.buyer.as_ref(), &zap_order.order_id.to_le_bytes()],
        bump = zap_order.bump
    )]
    pub zap_order: Box<Account<'info, ZapOrder>>,
}

#[derive(Accounts)]
#[instruction(proposal_nonce: u64, proposed_units: Vec<u64>)]
pub struct ProposeRebalance<'info> {
    #[account(mut)]
    pub proposer: Signer<'info>,
    #[account(seeds = [b"config"], bump = config.bump)]
    pub config: Box<Account<'info, ProtocolConfig>>,
    #[account(
        seeds = [b"basket", basket.creator.as_ref(), &basket.basket_id.to_le_bytes()],
        bump = basket.bump
    )]
    pub basket: Box<Account<'info, Basket>>,
    #[account(
        init,
        payer = proposer,
        space = RebalanceProposal::space(proposed_units.len().min(MAX_CONSTITUENTS)),
        seeds = [b"rebalance", basket.key().as_ref(), &proposal_nonce.to_le_bytes()],
        bump
    )]
    pub proposal: Box<Account<'info, RebalanceProposal>>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct VetoRebalance<'info> {
    pub guardian: Signer<'info>,
    #[account(seeds = [b"config"], bump = config.bump)]
    pub config: Box<Account<'info, ProtocolConfig>>,
    #[account(
        mut,
        seeds = [b"rebalance", proposal.basket.as_ref(), &proposal.proposal_nonce.to_le_bytes()],
        bump = proposal.bump
    )]
    pub proposal: Box<Account<'info, RebalanceProposal>>,
}

#[derive(Accounts)]
pub struct ExecuteRebalance<'info> {
    #[account(mut)]
    pub executor: Signer<'info>,
    /// CHECK: Verified against `proposal.proposer`; receives proposal PDA rent refund on close.
    #[account(mut, address = proposal.proposer @ VaultError::AccountMismatch)]
    pub proposer: UncheckedAccount<'info>,
    #[account(seeds = [b"config"], bump = config.bump)]
    pub config: Box<Account<'info, ProtocolConfig>>,
    #[account(
        mut,
        address = proposal.basket @ VaultError::AccountMismatch,
        seeds = [b"basket", basket.creator.as_ref(), &basket.basket_id.to_le_bytes()],
        bump = basket.bump
    )]
    pub basket: Box<Account<'info, Basket>>,
    #[account(address = basket.share_mint)]
    pub share_mint: Box<Account<'info, Mint>>,
    #[account(
        mut,
        close = proposer,
        seeds = [b"rebalance", proposal.basket.as_ref(), &proposal.proposal_nonce.to_le_bytes()],
        bump = proposal.bump
    )]
    pub proposal: Box<Account<'info, RebalanceProposal>>,
    pub token_program: Program<'info, Token>,
    /// CHECK: Verified against `anchor_spl::token_2022::ID` when any active constituent uses Token-2022.
    pub token_2022_program: UncheckedAccount<'info>,
}

// ---------------------------------------------------------------------------
// Errors
// ---------------------------------------------------------------------------

#[error_code]
pub enum VaultError {
    #[msg("Unauthorized caller for this protocol role.")]
    Unauthorized,
    #[msg("Role public key cannot be default.")]
    InvalidRoleKey,
    #[msg("Fee setting exceeds protocol safety ceiling.")]
    FeeOutOfBounds,
    #[msg("Invalid basket tier.")]
    InvalidTier,
    #[msg("Basket must contain between 5 and 20 unique constituents.")]
    InvalidBasketSize,
    #[msg("Constituent input is zero or invalid.")]
    InvalidConstituent,
    #[msg("Duplicate constituent mint in basket.")]
    DuplicateConstituent,
    #[msg("Account list length does not match basket constituents.")]
    AccountCountMismatch,
    #[msg("Account address, mint, or owner failed verification.")]
    AccountMismatch,
    #[msg("Constituent mint must be owned by SPL Token or SPL Token-2022.")]
    UnsupportedTokenProgram,
    #[msg("Constituent mint failed SPL / Token-2022 header validation.")]
    InvalidMintAccount,
    #[msg("Constituent mint has an active freeze authority.")]
    FreezeAuthorityPresent,
    #[msg("Constituent mint has an active mint authority.")]
    MintAuthorityPresent,
    #[msg("Token-2022 constituent carries a disallowed transfer fee, hook, or delegate extension.")]
    UnsafeToken2022Extension,
    #[msg("Basket exceeds the 64-account Solana single-transaction mint budget.")]
    AccountBudgetExceeded,
    #[msg("Daily decay factor does not match annual streaming fee rate.")]
    InvalidDailyDecay,
    #[msg("Invalid supply cap or expiry window.")]
    InvalidSupplyCap,
    #[msg("Risk keeper cap validity must be between 1 second and 24 hours.")]
    InvalidCapValidity,
    #[msg("Invalid clock timestamp.")]
    InvalidTimestamp,
    #[msg("Minting is globally paused by protocol guardian.")]
    MintPaused,
    #[msg("Basket is in redeem-only mode.")]
    BasketRedeemOnly,
    #[msg("Basket daily risk-keeper supply cap has expired; minting fails closed.")]
    SupplyCapExpired,
    #[msg("Mint exceeds basket pool-depth supply cap.")]
    SupplyCapExceeded,
    #[msg("Minimum mint or burn size is 1.000000 whole share.")]
    BelowMinimumShares,
    #[msg("Basket recipe units changed since user signed.")]
    UnitsNonceMismatch,
    #[msg("Slippage bound length does not match basket constituents.")]
    InvalidArgumentLength,
    #[msg("Constituent amount breached user slippage bound.")]
    SlippageExceeded,
    #[msg("Token account is uninitialized or frozen.")]
    InvalidTokenAccountState,
    #[msg("Constituent index out of range.")]
    InvalidConstituentIndex,
    #[msg("Constituent is already written off.")]
    AlreadyWrittenOff,
    #[msg("Constituent vault account is not frozen; write-off refused.")]
    ConstituentNotFrozen,
    #[msg("Claim batch must specify at least one constituent index.")]
    EmptyClaimBatch,
    #[msg("Constituent slice was already claimed.")]
    ConstituentAlreadyClaimed,
    #[msg("Invalid SOL zap deposit amount.")]
    InvalidZapAmount,
    #[msg("Invalid decaying share quote bounds.")]
    InvalidZapQuote,
    #[msg("Zap duration must be between 10 seconds and 1 hour.")]
    InvalidZapDuration,
    #[msg("Zap order has expired.")]
    ZapExpired,
    #[msg("Zap order has not expired yet.")]
    ZapNotExpired,
    #[msg("Filler delivered fewer shares than required by decaying quote.")]
    ZapInsufficientShares,
    #[msg("Static creator baskets cannot be rebalanced.")]
    StaticBasketImmutable,
    #[msg("Rebalance timelock must be at least 24 hours.")]
    TimelockTooShort,
    #[msg("Written-off constituent target must remain zero.")]
    InvalidRebalanceTarget,
    #[msg("Proposed rebalance exceeds 50% per-constituent step limit.")]
    RebalanceStepTooLarge,
    #[msg("Rebalance proposal has already been vetoed.")]
    ProposalAlreadyVetoed,
    #[msg("Rebalance timelock has not elapsed yet.")]
    TimelockNotElapsed,
    #[msg("Protocol admin, guardian, risk keeper, treasury, and host fee roles must be distinct public keys.")]
    RoleSeparationViolation,
    #[msg("Caller does not match an active pending 2-step admin transfer.")]
    NoPendingAdminTransfer,
    #[msg("Checked integer math overflow.")]
    MathOverflow,
}

// ---------------------------------------------------------------------------
// Rust Unit & Property Invariant Tests
// ---------------------------------------------------------------------------

#[cfg(test)]
mod tests {
    use super::*;

    // Exact binary-searched (1 - 0.02)^(1/365) * 1e18
    const DECAY_2PCT: u128 = 999_944_648_494_385_804;

    fn dummy_basket(streaming_bps: u16, decay: u128) -> Basket {
        Basket {
            creator: Pubkey::new_unique(),
            basket_id: 1,
            tier: TIER_FLAGSHIP,
            bump: 255,
            share_bump: 254,
            redeem_only: false,
            mint_fee_bps: 10,
            redeem_fee_bps: 10,
            streaming_fee_bps: streaming_bps,
            name: [0u8; 32],
            symbol: [0u8; 10],
            meta_tag: [0u8; 24],
            share_mint: Pubkey::new_unique(),
            k_scale: K_ONE,
            daily_decay_1e18: decay,
            last_fee_day: 20_000,
            pending_fee_shares: 0,
            units_nonce: 1,
            supply_cap: 1_000_000 * SHARE_SCALE,
            cap_expires_at: 20_001 * SECONDS_PER_DAY,
            constituents: vec![],
        }
    }

    #[test]
    fn daily_decay_validation_matches_annual_rate() {
        assert!(validate_daily_decay(200, DECAY_2PCT).is_ok());
        assert!(validate_daily_decay(0, K_ONE).is_ok());
        // Wrong decay factor for 2% must fail
        assert!(validate_daily_decay(200, K_ONE - 1_000).is_err());
    }

    #[test]
    fn streaming_fee_365_days_matches_canonical_spec_example() {
        // Spec example (`token-architecture.md` line 113):
        // 1,000,000 whole shares (1_000_000_000_000 raw units), 2%/yr accrued over 365 days =>
        // k ~= 0.98, total supply ~= 1,020,408 shares, fee vault holds ~20,408 shares (2% of post supply).
        let mut b = dummy_basket(200, DECAY_2PCT);
        let initial_supply = 1_000_000 * SHARE_SCALE;
        let day_365_ts = (20_000 + 365) * SECONDS_PER_DAY;
        accrue_streaming_fee(&mut b, initial_supply, day_365_ts).unwrap();

        let expected_k = (K_ONE * 98) / 100;
        assert!(b.k_scale.abs_diff(expected_k) <= DECAY_ANNUAL_TOLERANCE_1E18);
        let post_supply = initial_supply + b.pending_fee_shares;
        let post_whole = post_supply / SHARE_SCALE;
        assert!((1_020_408..=1_020_409).contains(&post_whole));
        assert!((20_408..=20_409).contains(&(b.pending_fee_shares / SHARE_SCALE)));
    }

    #[test]
    fn idle_zero_supply_period_does_not_charge_first_depositor() {
        let mut b = dummy_basket(200, DECAY_2PCT);
        let later_ts = (20_000 + 180) * SECONDS_PER_DAY;
        accrue_streaming_fee(&mut b, 0, later_ts).unwrap();
        assert_eq!(b.k_scale, K_ONE);
        assert_eq!(b.pending_fee_shares, 0);
        assert_eq!(b.last_fee_day, 20_180);
    }

    #[test]
    fn large_u64_constituent_math_never_overflows_and_rounds_safely() {
        // BONK-like constituent: 5,000,000 tokens * 10^5 decimals = 5e11 base_units per share,
        // minting 100,000 shares (1e11 raw share units) => 5e16 raw units.
        let shares = 100_000 * SHARE_SCALE;
        let base_units = 500_000_000_000u64;
        let in_amt = compute_constituent_amount(shares, base_units, DECAY_2PCT, true).unwrap();
        let out_amt = compute_constituent_amount(shares, base_units, DECAY_2PCT, false).unwrap();
        assert!(in_amt >= out_amt);
        assert!(in_amt - out_amt <= 1);
    }

    #[test]
    fn invariant_1_full_backing_holds_over_2000_mints_accruals_and_burns() {
        let mut b = dummy_basket(200, DECAY_2PCT);
        let base_units = [
            2_500_000_000u64, // 9-decimal token
            17_333_333u64,    // 6-decimal token
            999_999_999_999u64, // high-unit meme token
        ];
        let mut vault_balances = [0u128; 3];
        let mut minted_supply: u64 = 0;
        let mut state: u64 = 0xA1E7_2026_CAFE_BEEFu64;
        let mut day = 20_000i64;

        for step in 0..2_000 {
            state = state.wrapping_mul(6364136223846793005).wrapping_add(1);
            if step % 7 == 0 {
                day += ((state >> 58) as i64 % 5) + 1;
                accrue_streaming_fee(&mut b, minted_supply, day * SECONDS_PER_DAY).unwrap();
            }

            if minted_supply < 5 * SHARE_SCALE || (state & 1) == 0 {
                let gross = (((state >> 16) % (500 * SHARE_SCALE)) + SHARE_SCALE)
                    .min(10_000 * SHARE_SCALE);
                for (i, &bu) in base_units.iter().enumerate() {
                    let req = compute_constituent_amount(gross, bu, b.k_scale, true).unwrap();
                    vault_balances[i] += req as u128;
                }
                let fee = (((gross as u128) * (b.mint_fee_bps as u128)) / BPS) as u64;
                minted_supply += gross - fee;
                b.pending_fee_shares += fee;
            } else {
                let burn = (((state >> 20) % minted_supply).max(SHARE_SCALE)).min(minted_supply);
                minted_supply -= burn;
                let fee = (((burn as u128) * (b.redeem_fee_bps as u128)) / BPS) as u64;
                let net = burn - fee;
                b.pending_fee_shares += fee;
                for (i, &bu) in base_units.iter().enumerate() {
                    let owed = compute_constituent_amount(net, bu, b.k_scale, false).unwrap();
                    assert!(
                        vault_balances[i] >= owed as u128,
                        "Vault underbacked during burn at step {step}"
                    );
                    vault_balances[i] -= owed as u128;
                }
            }

            // Full liquidation check: if EVERY existing share + pending fee share redeemed right now,
            // vault_balances[i] must cover 100% of total claims!
            let total_eff = minted_supply + b.pending_fee_shares;
            for (i, &bu) in base_units.iter().enumerate() {
                let total_claim =
                    compute_constituent_amount(total_eff, bu, b.k_scale, false).unwrap();
                assert!(
                    vault_balances[i] >= total_claim as u128,
                    "Invariant 1 violated at step {step}: bal={} < claim={}",
                    vault_balances[i],
                    total_claim
                );
            }
        }
    }

    #[test]
    fn zap_quote_decays_linearly_from_start_to_min() {
        let s = compute_required_zap_shares(100_000_000, 98_000_000, 1_000, 1_100, 1_000);
        let mid = compute_required_zap_shares(100_000_000, 98_000_000, 1_000, 1_100, 1_050);
        let end = compute_required_zap_shares(100_000_000, 98_000_000, 1_000, 1_100, 1_100);
        assert_eq!(s, 100_000_000);
        assert_eq!(mid, 99_000_000);
        assert_eq!(end, 98_000_000);
    }

    #[test]
    fn token_2022_extension_filter_admits_metadata_and_rejects_hooks_and_fees() {
        // Plain 82-byte Token-2022 mint
        let plain = vec![0u8; 82];
        assert!(validate_token_2022_extensions(&plain).is_ok());

        // MetadataPointer (type 18, len 64)
        let mut meta_mint = vec![0u8; 166 + 4 + 64];
        meta_mint[165] = 1; // AccountType::Mint
        meta_mint[166..168].copy_from_slice(&18u16.to_le_bytes());
        meta_mint[168..170].copy_from_slice(&64u16.to_le_bytes());
        assert!(validate_token_2022_extensions(&meta_mint).is_ok());

        // TransferFeeConfig (type 1, len 108) -> REJECT
        let mut fee_mint = vec![0u8; 166 + 4 + 108];
        fee_mint[165] = 1;
        fee_mint[166..168].copy_from_slice(&1u16.to_le_bytes());
        fee_mint[168..170].copy_from_slice(&108u16.to_le_bytes());
        assert!(validate_token_2022_extensions(&fee_mint).is_err());

        // TransferHook (type 14, len 64) -> REJECT
        let mut hook_mint = vec![0u8; 166 + 4 + 64];
        hook_mint[165] = 1;
        hook_mint[166..168].copy_from_slice(&14u16.to_le_bytes());
        hook_mint[168..170].copy_from_slice(&64u16.to_le_bytes());
        assert!(validate_token_2022_extensions(&hook_mint).is_err());
    }

    #[test]
    fn role_separation_rejects_colliding_keys_and_admits_5_distinct_domains() {
        let admin = Pubkey::new_unique();
        let guardian = Pubkey::new_unique();
        let keeper = Pubkey::new_unique();
        let treasury = Pubkey::new_unique();
        let host = Pubkey::new_unique();

        assert!(validate_role_separation(admin, guardian, keeper, treasury, host).is_ok());
        // Collisions must fail closed
        assert!(validate_role_separation(admin, admin, keeper, treasury, host).is_err());
        assert!(validate_role_separation(admin, guardian, admin, treasury, host).is_err());
        assert!(validate_role_separation(admin, guardian, keeper, admin, host).is_err());
        assert!(validate_role_separation(admin, guardian, keeper, keeper, host).is_err());
        assert!(validate_role_separation(admin, guardian, keeper, treasury, treasury).is_err());
        assert!(validate_role_separation(admin, guardian, keeper, treasury, admin).is_err());
    }

    #[test]
    fn rebalance_collateral_delta_preserves_active_and_unclaimed_redemption_backing() {
        let s_eff = 2_500 * SHARE_SCALE;
        let unclaimed_claims_reserve = 777_777u64;
        let old_units = 10_000_000u64;
        let old_active = compute_constituent_amount(s_eff, old_units, DECAY_2PCT, false).unwrap();
        let pre_vault_bal = old_active + unclaimed_claims_reserve;

        // Increase leg by +40%
        let up_units = 14_000_000u64;
        let (d_in, d_out) =
            compute_rebalance_collateral_delta(s_eff, old_units, up_units, DECAY_2PCT).unwrap();
        assert_eq!(d_out, 0);
        let post_up = pre_vault_bal + d_in;
        let req_up = compute_constituent_amount(s_eff, up_units, DECAY_2PCT, false).unwrap();
        assert!(post_up >= req_up + unclaimed_claims_reserve);

        // Decrease leg by -35%
        let down_units = 6_500_000u64;
        let (d_in2, d_out2) =
            compute_rebalance_collateral_delta(s_eff, old_units, down_units, DECAY_2PCT).unwrap();
        assert_eq!(d_in2, 0);
        let post_down = pre_vault_bal - d_out2;
        let req_down = compute_constituent_amount(s_eff, down_units, DECAY_2PCT, false).unwrap();
        assert!(post_down >= req_down + unclaimed_claims_reserve);
    }
}
