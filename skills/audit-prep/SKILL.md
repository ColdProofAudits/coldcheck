---
name: audit-prep
description: Get a smart contract repo ready to send to auditors. Runs coldcheck, fills in the scope sheet from the code and lists what only the team can answer. Use when someone is preparing for an audit, writing an audit scope or asking whether a repo is ready. Does not look for bugs.
---

# Audit prep

The goal is a repo and a one-page scope sheet that an auditor can start from without asking anything.

1. Run `coldcheck` from the folder that holds the contracts, then again with `--scope`. If the contracts will run on Elysium, run it with `--elysium` too.
2. Show the person what needs fixing. Offer to fix the paperwork: README, SECURITY.md (from `SECURITY-TEMPLATE.md`), a pinned compiler, a CI job that runs the tests. Ask before changing anything, and leave the contracts alone.
3. Save the scope sheet as `AUDIT-SCOPE.md` and fill in what the code shows: what it does, where the money sits, which oracles, bridges and outside contracts it trusts. Point to the file and line for each.
4. For each restricted function, say who can call it and what they could do with it. Whether that's a person, a multisig or a timelock is for the team to say, so ask.
5. Ask the team for the rest: known issues, accepted risks, live addresses, and what worries them most. Write their answers in their words.
6. Finish with the commit to freeze and anything still blank. Leave blanks blank. A guess in a scope sheet wastes an auditor's day.

If coldcheck points at a possible private key, say which file and line. Never repeat the key.

Keep everything on this machine unless the person tells you where to send it.
