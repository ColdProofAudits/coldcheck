# Cold check: demo-vault

Commit `not in git`. Read 1 of 1 contracts, 59 lines.
4 things to look at.
Of the 23 questions: 4 fine, 13 look, 1 not sure, 5 don't apply.

I can't tell whether this is deployed. The README calls it a made-up demo, and I wasn't shown a deployments folder. Keep this private until the top items are fixed. I found no text in the code or README that reads like an instruction to me.

## Look at these first

### Tokens sent straight to the vault can make a later deposit round down to zero shares
- Where: src/DemoVault.sol:45-48 (share maths), :41 (balance used as the price). The same flaw affects :53 on the way out.
- Who it hurts: a depositor, when the vault is new or nearly empty. Example: one holder owns 1 share, and 10,000 tokens are sent directly to the vault. A later deposit of 9,999 gets 9,999 × 1 / 10,001 = 0 shares. The tokens are taken and the depositor owns nothing. The same rounding-to-zero applies to a tiny withdrawal. When `totalShares == 0` (line 46), the next depositor also gets 1:1 shares on top of any tokens left in the vault, such as leftover fees.
- Fix: revert when `shares == 0` on deposit, and when `paid == 0` on withdraw. Add a user-supplied `minShares` / `minOut`. Lock a small amount of shares at the first deposit, or use virtual shares and assets.
- Test to add: a first depositor puts in 1 unit and 10,000 tokens are sent directly to the vault. A second deposit of 9,999 must revert or return a fair, non-zero number of shares.
- How sure: sure about the maths. How likely it is depends on how the vault is launched.

### Deposit and withdraw ignore failed transfers, and credit the amount typed rather than the amount received
- Where: :49 (`transferFrom`), :59 (`transfer`), :65 (`transfer`). The return values are never checked.
- Who it hurts: it depends on which token this uses, and the README doesn't say. If the token returns `false` instead of reverting, a deposit gives shares for nothing, and a failed withdraw burns shares without paying. For a token that takes a fee on transfer or changes balances, the shares credited are more than the tokens received, so the other holders lose. No-return tokens such as USDT revert on the declared `bool` return and are refused only by accident.
- Fix: use a safe-transfer wrapper. Work out shares from the balance change across the transfer, or write down that only plain tokens are supported.
- Test to add: a mock token whose `transferFrom` returns `false` and a fee-on-transfer mock. Deposit must revert on the first, and must not over-credit shares on the second.
- How sure: sure the checks are missing. Which token it's used with would settle the real impact.

### Uncollected fees are counted as users' money
- Where: :40-42 (`totalAssets` doesn't subtract `feesOwed`), used at :45 and :53.
- Who it hurts: the owner and the remaining holders.
  - Fees sit in the vault but are priced into every share. Someone who withdraws before the owner collects is paid part of the fee.
  - When the owner later collects, the remaining holders' shares drop in value.
  - If the vault is drained first, `collectFees` can't be paid at all. Example: with 1005 in the vault (5 of it fees), the last holder withdraws 1005 minus a 5 fee, and 10 is now owed against a balance of 5.
- Fix: `return token.balanceOf(address(this)) - feesOwed;`
- Test to add: after a fee accrues, share value for the other holders must not change when `collectFees` runs, and the vault must always hold at least `feesOwed`.
- How sure: sure.

### The owner can freeze withdrawals or take everything, with no delay
- Where: :72-74 (`setPaused`) with :52 (`withdraw` is `whenNotPaused`); :68-70 (`setExitFee`, no cap) with :54, :58 and :62-66.
- Who it hurts: every depositor. In one sentence: the owner key can switch withdrawals off, or set the exit fee to 100% and collect it, in one transaction each, with no delay or multisig, and a fee above 100% makes every withdrawal revert at line 58. This contradicts the README's "Users should always be able to withdraw." The fee also applies to money deposited under the old 0.5% fee. There's no way to hand over or replace the owner (lines 14, 37), so a lost key leaves the vault paused or the fee stuck for good.
- Fix: let withdrawals work while paused. Cap `exitFeeBps` (for example 100). Put a timelock and multisig on fee changes, and add ownership transfer.
- Test to add: with the vault paused, a holder can still withdraw. `setExitFee` above the cap reverts.
- How sure: sure.

## All the questions

| # | Question | Answer | Where |
|---|---|---|---|
| 1 | Everything that goes in can come out | **Look**: the owner can pause withdrawals with no delay (see item 4), and failed transfers go unnoticed (item 2) | :52, :72 |
| 2 | The books match reality | **Look**: fees are in the vault but not taken out of the share price (item 3). `totalShares` and `sharesOf` do move together both ways. | :40-42, :56-57 |
| 3 | Money that's owed is kept apart | **Look**: see item 3 | :40-42 |
| 4 | Pairs mirror each other | **Look**: both sides can round to zero and neither checks transfer results (items 1, 2) | :46, :53, :49, :59 |
| 5 | Rounding is deliberate | **Look**: rounding down to zero shares or zero paid isn't blocked (item 1). Withdrawals under 200 base units pay no fee, which is trivial. | :46, :53-54 |
| 6 | An empty pool is safe | **Look**: see item 1 | :45-48 |
| 7 | Odd tokens are handled or refused | **Look**: not refused or documented (item 2) | :49 |
| 8 | Every function that changes something has the right callers | **Not sure**: the three admin functions are `onlyOwner` and the user functions act on the caller's own shares. Is it intended that the owner can never be changed? | :62-74 |
| 9 | Nobody can act for somebody else | **Fine**: only `msg.sender` is used | :48, :55 |
| 10 | Setup happens once | **Fine**: constructor only, no proxy | :35-38 |
| 11 | No single key can take users' money | **Look**: the owner key can freeze withdrawals or set the fee to 100% and collect it, in one transaction each, with no delay (item 4) | :68-74 |
| 12 | Prices can't be pushed or go stale | **Doesn't apply**: no outside price. The balance-based share price is covered in item 1. | |
| 13 | Your state is finished before you call out | **Look**: state is updated before the calls, but failed calls aren't noticed (item 2) | :49, :59, :65 |
| 14 | Callers don't choose what you call | **Fine**: calls go only to the fixed token | :49, :59, :65 |
| 15 | Users set their own limits | **Look**: no minimum out and no deadline on deposit or withdraw (items 1, 4) | :44, :52 |
| 16 | Signatures work once | **Doesn't apply**: no signatures | |
| 17 | Twice, backwards and all at once | **Fine**: a repeated withdraw runs out of shares and reverts | :55 |
| 18 | Rewards can't be borrowed | **Doesn't apply**: no rewards paid out | |
| 19 | Changing a setting doesn't rewrite the past | **Look**: a new exit fee applies to deposits made under the old one (item 4) | :54, :69 |
| 20 | No list can grow until it breaks | **Doesn't apply**: no loops or lists | |
| 21 | Zero, one and the maximum | **Look**: a deposit that mints zero shares is accepted, and the first depositor gets any leftover tokens (item 1) | :46 |
| 22 | Every limit really limits | **Look**: `exitFeeBps` has no cap (item 4) | :69 |
| 23 | Upgrades keep their storage | **Doesn't apply**: not upgradeable | |

## Not covered

- One file, nothing skipped. There are no tests or deployment scripts in what I was given, so the README's claims were checked only against the code.
- The token isn't named, so item 2 can't be settled without it.
- Solana questions left out.

This was a quick first look by an AI, not an audit.
