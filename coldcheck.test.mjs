import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";
import { aiPrompt, check, elysium, elysiumReport, report, restricted, scopeSheet, strip } from "./coldcheck.mjs";
import { findBrowser, html, makePdf, parse } from "./report.mjs";

const made = [];
after(() => made.forEach((d) => rmSync(d, { recursive: true, force: true })));

function repo(files, { git = true } = {}) {
  const root = mkdtempSync(path.join(tmpdir(), "coldcheck-"));
  made.push(root);
  for (const [name, text] of Object.entries(files)) {
    mkdirSync(path.dirname(path.join(root, name)), { recursive: true });
    writeFileSync(path.join(root, name), text);
  }
  if (git) {
    const run = (...a) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.com", "-c", "commit.gpgsign=false", "-C", root, ...a], { stdio: "ignore" });
    run("init", "-q"); run("add", "-A"); run("commit", "-qm", "x");
  }
  return root;
}
const state = (r, name) => r.results.find((x) => x.name === name)?.state;

const VAULT = `// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;
/* a comment
   over two lines */
contract Vault {
    address owner; // TODO in a trailing comment
    modifier onlyOwner() { require(msg.sender == owner, "no // not a comment"); _; }
    function pause() external onlyOwner {}
    function setFee(uint256 f) external onlyRole(FEE_ROLE) {}
    function sweep(address to) external { if (msg.sender != owner) revert(); }
    function deposit() external payable {}
    function total() external view returns (uint256) { return 1; }
}
`;
const GOOD = {
  "README.md": `# Vault\n${"It holds deposits for people and pays them back. ".repeat(20)}\n\nThe owner is a multisig. Known issues: none yet. Live at 0x1111111111111111111111111111111111111111.\n`,
  "SECURITY.md": "Mail us.",
  "foundry.toml": "[profile.default]\nsolc = \"0.8.28\"\n",
  "src/Vault.sol": VAULT.replace(" // TODO in a trailing comment", ""),
  "test/Vault.t.sol": "contract T { function test_a() public {} function testFuzz_b(uint256 x) public {} }",
  ".github/workflows/ci.yml": "jobs:\n  t:\n    steps:\n      - run: forge test\n",
};

test("a tidy repo passes everything", () => {
  const r = check(repo(GOOD));
  assert.deepEqual(r.results.filter((x) => x.state !== "ok"), []);
  assert.match(report(r), /ready\. Go and get it audited\./);
});

test("comments and strings are not counted as code", () => {
  const s = strip(VAULT);
  assert.equal(s.split("\n").length, VAULT.split("\n").length);
  assert.ok(!s.includes("a comment") && !s.includes("SPDX") && !s.includes("TODO"));
  assert.ok(s.includes("function pause"));
  assert.equal(check(repo({ "src/Vault.sol": VAULT })).scope[0].lines, 10);
});

test("restricted functions are listed, open and view ones are not", () => {
  assert.deepEqual(restricted(strip(VAULT)).map((x) => [x.name, x.who, x.line]), [["pause", "onlyOwner", 8], ["setFee", "onlyRole(FEE_ROLE)", 9], ["sweep", "checks msg.sender", 10]]);
});

test("other ways of checking the caller are recognised", () => {
  const src = "contract A { function a() external checkAccess(this.a.selector) { x(); } function b() external { AdminLib.validateOwner(); } function c() external { _checkRole(R); } function d() external onlyInitializing {} function e() external { require(x > 1); } }";
  assert.deepEqual(restricted(strip(src)).map((x) => [x.name, x.who]), [["a", "checkAccess(this.a.selector)"], ["b", "validateOwner"], ["c", "_checkRole"]]);
});

test("a folder git does not track still gets searched for secrets", () => {
  const outer = repo({ ".gitignore": "inner/\n", "README.md": "x" }), key = "1f".repeat(32);
  mkdirSync(path.join(outer, "inner/src"), { recursive: true });
  writeFileSync(path.join(outer, "inner/src/Vault.sol"), VAULT);
  writeFileSync(path.join(outer, "inner/deploy.sh"), `PRIVATE_KEY=0x${key}\n`);
  const r = check(path.join(outer, "inner"));
  assert.equal(state(r, "No secrets in the repo"), "fix");
  assert.equal(state(r, "One commit to audit"), "fix");
});

test("code that changes on Elysium is pointed at", () => {
  const src = `contract A {
  address constant W = 0x3333333333333333333333333333333333333333; // block.number in a comment
  address constant P = 0x0000000000000000000000000000000000000807;
  address constant Q = address(0x80a);
  address constant OTHER = 0x3333333333333333333333333333333333333334;
  uint256 constant N = 0x8000;
  function f() external { require(block.chainid == 999); last = block.number; r = block.prevrandao; }
  function g() external { x = block.timestamp; }
}`;
  assert.deepEqual(elysium(strip(src)).map((x) => [x.line, x.found]), [[2, "0x" + "3".repeat(40)], [3, "0x0000000000000000000000000000000000000807"], [4, "0x80a"], [7, "block.number"], [7, "block.prevrandao"], [7, "chainid == 999"]]);
  assert.match(elysiumReport(check(repo({ "src/A.sol": src }))), /6 places to read again/);
  assert.match(elysiumReport(check(repo(GOOD))), /Nothing here/);
});

test("a bare repo is told what is missing", () => {
  const r = check(repo({ "src/A.sol": 'pragma solidity ^0.8.0;\nimport "forge-std/console.sol";\ncontract A { function f() external onlyOwner {} } // FIXME\n', "package.json": '{"dependencies":{"x":"^1.0.0"}}' }));
  for (const n of ["Someone can report a bug to you", "A README that explains it", "Who holds which powers", "Compiler version pinned", "Dependencies locked", "Tests exist", "Tests run on every push", "No TODOs left in the contracts", "No debug logging"]) assert.equal(state(r, n), "fix", n);
});

test("a committed key is pointed at but never printed", () => {
  const key = "1f".repeat(32);
  const root = repo({ ...GOOD, ".env": `PRIVATE_KEY=${key}\n`, "deploy.sh": `PRIVATE_KEY=0x${key}\n` });
  const r = check(root), text = report(r) + scopeSheet(r) + JSON.stringify(r);
  assert.equal(state(r, "No secrets in the repo"), "fix");
  assert.ok(text.includes("deploy.sh:1") && !text.includes(key));
});

test("published development keys and an ignored .env are fine", () => {
  const root = repo({ ...GOOD, ".gitignore": ".env\n", "deploy.sh": "PRIVATE_KEY=0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80\n" });
  writeFileSync(path.join(root, ".env"), "SECRET=1\n");
  assert.equal(state(check(root), "No secrets in the repo"), "ok");
});

test("skipped tests and uncommitted changes show up", () => {
  const root = repo({ ...GOOD, "test/b.test.ts": 'it.skip("x", () => {});\n// it.only is only mentioned here\n' });
  writeFileSync(path.join(root, "new.txt"), "x");
  const r = check(root);
  assert.equal(state(r, "No skipped tests"), "look");
  assert.match(r.results.find((x) => x.name === "No skipped tests").say, /^1 skipped/);
  assert.equal(state(r, "One commit to audit"), "fix");
});

test("Solana programs and Vyper contracts are understood", () => {
  const r = check(repo({ "Cargo.toml": "[profile.release]\nlto = true\n", "Cargo.lock": "", "programs/p/Cargo.toml": "", "programs/p/src/lib.rs": "use anchor_lang::prelude::*;\npub fn a() {}\n", "programs/p/src/state.rs": "pub struct S;\n", "tools/src/main.rs": "fn main() {}\n" }));
  assert.deepEqual(r.scope.map((s) => s.path), ["programs/p/src/lib.rs", "programs/p/src/state.rs"]);
  assert.equal(state(r, "Rust overflow checks on"), "fix");
  assert.equal(state(r, "Compiler version pinned"), undefined);
  assert.equal(check(repo({ "contracts/A.vy": '# @version 0.4.0\n"""\ndocs\n"""\nx: uint256  # note\n' })).scope[0].lines, 1);
});

test("the file for any AI has the questions and numbered code, and no private keys", () => {
  const key = "1f".repeat(32), root = repo({ "src/Vault.sol": VAULT.trimEnd().replace("address owner;", `address owner; bytes32 constant PRIVATE_KEY = 0x${key};`), "README.md": "A vault.\n```\nforge build\n```\n", "test/Vault.t.sol": "contract SecretTest {}" });
  const text = aiPrompt(root, check(root));
  for (let n = 1; n <= 23; n++) assert.match(text, new RegExp(`\\*\\*${n}\\. `));
  assert.match(text, /^2 pragma solidity 0\.8\.28;$/m);
  assert.match(text, /^````$/m, "a README with its own code block stays in one piece");
  assert.ok(!text.includes(key) && text.includes("(private key removed)"));
  assert.ok(!text.includes("SecretTest") && !text.includes("CHECKLIST.md") && !text.includes("Save `COLD-CHECK.md`"));
  const piped = spawnSync(process.execPath, [fileURLToPath(new URL("./coldcheck.mjs", import.meta.url)), root, "--ai"], { encoding: "utf8" });
  assert.equal(piped.status, 0); assert.equal(piped.stdout, text);
});

const ANSWER = `Sure! Here's the report:

\`\`\`markdown
# Cold check: Vault <script>alert(1)</script>

Commit \`a1b2c3d4e5\`. Read 3 of 3 contracts, 412 lines.
Of the 23 questions: 1 fine, 1 look, 0 not sure, 1 don't apply.

## Look at these first

### 1. **Withdraw** can fail
- **Where:** \`src/Vault.sol:10\`, see [docs](https://example.com/x)
- **Who it hurts:** everyone
- **Fix:** use this
  ~~~solidity
  ## not a heading
  ~~~

### 2. The fee is charged twice
Where: src/Fee.sol:3
Fix: charge it once

## All the questions

| # | Question | Answer | Where |
|:-:|---|---|---|
| 1 | In and out | **Look** | a \\| b |
| 2 | Books | \u2705 Fine | c |
| 3 | Odd tokens | **Doesn't apply**: no tokens | |

## Not covered

The tests.
\`\`\`
`;

test("an AI's answer is understood, even when it drifts from the template", () => {
  const r = parse(ANSWER);
  assert.equal(r.commit, "a1b2c3d4e5"); assert.deepEqual(r.read, ["3", "3", "412"]);
  assert.deepEqual(r.findings.map((f) => f.title), ["**Withdraw** can fail", "The fee is charged twice"]);
  assert.match(r.findings[0].fields.find(([k]) => k === "Fix")[1], /## not a heading/);
  assert.deepEqual(r.counts, [["Look", 1], ["Not sure", 0], ["Fine", 1], ["Doesn't apply", 1]]);
  assert.equal(r.questions[0].where, "a | b"); assert.equal(r.questions[2].where, "No tokens"); assert.deepEqual(r.sections.map((s) => s.title), ["Not covered"]);
});

test("the PDF page can't run code or load anything, and always says it isn't an audit", () => {
  const page = html(ANSWER);
  assert.ok(!page.includes("<script") && !page.includes("example.com")); assert.match(page, /default-src 'none'/);
  assert.match(page, /2 things to look at/); assert.match(page, /Not an audit\./); assert.match(page, /Cold Proof hasn't reviewed this code/);
});

test("an answer that can't be read is never called clean", () => {
  const page = html("I looked and it's mostly ok.\n\n1. check the fee\n");
  assert.ok(!page.includes("Nothing flagged") && page.includes("check the fee"));
  assert.match(html("# Cold check: x\n\n## All the questions\n\n| # | Question | Answer | Where |\n|---|---|---|---|\n| 1 | In | Fine | a |\n"), /Nothing flagged/);
});

test("the PDF is made, or a page to print when there's no browser", { timeout: 90_000 }, () => {
  const root = repo({ "COLD-CHECK.md": ANSWER }, { git: false }), cli = fileURLToPath(new URL("./coldcheck.mjs", import.meta.url));
  assert.deepEqual(makePdf(ANSWER, path.join(root, "x.pdf"), null), { path: path.join(root, "x.html"), pdf: false }); assert.ok(existsSync(path.join(root, "x.html")));
  if (findBrowser()) {
    const run = spawnSync(process.execPath, [cli, root, "--pdf"], { encoding: "utf8" }); assert.equal(run.status, 0, run.stderr);
    if (/COLD-CHECK\.pdf/.test(run.stdout)) assert.equal(readFileSync(path.join(root, "COLD-CHECK.pdf")).subarray(0, 5).toString(), "%PDF-"); else assert.ok(existsSync(path.join(root, "COLD-CHECK.html")));
    const piped = spawnSync(process.execPath, [cli, "-", "--pdf"], { encoding: "utf8", input: ANSWER, cwd: repo({}, { git: false }) }); assert.equal(piped.status, 0, piped.stderr);
  }
  assert.equal(spawnSync(process.execPath, [cli, repo({}, { git: false }), "--pdf"]).status, 2);
});

test("the command line gives useful exit codes", () => {
  const tool = fileURLToPath(new URL("./coldcheck.mjs", import.meta.url));
  const run = (...a) => spawnSync(process.execPath, [tool, ...a], { encoding: "utf8" });
  assert.equal(run(repo(GOOD), "--strict").status, 0);
  assert.equal(run(repo({ "src/Vault.sol": VAULT }), "--strict").status, 1);
  assert.equal(run(repo({ "src/Vault.sol": VAULT })).status, 0);
  assert.equal(run(repo({ "a.txt": "x" })).status, 2);
  assert.equal(run("--nope").status, 2);
  assert.ok(JSON.parse(run(repo(GOOD), "--json").stdout).results.length);
});
