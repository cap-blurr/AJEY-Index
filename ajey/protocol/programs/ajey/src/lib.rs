#![allow(unexpected_cfgs)]
use anchor_lang::prelude::*;
use anchor_spl::{
    associated_token::get_associated_token_address,
    token::{self, Burn, Mint, MintTo, Token, TokenAccount, Transfer},
};
declare_id!("8mjyXdPBveBo8rPXZfU7f1gSynXbt94njsthoFHtSGZF");
const SCALE: u64 = 1_000_000;
const MAX_COMPONENTS: usize = 8;
const BPS: u64 = 10_000;
const LTV: u64 = 3_500;
const LIQ_THRESHOLD: u64 = 5_000;
const LIQ_BONUS: u64 = 500;
const MAX_PRICE_AGE: i64 = 60;
const YEAR: u64 = 31_536_000;

#[program]
pub mod ajey {
    use super::*;
    /// Immutable component quantities per whole receipt. Multiple layers compose without a giant transaction.
    pub fn create_index(
        ctx: Context<CreateIndex>,
        nonce: u64,
        components: Vec<Component>,
    ) -> Result<()> {
        require!(
            !components.is_empty() && components.len() <= MAX_COMPONENTS,
            AjeyError::InvalidBasket
        );
        require!(
            ctx.remaining_accounts.len() == components.len(),
            AjeyError::Accounts
        );
        for (i, c) in components.iter().enumerate() {
            require!(
                c.units > 0 && c.mint != ctx.accounts.share_mint.key(),
                AjeyError::InvalidBasket
            );
            require!(
                !components[..i].iter().any(|x| x.mint == c.mint),
                AjeyError::InvalidBasket
            );
            let info = &ctx.remaining_accounts[i];
            require_keys_eq!(info.key(), c.mint, AjeyError::Accounts);
            require_keys_eq!(*info.owner, token::ID, AjeyError::Accounts);
            let mint = Mint::try_deserialize(&mut &info.try_borrow_data()?[..])?;
            require!(
                mint.is_initialized && mint.freeze_authority.is_none(),
                AjeyError::InvalidBasket
            );
        }
        let v = &mut ctx.accounts.vault;
        v.creator = ctx.accounts.creator.key();
        v.nonce = nonce;
        v.share_mint = ctx.accounts.share_mint.key();
        v.bump = ctx.bumps.vault;
        v.components = components;
        Ok(())
    }
    pub fn mint_index<'info>(
        ctx: Context<'_, '_, '_, 'info, IndexTrade<'info>>,
        shares: u64,
    ) -> Result<()> {
        require!(shares > 0, AjeyError::Amount);
        let v = &ctx.accounts.vault;
        require!(
            ctx.remaining_accounts.len() == v.components.len() * 2,
            AjeyError::Accounts
        );
        for (i, c) in v.components.iter().enumerate() {
            let user = &ctx.remaining_accounts[2 * i];
            let reserve = &ctx.remaining_accounts[2 * i + 1];
            check_token(user, c.mint, ctx.accounts.user.key())?;
            check_reserve(reserve, c.mint, v.key())?;
            let amount = mul_div_up(c.units, shares, SCALE)?;
            token::transfer(
                CpiContext::new(
                    ctx.accounts.token_program.to_account_info(),
                    Transfer {
                        from: user.clone(),
                        to: reserve.clone(),
                        authority: ctx.accounts.user.to_account_info(),
                    },
                ),
                amount,
            )?;
        }
        let nonce = v.nonce.to_le_bytes();
        let bump = [v.bump];
        let seeds: &[&[u8]] = &[b"index", v.creator.as_ref(), &nonce, &bump];
        token::mint_to(
            CpiContext::new_with_signer(
                ctx.accounts.token_program.to_account_info(),
                MintTo {
                    mint: ctx.accounts.share_mint.to_account_info(),
                    to: ctx.accounts.user_shares.to_account_info(),
                    authority: v.to_account_info(),
                },
                &[seeds],
            ),
            shares,
        )?;
        Ok(())
    }
    pub fn redeem_index<'info>(
        ctx: Context<'_, '_, '_, 'info, IndexTrade<'info>>,
        shares: u64,
    ) -> Result<()> {
        require!(shares > 0, AjeyError::Amount);
        let v = &ctx.accounts.vault;
        require!(
            ctx.remaining_accounts.len() == v.components.len() * 2,
            AjeyError::Accounts
        );
        token::burn(
            CpiContext::new(
                ctx.accounts.token_program.to_account_info(),
                Burn {
                    mint: ctx.accounts.share_mint.to_account_info(),
                    from: ctx.accounts.user_shares.to_account_info(),
                    authority: ctx.accounts.user.to_account_info(),
                },
            ),
            shares,
        )?;
        let nonce = v.nonce.to_le_bytes();
        let bump = [v.bump];
        let seeds: &[&[u8]] = &[b"index", v.creator.as_ref(), &nonce, &bump];
        for (i, c) in v.components.iter().enumerate() {
            let user = &ctx.remaining_accounts[2 * i];
            let reserve = &ctx.remaining_accounts[2 * i + 1];
            check_token(user, c.mint, ctx.accounts.user.key())?;
            check_reserve(reserve, c.mint, v.key())?;
            let amount = mul_div(c.units, shares, SCALE)?;
            token::transfer(
                CpiContext::new_with_signer(
                    ctx.accounts.token_program.to_account_info(),
                    Transfer {
                        from: reserve.clone(),
                        to: user.clone(),
                        authority: v.to_account_info(),
                    },
                    &[seeds],
                ),
                amount,
            )?;
        }
        Ok(())
    }
    /// An isolated market for one verified Ajey receipt and a six-decimal loan token.
    /// Oracle authority is immutable and trusted in this experimental implementation.
    pub fn create_market(
        ctx: Context<CreateMarket>,
        oracle_authority: Pubkey,
        apr_bps: u16,
    ) -> Result<()> {
        require!(
            apr_bps <= 10_000 && oracle_authority != Pubkey::default(),
            AjeyError::Amount
        );
        require!(
            ctx.accounts.loan_mint.decimals == 6 && ctx.accounts.collateral_mint.decimals == 6,
            AjeyError::Decimals
        );
        require!(
            ctx.accounts.loan_mint.key() != ctx.accounts.collateral_mint.key()
                && ctx.accounts.loan_mint.freeze_authority.is_none(),
            AjeyError::Accounts
        );
        let m = &mut ctx.accounts.market;
        m.creator = ctx.accounts.creator.key();
        m.collateral_mint = ctx.accounts.collateral_mint.key();
        m.loan_mint = ctx.accounts.loan_mint.key();
        m.supply_mint = ctx.accounts.supply_mint.key();
        m.oracle_authority = oracle_authority;
        m.apr_bps = apr_bps;
        m.bump = ctx.bumps.market;
        m.last_accrual = Clock::get()?.unix_timestamp;
        Ok(())
    }
    pub fn update_nav(ctx: Context<UpdateNav>, price: u64, confidence: u64) -> Result<()> {
        require!(price > 0 && confidence <= price / 100, AjeyError::Price);
        let m = &mut ctx.accounts.market;
        m.price = price;
        m.confidence = confidence;
        m.price_time = Clock::get()?.unix_timestamp;
        Ok(())
    }
    pub fn open_position(ctx: Context<OpenPosition>) -> Result<()> {
        let p = &mut ctx.accounts.position;
        p.market = ctx.accounts.market.key();
        p.owner = ctx.accounts.user.key();
        Ok(())
    }
    pub fn supply(ctx: Context<Supply>, amount: u64, min_shares: u64) -> Result<()> {
        require!(amount > 0, AjeyError::Amount);
        let m = &mut ctx.accounts.market;
        accrue(m)?;
        let assets = m.cash.checked_add(m.debt).ok_or(AjeyError::Math)?;
        let shares = if ctx.accounts.supply_mint.supply == 0 {
            require!(m.debt == 0, AjeyError::Liquidity);
            amount
        } else {
            mul_div(amount, ctx.accounts.supply_mint.supply, assets)?
        };
        require!(shares > 0 && shares >= min_shares, AjeyError::Slippage);
        token::transfer(
            CpiContext::new(
                ctx.accounts.token_program.to_account_info(),
                Transfer {
                    from: ctx.accounts.user_loan.to_account_info(),
                    to: ctx.accounts.loan_reserve.to_account_info(),
                    authority: ctx.accounts.user.to_account_info(),
                },
            ),
            amount,
        )?;
        let creator = m.creator;
        let collateral = m.collateral_mint;
        let loan = m.loan_mint;
        let bump = [m.bump];
        let seeds: &[&[u8]] = &[
            b"market",
            creator.as_ref(),
            collateral.as_ref(),
            loan.as_ref(),
            &bump,
        ];
        token::mint_to(
            CpiContext::new_with_signer(
                ctx.accounts.token_program.to_account_info(),
                MintTo {
                    mint: ctx.accounts.supply_mint.to_account_info(),
                    to: ctx.accounts.user_supply.to_account_info(),
                    authority: m.to_account_info(),
                },
                &[seeds],
            ),
            shares,
        )?;
        m.cash = m.cash.checked_add(amount).ok_or(AjeyError::Math)?;
        Ok(())
    }
    pub fn withdraw_supply(ctx: Context<Supply>, shares: u64, min_out: u64) -> Result<()> {
        require!(shares > 0, AjeyError::Amount);
        let m = &mut ctx.accounts.market;
        accrue(m)?;
        let amount = mul_div(
            shares,
            m.cash.checked_add(m.debt).ok_or(AjeyError::Math)?,
            ctx.accounts.supply_mint.supply,
        )?;
        require!(amount > 0 && amount >= min_out, AjeyError::Dust);
        require!(m.cash >= amount, AjeyError::Liquidity);
        token::burn(
            CpiContext::new(
                ctx.accounts.token_program.to_account_info(),
                Burn {
                    mint: ctx.accounts.supply_mint.to_account_info(),
                    from: ctx.accounts.user_supply.to_account_info(),
                    authority: ctx.accounts.user.to_account_info(),
                },
            ),
            shares,
        )?;
        market_transfer(
            m,
            &ctx.accounts.token_program,
            &ctx.accounts.loan_reserve.to_account_info(),
            &ctx.accounts.user_loan.to_account_info(),
            amount,
        )?;
        m.cash = m.cash.checked_sub(amount).ok_or(AjeyError::Math)?;
        Ok(())
    }
    pub fn add_collateral(ctx: Context<Borrower>, amount: u64) -> Result<()> {
        require!(amount > 0, AjeyError::Amount);
        token::transfer(
            CpiContext::new(
                ctx.accounts.token_program.to_account_info(),
                Transfer {
                    from: ctx.accounts.user_collateral.to_account_info(),
                    to: ctx.accounts.collateral_reserve.to_account_info(),
                    authority: ctx.accounts.user.to_account_info(),
                },
            ),
            amount,
        )?;
        ctx.accounts.position.collateral = ctx
            .accounts
            .position
            .collateral
            .checked_add(amount)
            .ok_or(AjeyError::Math)?;
        Ok(())
    }
    pub fn release_collateral(ctx: Context<Borrower>, amount: u64) -> Result<()> {
        require!(amount > 0, AjeyError::Amount);
        let m = &mut ctx.accounts.market;
        accrue(m)?;
        let p = &mut ctx.accounts.position;
        let remaining = p.collateral.checked_sub(amount).ok_or(AjeyError::Amount)?;
        if p.debt_shares > 0 {
            healthy(m, remaining, position_debt(m, p.debt_shares)?, LTV)?;
        }
        market_transfer(
            m,
            &ctx.accounts.token_program,
            &ctx.accounts.collateral_reserve.to_account_info(),
            &ctx.accounts.user_collateral.to_account_info(),
            amount,
        )?;
        p.collateral = remaining;
        Ok(())
    }
    pub fn borrow(ctx: Context<Borrower>, amount: u64) -> Result<()> {
        require!(amount > 0, AjeyError::Amount);
        let m = &mut ctx.accounts.market;
        accrue(m)?;
        let p = &mut ctx.accounts.position;
        require!(m.cash >= amount, AjeyError::Liquidity);
        let shares = if m.debt_shares == 0 {
            amount
        } else {
            mul_div_up(amount, m.debt_shares, m.debt)?
        };
        require!(shares > 0, AjeyError::Dust);
        m.debt = m.debt.checked_add(amount).ok_or(AjeyError::Math)?;
        m.debt_shares = m.debt_shares.checked_add(shares).ok_or(AjeyError::Math)?;
        p.debt_shares = p.debt_shares.checked_add(shares).ok_or(AjeyError::Math)?;
        healthy(m, p.collateral, position_debt(m, p.debt_shares)?, LTV)?;
        market_transfer(
            m,
            &ctx.accounts.token_program,
            &ctx.accounts.loan_reserve.to_account_info(),
            &ctx.accounts.user_loan.to_account_info(),
            amount,
        )?;
        m.cash = m.cash.checked_sub(amount).ok_or(AjeyError::Math)?;
        Ok(())
    }
    /// Repay by debt shares, with a maximum token amount protecting against accrued interest.
    pub fn repay(ctx: Context<Borrower>, shares: u64, max_amount: u64) -> Result<()> {
        require!(
            shares > 0 && shares <= ctx.accounts.position.debt_shares,
            AjeyError::Amount
        );
        let m = &mut ctx.accounts.market;
        accrue(m)?;
        let amount = position_debt(m, shares)?;
        require!(amount <= max_amount, AjeyError::Slippage);
        token::transfer(
            CpiContext::new(
                ctx.accounts.token_program.to_account_info(),
                Transfer {
                    from: ctx.accounts.user_loan.to_account_info(),
                    to: ctx.accounts.loan_reserve.to_account_info(),
                    authority: ctx.accounts.user.to_account_info(),
                },
            ),
            amount,
        )?;
        reduce_debt(m, &mut ctx.accounts.position, shares, amount)?;
        Ok(())
    }
    pub fn liquidate(
        ctx: Context<Liquidate>,
        shares: u64,
        max_repay: u64,
        min_collateral: u64,
    ) -> Result<()> {
        let m = &mut ctx.accounts.market;
        accrue(m)?;
        let p = &mut ctx.accounts.position;
        require!(shares > 0 && shares <= p.debt_shares, AjeyError::Amount);
        let price = fresh_price(m)?;
        let debt = position_debt(m, p.debt_shares)?;
        require!(
            debt > collateral_limit(p.collateral, price, LIQ_THRESHOLD)?,
            AjeyError::Healthy
        );
        let amount = position_debt(m, shares)?;
        require!(amount <= max_repay, AjeyError::Slippage);
        let seized = liquidation_collateral(amount, price)?.min(p.collateral);
        require!(seized > 0 && seized >= min_collateral, AjeyError::Slippage);
        token::transfer(
            CpiContext::new(
                ctx.accounts.token_program.to_account_info(),
                Transfer {
                    from: ctx.accounts.liquidator_loan.to_account_info(),
                    to: ctx.accounts.loan_reserve.to_account_info(),
                    authority: ctx.accounts.liquidator.to_account_info(),
                },
            ),
            amount,
        )?;
        market_transfer(
            m,
            &ctx.accounts.token_program,
            &ctx.accounts.collateral_reserve.to_account_info(),
            &ctx.accounts.liquidator_collateral.to_account_info(),
            seized,
        )?;
        p.collateral = p.collateral.checked_sub(seized).ok_or(AjeyError::Math)?;
        reduce_debt(m, p, shares, amount)?;
        // Realize unrecoverable debt once all collateral is exhausted. Suppliers bear the loss.
        if p.collateral == 0 && p.debt_shares > 0 {
            let bad = mul_div(p.debt_shares, m.debt, m.debt_shares)?;
            m.debt = m.debt.checked_sub(bad).ok_or(AjeyError::Math)?;
            m.debt_shares = m
                .debt_shares
                .checked_sub(p.debt_shares)
                .ok_or(AjeyError::Math)?;
            p.debt_shares = 0;
            if m.debt_shares == 0 {
                m.debt = 0;
                m.interest_remainder = 0;
            }
        }
        Ok(())
    }
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone, InitSpace)]
pub struct Component {
    pub mint: Pubkey,
    pub units: u64,
}
#[account]
#[derive(InitSpace)]
pub struct IndexVault {
    pub creator: Pubkey,
    pub nonce: u64,
    pub share_mint: Pubkey,
    pub bump: u8,
    #[max_len(8)]
    pub components: Vec<Component>,
}
#[account]
#[derive(InitSpace)]
pub struct Market {
    pub creator: Pubkey,
    pub collateral_mint: Pubkey,
    pub loan_mint: Pubkey,
    pub supply_mint: Pubkey,
    pub oracle_authority: Pubkey,
    pub price: u64,
    pub confidence: u64,
    pub price_time: i64,
    pub cash: u64,
    pub debt: u64,
    pub debt_shares: u64,
    pub last_accrual: i64,
    pub interest_remainder: u128,
    pub apr_bps: u16,
    pub bump: u8,
}
#[account]
#[derive(InitSpace)]
pub struct Position {
    pub market: Pubkey,
    pub owner: Pubkey,
    pub collateral: u64,
    pub debt_shares: u64,
}

#[derive(Accounts)]
#[instruction(nonce:u64)]
pub struct CreateIndex<'info> {
    #[account(mut)]
    pub creator: Signer<'info>,
    #[account(init,payer=creator,space=8+IndexVault::INIT_SPACE,seeds=[b"index",creator.key().as_ref(),&nonce.to_le_bytes()],bump)]
    pub vault: Account<'info, IndexVault>,
    #[account(init,payer=creator,seeds=[b"shares",vault.key().as_ref()],bump,mint::decimals=6,mint::authority=vault)]
    pub share_mint: Account<'info, Mint>,
    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
}
#[derive(Accounts)]
pub struct IndexTrade<'info> {
    pub user: Signer<'info>,
    #[account(seeds=[b"index",vault.creator.as_ref(),&vault.nonce.to_le_bytes()],bump=vault.bump,has_one=share_mint)]
    pub vault: Account<'info, IndexVault>,
    #[account(mut,mint::authority=vault)]
    pub share_mint: Account<'info, Mint>,
    #[account(mut,token::mint=share_mint,token::authority=user)]
    pub user_shares: Box<Account<'info, TokenAccount>>,
    pub token_program: Program<'info, Token>,
}
#[derive(Accounts)]
pub struct CreateMarket<'info> {
    #[account(mut)]
    pub creator: Signer<'info>,
    #[account(has_one=share_mint)]
    pub index_vault: Account<'info, IndexVault>,
    pub share_mint: Account<'info, Mint>,
    #[account(address=share_mint.key())]
    pub collateral_mint: Account<'info, Mint>,
    pub loan_mint: Account<'info, Mint>,
    #[account(init,payer=creator,space=8+Market::INIT_SPACE,seeds=[b"market",creator.key().as_ref(),collateral_mint.key().as_ref(),loan_mint.key().as_ref()],bump)]
    pub market: Box<Account<'info, Market>>,
    #[account(init,payer=creator,seeds=[b"supply",market.key().as_ref()],bump,mint::decimals=6,mint::authority=market)]
    pub supply_mint: Account<'info, Mint>,
    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
}
#[derive(Accounts)]
pub struct UpdateNav<'info> {
    pub oracle_authority: Signer<'info>,
    #[account(mut,has_one=oracle_authority)]
    pub market: Box<Account<'info, Market>>,
}
#[derive(Accounts)]
pub struct OpenPosition<'info> {
    #[account(mut)]
    pub user: Signer<'info>,
    pub market: Box<Account<'info, Market>>,
    #[account(init,payer=user,space=8+Position::INIT_SPACE,seeds=[b"position",market.key().as_ref(),user.key().as_ref()],bump)]
    pub position: Box<Account<'info, Position>>,
    pub system_program: Program<'info, System>,
}
#[derive(Accounts)]
pub struct Supply<'info> {
    pub user: Signer<'info>,
    #[account(mut,seeds=[b"market",market.creator.as_ref(),market.collateral_mint.as_ref(),market.loan_mint.as_ref()],bump=market.bump,has_one=supply_mint)]
    pub market: Box<Account<'info, Market>>,
    #[account(mut,mint::authority=market)]
    pub supply_mint: Account<'info, Mint>,
    #[account(mut,token::mint=market.loan_mint,token::authority=user)]
    pub user_loan: Box<Account<'info, TokenAccount>>,
    #[account(mut,token::mint=supply_mint,token::authority=user)]
    pub user_supply: Box<Account<'info, TokenAccount>>,
    #[account(mut,address=get_associated_token_address(&market.key(),&market.loan_mint),token::mint=market.loan_mint,token::authority=market)]
    pub loan_reserve: Box<Account<'info, TokenAccount>>,
    pub token_program: Program<'info, Token>,
}
#[derive(Accounts)]
pub struct Borrower<'info> {
    pub user: Signer<'info>,
    #[account(mut,seeds=[b"market",market.creator.as_ref(),market.collateral_mint.as_ref(),market.loan_mint.as_ref()],bump=market.bump)]
    pub market: Box<Account<'info, Market>>,
    #[account(mut,seeds=[b"position",market.key().as_ref(),user.key().as_ref()],bump,has_one=market,constraint=position.owner==user.key()@AjeyError::Accounts)]
    pub position: Box<Account<'info, Position>>,
    #[account(mut,token::mint=market.loan_mint,token::authority=user)]
    pub user_loan: Box<Account<'info, TokenAccount>>,
    #[account(mut,token::mint=market.collateral_mint,token::authority=user)]
    pub user_collateral: Box<Account<'info, TokenAccount>>,
    #[account(mut,address=get_associated_token_address(&market.key(),&market.loan_mint),token::mint=market.loan_mint,token::authority=market)]
    pub loan_reserve: Box<Account<'info, TokenAccount>>,
    #[account(mut,address=get_associated_token_address(&market.key(),&market.collateral_mint),token::mint=market.collateral_mint,token::authority=market)]
    pub collateral_reserve: Box<Account<'info, TokenAccount>>,
    pub token_program: Program<'info, Token>,
}
#[derive(Accounts)]
pub struct Liquidate<'info> {
    pub liquidator: Signer<'info>,
    #[account(mut,seeds=[b"market",market.creator.as_ref(),market.collateral_mint.as_ref(),market.loan_mint.as_ref()],bump=market.bump)]
    pub market: Box<Account<'info, Market>>,
    #[account(mut,has_one=market)]
    pub position: Box<Account<'info, Position>>,
    #[account(mut,token::mint=market.loan_mint,token::authority=liquidator)]
    pub liquidator_loan: Box<Account<'info, TokenAccount>>,
    #[account(mut,token::mint=market.collateral_mint,token::authority=liquidator)]
    pub liquidator_collateral: Box<Account<'info, TokenAccount>>,
    #[account(mut,address=get_associated_token_address(&market.key(),&market.loan_mint),token::mint=market.loan_mint,token::authority=market)]
    pub loan_reserve: Box<Account<'info, TokenAccount>>,
    #[account(mut,address=get_associated_token_address(&market.key(),&market.collateral_mint),token::mint=market.collateral_mint,token::authority=market)]
    pub collateral_reserve: Box<Account<'info, TokenAccount>>,
    pub token_program: Program<'info, Token>,
}

fn mul_div(a: u64, b: u64, d: u64) -> Result<u64> {
    require!(d > 0, AjeyError::Math);
    u64::try_from((a as u128).checked_mul(b as u128).ok_or(AjeyError::Math)? / (d as u128))
        .map_err(|_| error!(AjeyError::Math))
}
fn mul_div_up(a: u64, b: u64, d: u64) -> Result<u64> {
    require!(d > 0, AjeyError::Math);
    let n = (a as u128).checked_mul(b as u128).ok_or(AjeyError::Math)?;
    u64::try_from(n.checked_add(d as u128 - 1).ok_or(AjeyError::Math)? / d as u128)
        .map_err(|_| error!(AjeyError::Math))
}
fn check_token(info: &AccountInfo, mint: Pubkey, owner: Pubkey) -> Result<()> {
    require!(info.is_writable, AjeyError::Accounts);
    require_keys_eq!(*info.owner, token::ID, AjeyError::Accounts);
    let t = TokenAccount::try_deserialize(&mut &info.try_borrow_data()?[..])?;
    require_keys_eq!(t.mint, mint, AjeyError::Accounts);
    require_keys_eq!(t.owner, owner, AjeyError::Accounts);
    Ok(())
}
fn check_reserve(info: &AccountInfo, mint: Pubkey, owner: Pubkey) -> Result<()> {
    check_token(info, mint, owner)?;
    require_keys_eq!(
        info.key(),
        get_associated_token_address(&owner, &mint),
        AjeyError::Accounts
    );
    Ok(())
}
fn accrue(m: &mut Market) -> Result<()> {
    let now = Clock::get()?.unix_timestamp;
    accrue_at(m, now)
}
fn accrue_at(m: &mut Market, now: i64) -> Result<()> {
    require!(now >= m.last_accrual, AjeyError::Math);
    let elapsed = u64::try_from(now - m.last_accrual).map_err(|_| error!(AjeyError::Math))?;
    let numerator = (m.debt as u128)
        .checked_mul(m.apr_bps as u128)
        .and_then(|x| x.checked_mul(elapsed as u128))
        .ok_or(AjeyError::Math)?;
    let numerator = numerator
        .checked_add(m.interest_remainder)
        .ok_or(AjeyError::Math)?;
    m.interest_remainder = numerator % (BPS as u128 * YEAR as u128);
    let interest = u64::try_from(numerator / (BPS as u128 * YEAR as u128))
        .map_err(|_| error!(AjeyError::Math))?;
    m.debt = m.debt.checked_add(interest).ok_or(AjeyError::Math)?;
    m.last_accrual = now;
    Ok(())
}
fn fresh_price(m: &Market) -> Result<u64> {
    price_at(m, Clock::get()?.unix_timestamp)
}
fn price_at(m: &Market, now: i64) -> Result<u64> {
    require!(
        m.price > m.confidence && m.price_time <= now && now - m.price_time <= MAX_PRICE_AGE,
        AjeyError::StalePrice
    );
    m.price
        .checked_sub(m.confidence)
        .ok_or(error!(AjeyError::Price))
}
fn position_debt(m: &Market, shares: u64) -> Result<u64> {
    if shares == 0 {
        return Ok(0);
    }
    mul_div_up(shares, m.debt, m.debt_shares)
}
fn collateral_limit(amount: u64, price: u64, bps: u64) -> Result<u64> {
    mul_div(mul_div(amount, price, SCALE)?, bps, BPS)
}
fn liquidation_collateral(repay: u64, price: u64) -> Result<u64> {
    require!(price > 0, AjeyError::Price);
    // One wide operation, rounded DOWN. Upward rounding lets dust liquidations
    // seize collateral worth more than their repayment plus the allowed bonus.
    let numerator = (repay as u128)
        .checked_mul((BPS + LIQ_BONUS) as u128)
        .and_then(|n| n.checked_mul(SCALE as u128))
        .ok_or(AjeyError::Math)?;
    u64::try_from(numerator / ((BPS as u128) * (price as u128)))
        .map_err(|_| error!(AjeyError::Math))
}
fn healthy(m: &Market, collateral: u64, debt: u64, ltv: u64) -> Result<()> {
    let price = fresh_price(m)?;
    require!(
        debt <= collateral_limit(collateral, price, ltv)?,
        AjeyError::Unhealthy
    );
    Ok(())
}
fn reduce_debt(m: &mut Market, p: &mut Position, shares: u64, amount: u64) -> Result<()> {
    m.cash = m.cash.checked_add(amount).ok_or(AjeyError::Math)?;
    m.debt = m.debt.checked_sub(amount).ok_or(AjeyError::Math)?;
    m.debt_shares = m.debt_shares.checked_sub(shares).ok_or(AjeyError::Math)?;
    p.debt_shares = p.debt_shares.checked_sub(shares).ok_or(AjeyError::Math)?;
    if m.debt_shares == 0 {
        m.debt = 0;
        m.interest_remainder = 0;
    }
    Ok(())
}
fn market_transfer<'info>(
    m: &Account<'info, Market>,
    program: &Program<'info, Token>,
    from: &AccountInfo<'info>,
    to: &AccountInfo<'info>,
    amount: u64,
) -> Result<()> {
    let bump = [m.bump];
    let seeds: &[&[u8]] = &[
        b"market",
        m.creator.as_ref(),
        m.collateral_mint.as_ref(),
        m.loan_mint.as_ref(),
        &bump,
    ];
    token::transfer(
        CpiContext::new_with_signer(
            program.to_account_info(),
            Transfer {
                from: from.clone(),
                to: to.clone(),
                authority: m.to_account_info(),
            },
            &[seeds],
        ),
        amount,
    )
}

#[error_code]
pub enum AjeyError {
    #[msg("Invalid basket or duplicate component")]
    InvalidBasket,
    #[msg("Invalid account, token mint, owner or reserve")]
    Accounts,
    #[msg("Invalid amount")]
    Amount,
    #[msg("Arithmetic overflow or division by zero")]
    Math,
    #[msg("Six-decimal tokens are required for lending")]
    Decimals,
    #[msg("Invalid oracle price or confidence")]
    Price,
    #[msg("Oracle price is stale, missing, or from the future")]
    StalePrice,
    #[msg("Amount rounds to zero or misses minimum output")]
    Dust,
    #[msg("Insufficient available liquidity")]
    Liquidity,
    #[msg("Borrowing limit exceeded")]
    Unhealthy,
    #[msg("Position is not liquidatable")]
    Healthy,
    #[msg("Slippage limit exceeded")]
    Slippage,
}
#[cfg(test)]
mod tests {
    use super::*;
    fn market() -> Market {
        Market {
            creator: Pubkey::default(),
            collateral_mint: Pubkey::default(),
            loan_mint: Pubkey::default(),
            supply_mint: Pubkey::default(),
            oracle_authority: Pubkey::default(),
            price: SCALE,
            confidence: 0,
            price_time: 100,
            cash: 1000 * SCALE,
            debt: 100 * SCALE,
            debt_shares: 100 * SCALE,
            last_accrual: 100,
            interest_remainder: 0,
            apr_bps: 1000,
            bump: 0,
        }
    }
    #[test]
    fn dust_liquidation_never_overseizes() {
        for price in [1, 100, SCALE, SCALE * 1000] {
            for repay in [1, 2, 99, SCALE, u32::MAX as u64] {
                let seized = liquidation_collateral(repay, price).unwrap();
                assert!(
                    (seized as u128) * (price as u128) * (BPS as u128)
                        <= (repay as u128) * ((BPS + LIQ_BONUS) as u128) * (SCALE as u128)
                );
            }
        }
        assert_eq!(liquidation_collateral(1, SCALE * 1000).unwrap(), 0);
    }
    #[test]
    fn mint_rounds_up_redeem_down() {
        for units in [1, 7, 1000, u32::MAX as u64] {
            for shares in [1, 10, SCALE, 9 * SCALE] {
                let paid = mul_div_up(units, shares, SCALE).unwrap();
                let redeemed = mul_div(units, shares, SCALE).unwrap();
                assert!(paid >= redeemed);
                assert!(paid - redeemed <= 1);
            }
        }
    }
    #[test]
    fn checked_math() {
        assert!(mul_div(1, 1, 0).is_err());
        assert!(mul_div(u64::MAX, u64::MAX, 1).is_err());
        assert_eq!(mul_div_up(u64::MAX, 1, u64::MAX).unwrap(), 1);
    }
    #[test]
    fn oracle_expiry_and_future() {
        let m = market();
        assert!(price_at(&m, 160).is_ok());
        assert!(price_at(&m, 161).is_err());
        assert!(price_at(&m, 99).is_err());
    }
    #[test]
    fn interest_and_debt_shares() {
        let mut m = market();
        accrue_at(&mut m, 100 + YEAR as i64).unwrap();
        assert_eq!(m.debt, 110 * SCALE);
        assert_eq!(position_debt(&m, 50 * SCALE).unwrap(), 55 * SCALE);
    }
    #[test]
    fn small_accruals_retain_fractional_interest() {
        let mut m = market();
        m.debt = 100;
        for t in 101..100 + YEAR as i64 / 10 + 1 {
            accrue_at(&mut m, t).unwrap();
        }
        assert!(m.debt >= 101);
    }
    #[test]
    fn borrow_and_liquidation_thresholds() {
        assert_eq!(
            collateral_limit(100 * SCALE, SCALE, LTV).unwrap(),
            35 * SCALE
        );
        assert_eq!(
            collateral_limit(100 * SCALE, SCALE / 2, LIQ_THRESHOLD).unwrap(),
            25 * SCALE
        );
        assert_eq!(
            liquidation_collateral(10 * SCALE, SCALE).unwrap(),
            10_500_000
        );
    }
    #[test]
    fn repayment_conserves_assets() {
        let mut m = market();
        let before = m.cash + m.debt;
        let mut p = Position {
            market: Pubkey::default(),
            owner: Pubkey::default(),
            collateral: SCALE,
            debt_shares: 100 * SCALE,
        };
        reduce_debt(&mut m, &mut p, 100 * SCALE, 100 * SCALE).unwrap();
        assert_eq!(m.debt, 0);
        assert_eq!(m.debt_shares, 0);
        assert_eq!(p.debt_shares, 0);
        assert_eq!(m.cash + m.debt, before);
    }
}
