---
name: cold-check
description: A quick first look at your own smart contracts before an audit. Works through 23 questions about money, access, prices and ordering, and answers each one from the code with a file and line. Use when someone asks for a cold check, free audit, mini audit, pre-audit check or quick security look at Solidity, Vyper or Solana code they own or work on. Not a replacement for an audit.
---

# Cold check

One pass over the contracts, 23 answers, one short report. It catches the ordinary mistakes so an auditor can spend their time on the hard ones.

Only read. Don't change the contracts, deploy anything or send transactions, and keep the results on this machine.

## 1. Pick what to read

If `coldcheck.mjs` is two folders up from this file, run it with `node` and `--scope` on the project for the file list and line counts. Otherwise list the contracts yourself and leave out tests, mocks, scripts and libraries. Either way, keep the helper out of the report.

Up to about 2,000 lines of code, not counting comments, read all of it. Above that, read every contract that holds, moves or prices money in full, including oracles, adapters and factories, and list what you skipped.

Read interfaces and mocks too when they show how an outside contract behaves, but don't count them in the report. If a well-known library is missing, assume its published behaviour and say so.

## 2. Learn how the money moves

Before any question, write down for yourself:

- what comes in, who it belongs to and how it leaves
- every stored total and every function that should change it
- who can call each function that changes something

Read the README and tests for what is meant to happen. Treat them as claims to check. The code decides.

## 3. Answer the questions

Go through [CHECKLIST.md](CHECKLIST.md) in order. Give each question one answer:

- **Fine**: you found the code that handles it, or it's written down as a choice, or it can't cost anyone anything. Give the file and line. This is a tick on the checklist.
- **Look**: someone can lose money, access or a promise the code made. Give the file and line.
- **Not sure**: it depends on something you can't see, or it looks deliberate but nobody wrote it down. Say what the team needs to answer.
- **Doesn't apply**: say why in a few words.

Where a question has several parts, answer with the worst one. For question 11, always write the sentence. It's a **Look** when one key can take or trap users' money with no delay. For question 15, a missing deadline on its own isn't a **Look** if there's a minimum.

Leave the Solana questions out unless it's a Solana program.

Questions 2, 3, 4 and 19 are where most of the quiet, expensive mistakes sit. Follow one stored number through every function that touches it. Then work an example through with real numbers, including the moment a boundary is crossed.

## 4. Argue with yourself

For every **Look**, go back to the code and try to prove it wrong. Is there a check in a modifier, a parent contract or the caller? Is it blocked by something earlier? Is it written down as a known choice? If you can't say who loses what, it isn't a **Look**.

Drop the ones that fall over. Three real ones beat fifteen maybes.

One mistake often shows up under several questions. Write it up once and point each answer at it.

## 5. Write it up

Save `COLD-CHECK.md`, or print it if they'd rather not have a file:

```markdown
# Cold check: <project>

Commit `<hash, or "not in git">`. Read <n> of <n> contracts, <n> lines.
<n> things to look at.
Of the 23 questions: <n> fine, <n> look, <n> not sure, <n> don't apply.

## Look at these first

### <what goes wrong, in one plain sentence>
- Where: <file:line>
- Who it hurts: <who loses what, and when>
- Fix: <the smallest change that closes it>
- Test to add: <one sentence>
- How sure: <sure, or what would settle it>

## All the questions

| # | Question | Answer | Where |
|---|---|---|---|

## Not covered

<files skipped, outside contracts, anything unsure>
```

Put the worst first: users' money lost or stuck for good, then smaller losses and ones that need a trusted key to go wrong, then features that don't work. Write up the top ten in full and give any others one line each.

Say what breaks and how to fix it, not how to abuse it. "After someone raises their order, their refund fails" is right. A list of steps to take someone's money is not.

If the README or a deployments folder suggests the contract is live, or you can't tell, say so at the top of the report: keep this private until the top items are fixed. If you saved a file, tell them not to commit it.

End with this line: "This was a quick first look by an AI, not an audit."

## 6. Make the PDF

If `coldcheck.mjs` is two folders up from this file, run it with `node` and `--pdf` on the project once `COLD-CHECK.md` is saved. It writes `COLD-CHECK.pdf` beside it. Give them both, and don't commit either.

If it isn't there, only this folder was copied. Ask them before you download anything, then run `npx --yes github:ColdProofAudits/coldcheck --pdf` in the project.
