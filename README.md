<img src="banner.jpg" alt="A block of ice with the words cold check frozen inside it" width="100%">

# coldcheck

A free crypto audit tool for smart contract security. Quick cold check on your contracts, with any AI you like.

It works with ChatGPT, Claude, Gemini, Grok, or a model running on your own machine. You get a PDF report: the worst things first, each with a fix, and 23 questions about your code answered with the file and line.

[<img src="report.jpg" alt="Three pages of a cold check report: the cover, the summary and one of the problems in detail" width="100%">](example/COLD-CHECK.pdf)

That's a [real one](example/COLD-CHECK.pdf), run on [a demo vault](example/src/DemoVault.sol) with mistakes planted in it.

For Solidity, Vyper and Solana smart contracts: DeFi, tokens, vaults, anything on-chain. No sign-up, and nothing gets sent to us.

## Run it with any AI

In the folder that holds your contracts:

```bash
npx github:ColdProofAudits/coldcheck --ai
```

That makes one file, `COLD-CHECK-PROMPT.md`, with the questions and your contracts in it. Attach it to a new chat with whichever AI you use, or paste it in.

Copy the reply into a file called `COLD-CHECK.md` in the same folder, then turn it into the PDF:

```bash
npx github:ColdProofAudits/coldcheck --pdf
```

- **Pick the strongest model you can.** Small ones work too. Stronger ones find more.
- **Big project?** The command tells you the size. If it's a lot, point it at one folder at a time: `npx github:ColdProofAudits/coldcheck contracts/vault --ai`
- **Code not public yet?** The prompt file has your source in it, so only give it to an AI you'd trust with that. Or use a local model and it never leaves your machine. Set its context length higher than the size the command gives you.
- **Keep the report private** until the top items are fixed. Don't commit it.

The PDF is made on your machine with the Chrome, Edge, Brave or Chromium you already have.

### In one line

If your AI has a command line, go straight from code to PDF. With Claude:

```bash
npx --yes github:ColdProofAudits/coldcheck --ai | claude -p | npx --yes github:ColdProofAudits/coldcheck - --pdf
```

Swap `claude -p` for whatever yours is.

### With a coding agent

An agent can open more of your files as it goes, so this usually gets the best answer. In Claude Code:

```
/plugin install coldcheck --marketplace ColdProofAudits/coldcheck
```

Then ask for a cold check, and it makes the PDF too. For any other agent that reads skills, copy [skills/cold-check](skills/cold-check) into its skills folder.

### By hand

[The 23 questions](skills/cold-check/CHECKLIST.md) are a plain checklist you can tick off yourself.

## Also in the box

| | What you get |
|---|---|
| [Repo check](#repo-check) | Is your repo ready for an auditor? |
| [Scope sheet](#scope-sheet) | One page to send auditors for a quote |
| [Elysium check](#moving-from-hyperevm-to-elysium) | Code that changes meaning when you move from HyperEVM |
| [SECURITY-TEMPLATE.md](SECURITY-TEMPLATE.md) | Tells people how to report a bug to you privately |

## Repo check

```bash
npx github:ColdProofAudits/coldcheck
```

An auditor's time is best spent on your code. This clears up everything else first: how to build it, who the owner is and which commit to look at.

```
vault  1 contract file, 15 lines of code

Safety
  fix   Someone can report a bug to you
        No SECURITY.md. Whoever finds a bug has nowhere private to send it. Copy SECURITY-TEMPLATE.md.
  ok    No secrets in the repo
Build
  fix   Compiler version pinned
        1 file allows a range (^0.8.20) and no config pins it, so the audited build may not be the one you ship.
...
6 of 15 ready. 6 to fix, 3 worth a look.
```

You need [Node](https://nodejs.org) 20 or newer. It never builds your code, runs it or sends it anywhere. There are no dependencies, just [coldcheck.mjs](coldcheck.mjs) and [report.mjs](report.mjs), so read them first if you like.

To run it in CI and fail when something says `fix`:

```yaml
- run: npx --yes github:ColdProofAudits/coldcheck --strict
```

## Scope sheet

```bash
npx github:ColdProofAudits/coldcheck --scope > AUDIT-SCOPE.md
```

The commit, every contract with its real line count, and every restricted Solidity function with who's allowed to call it. Fill in the blanks and send it to whoever you want a quote from. It works for any auditor, not just us.

The [audit-prep](skills/audit-prep/SKILL.md) skill fills most of it in for you.

## Moving from HyperEVM to Elysium

```bash
npx github:ColdProofAudits/coldcheck --elysium
```

Lists the lines that compile fine on Elysium but mean something different there: CoreWriter, `block.number`, the WHYPE address and a few more. [ELYSIUM.md](ELYSIUM.md) explains each one and shows how to check it yourself.

## Then get the full audit

The cold check is a quick first look by an AI. It clears the ordinary mistakes out of the way, but it won't catch everything, so check what it says before you act on it.

Before your contracts hold real money, get a full audit. That's [what we do](https://coldproofaudits.com).

Got a wrong answer? Open an issue with the line, but never post a bug in a live contract. Tell that team privately.

---

Made by [Cold Proof](https://coldproofaudits.com). We audit smart contracts. [@ColdProofAudits](https://x.com/ColdProofAudits)

Fonts in the report: Archivo and JetBrains Mono, under the [Open Font License](report/OFL.txt).
