# The cold check

23 questions to ask about your contracts before you pay anyone to. Tick them off yourself, or let your AI agent do it with the `cold-check` skill.

A tick means you looked at the code and can point to the line. "It should be fine" isn't a tick.

## Money in and out

- [ ] **1. Everything that goes in can come out.** Follow each token and native coin that enters. Can its owner always get it back, even if the contract is paused or someone else's transfer fails?
- [ ] **2. The books match reality.** For every total or record you store, find each function that should change it. Does each one, in both directions and in the same units?
- [ ] **3. Money that's owed is kept apart.** Are uncollected fees or promised rewards still counted as if they were free? Is enough set aside to pay them?
- [ ] **4. Pairs mirror each other.** Put deposit next to withdraw, mint next to burn, open next to close. Same checks, same units, same rounding rules?
- [ ] **5. Rounding is deliberate.** For each division, who gains the leftover and who loses it? Can anyone repeat it, or be rounded down to nothing?
- [ ] **6. An empty pool is safe.** With no deposits yet, or after the last person leaves, can someone skew the share price by sending tokens straight in?
- [ ] **7. Odd tokens are handled or refused.** Tokens that take a fee, change balances, use 6 decimals or return nothing. If you don't support them, what stops them?

## Who can do what

- [ ] **8. Every function that changes something has the right callers.** List them all. For each one: should anyone be able to call this?
- [ ] **9. Nobody can act for somebody else.** Where a caller passes in an address or an ID, does the code check it's theirs?
- [ ] **10. Setup happens once.** Can an initialiser be run twice, or by a stranger first? Is the implementation behind a proxy locked?
- [ ] **11. No single key can take users' money.** Write down the worst the owner key can do, in one sentence. Is there a delay or a multisig in front of it?

## The outside world

- [ ] **12. Prices can't be pushed or go stale.** Can one transaction move the price you read? Do you check its age, a zero answer and its decimals?
- [ ] **13. Your state is finished before you call out.** Balances and flags update before any outside call, and failed calls are noticed.
- [ ] **14. Callers don't choose what you call.** If a user can pass in an address or raw call data, can it reach a token your contract holds or has approval for?
- [ ] **15. Users set their own limits.** On anything where the rate can move, such as swaps and share prices: a minimum out and a deadline, both from the user and not worked out on the spot.
- [ ] **16. Signatures work once.** Each one is tied to a chain, a contract, a counter and an expiry. A bad signature can't count as the zero address.

## Time and order

- [ ] **17. Twice, backwards and all at once.** What happens if a function is called twice, before the one it depends on, or in the same block?
- [ ] **18. Rewards can't be borrowed.** Can someone join just before a payout and leave just after? Is what they've earned settled before their balance changes?
- [ ] **19. Changing a setting doesn't rewrite the past.** When a rate, fee or address changes, what happens to positions already open and rewards already earned?
- [ ] **20. No list can grow until it breaks.** Can users make a loop so long that nobody can finish it?

## Edges

- [ ] **21. Zero, one and the maximum.** Try each on every amount a user can type in. Try the first user and the last one too.
- [ ] **22. Every limit really limits.** For each cap, minimum and ratio, work out the number it checks. Does it measure what its name says?
- [ ] **23. Upgrades keep their storage.** Is the order of stored variables unchanged from the live version?

## If it's a Solana program, also ask

- [ ] **S1.** Is every account checked for its owner, its type and, where it matters, a signature?
- [ ] **S2.** Do accounts passed in together actually belong together (this vault, this mint, this user)?
- [ ] **S3.** Do PDA seeds include everything that makes the account unique, and is the bump the stored or canonical one?
- [ ] **S4.** Is the program you call into the one you meant?
- [ ] **S5.** Can a closed account be used again, or opened again with old data?
