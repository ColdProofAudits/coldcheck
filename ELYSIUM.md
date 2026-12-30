# Moving a contract from HyperEVM to Elysium

Same Solidity, same tools, but a few things don't mean what they meant on HyperEVM. These are the ones that compile fine and bite later.

Checked against the public mainnet RPCs on 30 December 2026. You can check each one yourself:

```bash
E=https://rpc.elysium.kinetiq.xyz
H=https://rpc.hyperliquid.xyz/evm
```

To find these in your own code, run `npx github:ColdProofAudits/coldcheck --elysium`.

## Talking to HyperCore

**CoreWriter isn't there.** `0x3333333333333333333333333333333333333333` has no code on Elysium. A normal Solidity call to it reverts. A low-level `.call` returns `true` and does nothing, so your contract thinks it placed an order.

```bash
cast code 0x3333333333333333333333333333333333333333 --rpc-url $E   # 0x
cast code 0x3333333333333333333333333333333333333333 --rpc-url $H   # real code
```

Elysium's own way of doing this is [EL1Write](https://elysium.kinetiq.xyz/docs/el1write), at different addresses with a different interface. It was testnet only when we checked.

**The read precompiles weren't live on mainnet when we checked.** A `staticcall` to `0x0807` (oracle price) and the others returned success with zero bytes. If you only look at the success flag, you go on with no price. Check both:

```solidity
(bool ok, bytes memory out) = PRICE.staticcall(abi.encode(index));
require(ok && out.length == 32, "no price");
```

They work on testnet through [EL1Read](https://elysium.kinetiq.xyz/docs/el1read), with rules HyperEVM doesn't have: a transaction declares its reads up front, and a price can be stale, so check its age. Start with their [production patterns](https://elysium.kinetiq.xyz/docs/el1read-best-practices).

## Addresses

**HYPE sent to `0x2222222222222222222222222222222222222222` doesn't reach HyperCore.** On HyperEVM that's the system contract that moves it over. On Elysium it's an address with no code, and the HYPE just sits there.

**WHYPE has moved.** `0x5555555555555555555555555555555555555555` is empty on Elysium. WHYPE is `0xbA876237B0F021A6c6D852d6c26E107997cC5E81`. Check anything you integrate against the [official list](https://elysium.kinetiq.xyz/docs/contract-addresses), because look-alike tokens exist.

**These are the same on both:** Multicall3, Permit2, CreateX and the usual CREATE2 deployer.

**A HyperEVM contract that messages yours shows up under a different address.** Elysium runs on Arbitrum's stack, which adds `0x1111000000000000000000000000000000001111` to the sender. Compare `msg.sender` with the shifted address, not the original. [How Arbitrum does it](https://docs.arbitrum.io/how-arbitrum-works/deep-dives/l1-to-l2-messaging).

## Blocks and time

**`block.number` is HyperEVM's block number, not Elysium's.** Elysium makes a block about every 100 ms and many of them share one `block.number`. Anything that counts blocks, or allows one action per block, runs on a different clock. For Elysium's own number:

```solidity
interface ArbSys { function arbBlockNumber() external view returns (uint256); }
uint256 n = ArbSys(address(100)).arbBlockNumber();
```

**Several blocks share one `block.timestamp`.** It counts whole seconds. "Has time passed since the last update?" can be no for several blocks in a row.

**`block.prevrandao` is always 1.** Don't draw a winner with it.

**`block.gaslimit` reads as 1,125,899,906,842,624.** The real block limit is 32 million, so don't size loops or batches from it.

## Chain ID

Elysium is 99901 and its testnet is 99801. HyperEVM is 999 and its testnet is 998. Look for a hardcoded 999 in your contracts, your signing code and your deploy scripts.

If you use viem, import `kinetiqElysium`. The one called `elysiumTestnet` is an older, unrelated chain with ID 1338.

## Before you launch

- Withdrawals to HyperEVM take [about 24 hours](https://elysium.kinetiq.xyz/docs/security-and-data-availability). If your product promises faster, someone has to front the money.
- There's one sequencer. Decide what your protocol does if it stops for an hour while prices move, especially for liquidations.
- Mainnet changes. EL1Read and EL1Write arrive in a network upgrade, so check again before you ship.

Something wrong or out of date? Open an issue and we'll fix it.
