// Turns the AI's answer (COLD-CHECK.md) into a PDF, using the Chrome, Edge, Brave or Chromium you already have.
// Runs on your machine. The page it prints can't load anything from the internet.
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const asset = (name) => readFileSync(fileURLToPath(new URL(`./report/${name}`, import.meta.url)));
const data = (name, type) => `data:${type};base64,${asset(name).toString("base64")}`;
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** Code, bold and italics. Links keep their words, so nothing in the report can send a reader somewhere. */
function inline(text) {
  const kept = [], keep = (html) => `\u0000${kept.push(html) - 1}\u0000`;
  return esc(text.replace(/\u0000/g, "").replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/(`+)(.+?)\1/g, (_, _t, code) => keep(`<code>${esc(code.trim())}</code>`)))
    .replace(/\*\*(.+?)\*\*/g, "<b>$1</b>").replace(/(^|[\s(])\*([^\s*][^*]*)\*(?=[\s).,;:]|$)/g, "$1<i>$2</i>")
    .replace(/\u0000(\d+)\u0000/g, (_, i) => kept[i]);
}

const cells = (line) => line.trim().replace(/^\||\|$/g, "").split(/(?<!\\)\|/).map((c) => c.trim().replace(/\\\|/g, "|"));
const isTable = (lines, i) => /^\s*\|/.test(lines[i] ?? "") && /^\s*\|?[\s:|-]*-{2,}[\s:|-]*$/.test(lines[i + 1] ?? "");

/** Enough Markdown for a report: headings, lists, tables, code and paragraphs. */
export function markdown(text) {
  const lines = text.split("\n"), out = [];
  for (let i = 0; i < lines.length; ) {
    const line = lines[i], fence = line.match(/^\s*(`{3,}|~{3,})/);
    if (fence) { const code = []; for (i++; i < lines.length && !lines[i].trim().startsWith(fence[1]); i++) code.push(lines[i]); i++; out.push(`<pre>${esc(code.join("\n"))}</pre>`); continue; }
    if (!line.trim() || /^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) { i++; continue; }
    const head = line.match(/^#{1,6}\s+(.*)/);
    if (head) { out.push(`<h4>${inline(head[1])}</h4>`); i++; continue; }
    if (isTable(lines, i)) {
      const top = cells(line), rows = []; for (i += 2; /^\s*\|/.test(lines[i] ?? ""); i++) rows.push(cells(lines[i]));
      out.push(`<table><thead><tr>${top.map((c) => `<th>${inline(c)}</th>`).join("")}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${inline(c)}</td>`).join("")}</tr>`).join("")}</tbody></table>`); continue;
    }
    const item = /^\s*(?:[-*+]|\d+[.)])\s+/;
    if (item.test(line)) {
      const list = []; const ordered = /^\s*\d/.test(line);
      for (; i < lines.length && lines[i].trim() && !/^#/.test(lines[i]); i++) item.test(lines[i]) ? list.push(lines[i].replace(item, "")) : (list[list.length - 1] += ` ${lines[i].trim()}`);
      out.push(`<${ordered ? "ol" : "ul"}>${list.map((l) => `<li>${inline(l)}</li>`).join("")}</${ordered ? "ol" : "ul"}>`); continue;
    }
    const para = []; for (; i < lines.length && lines[i].trim() && !item.test(lines[i]) && !/^(#|\s*(```|~~~))/.test(lines[i]) && !isTable(lines, i); i++) para.push(lines[i].trim().replace(/^>\s?/, ""));
    out.push(`<p>${inline(para.join(" "))}</p>`);
  }
  return out.join("\n");
}

const FIELD = /^\s*(?:[-*+]\s+)?(?:\*\*|__)?(Where|Cause|Example|Who it hurts|Fix|Test to add|How sure)(?:\*\*|__)?\s*:\s*(?:\*\*|__)?\s*(.*)$/i;
const ANSWERS = [["Look", /^look/i], ["Not sure", /^not sure/i], ["Fine", /^fine/i], ["Doesn't apply", /^(doesn.?t apply|n\/?a|not applicable)/i]];
const answer = (text = "") => ANSWERS.find(([, re]) => re.test(text.replace(/^[^a-z]+/i, "")))?.[0];

/** Pull the report apart. AIs drift from the template, so anything not recognised is kept as it was written. */
export function parse(source) {
  let text = source.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n").trim();
  const wrapped = text.match(/^(`{3,})(?:markdown|md)?\n([\s\S]*?)\n\1\s*$/m); if (wrapped && /^#\s/m.test(wrapped[2]) && !/^#\s/m.test(text.slice(0, wrapped.index))) text = wrapped[2];
  const start = text.search(/^#\s+/m); if (start > 0) text = text.slice(start);
  const name = text.match(/^#\s+(?:cold check\s*[:\-]\s*)?(.+)$/im)?.[1].replace(/[*_`]/g, "").trim() || "Smart contracts";
  text = text.replace(/^#\s+.*\n?/, "").replace(/^.*this was a quick (?:first )?look by an ai, not an audit.*$/gim, "");
  // a "## " inside a code block isn't a heading
  const parts = [{ title: "", lines: [] }]; let fenced = false;
  for (const line of text.split("\n")) { if (/^\s*(```|~~~)/.test(line)) fenced = !fenced; const h = !fenced && line.match(/^##\s+(.*)/); h ? parts.push({ title: h[1].replace(/[*_`]/g, "").trim(), lines: [] }) : parts.at(-1).lines.push(line); }
  const intro = parts.shift().lines.join("\n"), r = { name, findings: [], smaller: "", questions: [], sections: [], intro: [] };
  r.commit = intro.match(/commit:?\s*`?([0-9a-f]{7,40})\b/i)?.[1] ?? null;
  r.read = intro.match(/read\s+(\d+)\s+of\s+(\d+)[^,.\n]*,\s*([\d,]+)\s+lines/i)?.slice(1) ?? null;
  r.intro = intro.split(/\n\s*\n/).map((p) => p.split("\n").filter((l) => l.trim() && !/^\W*(commit\b|not in git|read \d|of the \d+ questions|\d+ (things?|items?|problems?) to look at)/i.test(l.trim())).join("\n")).filter(Boolean).join("\n\n");
  for (const { title, lines } of parts) {
    const body = lines.join("\n");
    if (/look at (these|this)/i.test(title) && /^###\s/m.test(body)) {
      const [before, ...found] = body.split(/^###\s+/m); if (before.trim()) r.intro += `\n\n${before.trim()}`;
      for (const [n, chunk] of found.entries()) {
        const [head, ...rest] = chunk.split("\n"), f = { title: head.replace(/^\W*\d+[.):]\s*/, "").trim(), fields: [], rest: "" }; let blank = false, code = false, over = false;
        for (const line of rest) {
          const m = !code && line.match(FIELD);
          if (m) { f.fields.push([m[1][0].toUpperCase() + m[1].slice(1).toLowerCase(), m[2]]); blank = over = false; continue; }
          if (/^\s*(```|~~~)/.test(line)) code = !code; else if (!code && !line.trim()) { blank = true; continue; }
          if (blank && !code && !/^\s*(```|~~~|\s{2,}\S)/.test(line)) over = true;
          if (over || !f.fields.length) f.rest += `${blank ? "\n" : ""}${line}\n`; else f.fields.at(-1)[1] += `\n${line}`;
          blank = false;
        }
        if (n === found.length - 1 && /^\s*[-*]\s/m.test(f.rest)) { r.smaller = f.rest.replace(/^\s*[^\n]{0,60}:\s*\n/, ""); f.rest = ""; }
        r.findings.push(f);
      }
    } else if (/question/i.test(title) && /^\s*\|/m.test(body)) {
      const rows = body.split("\n"), at = rows.findIndex((_, i) => isTable(rows, i));
      for (let i = at + 2; at >= 0 && /^\s*\|/.test(rows[i] ?? ""); i++) { const [no, q, a, ...where] = cells(rows[i]); r.questions.push({ no, q, a: a ?? "", where: (where.join(" | ") || (answer(a) ? a : "")).replace(/^\W*(?:look|not sure|fine|doesn.?t apply|not applicable|n\/a)\b\W*(\w?)/i, (_, c) => c.toUpperCase()), kind: answer(a) }); }
      const after = rows.filter((l) => !/^\s*\|/.test(l)).join("\n").trim(); if (after) r.sections.push({ title: "Notes", body: after });
    } else if (body.trim()) r.sections.push({ title, body });
  }
  r.counts = ANSWERS.map(([label]) => [label, r.questions.filter((q) => q.kind === label).length]);
  return r;
}

const CSS = `
:root{--ink:#0a0d0f;--soft:#2f3a41;--quiet:#4c5a62;--rule:#bcc7cc;--faint:#e2e8ea;--ice:#e6ecee;--hot:#9c1708}
@page{size:A4;margin:16mm 15mm 17mm;@bottom-left{content:"Free cold check. Not an audit.";font:8.5pt Archivo,Helvetica,Arial,sans-serif;color:#4c5a62}@bottom-center{content:"coldproofaudits.com";font:8.5pt Archivo,Helvetica,Arial,sans-serif;color:#0a0d0f}@bottom-right{content:counter(page) " of " counter(pages);font:8.5pt Archivo,Helvetica,Arial,sans-serif;color:#4c5a62}}
@page full{margin:0;@bottom-left{content:none}@bottom-center{content:none}@bottom-right{content:none}}
*{box-sizing:border-box;margin:0;padding:0}
body{font:9.5pt/1.5 Archivo,"Helvetica Neue",Helvetica,Arial,sans-serif;color:var(--ink);-webkit-print-color-adjust:exact;print-color-adjust:exact;overflow-wrap:break-word}
a{color:inherit;text-decoration:none}
.full{page:full;position:relative;width:210mm;height:296.9mm;overflow:hidden;background:#c4ced4}
.full>img{position:absolute;left:0;top:0;width:100%}
.logo{position:absolute;left:15mm;top:15mm;height:7.6mm}
.tag{position:absolute;right:15mm;top:15.6mm;font-size:12pt;font-weight:550}
.name{font-weight:600;font-stretch:112%;letter-spacing:-.042em;line-height:1}
.foot{position:absolute;left:15mm;right:15mm;bottom:14mm}
.foot .row{display:grid;grid-template-columns:1fr 62mm;gap:8mm;align-items:end}
.foot .big{font-size:16pt;font-weight:600;font-stretch:108%;letter-spacing:-.03em;line-height:1.15}
.foot .small{margin-top:2mm;font-size:9pt;line-height:1.42;color:var(--soft)}
.facts{display:grid;grid-template-columns:repeat(3,auto) 1fr;gap:10mm;margin-top:8mm;padding-top:4mm;border-top:.3mm solid var(--ink);font-size:9pt}
.facts dt{color:var(--quiet)}.facts dd{font-weight:560}
h2{font-size:22pt;font-weight:600;font-stretch:108%;letter-spacing:-.034em;line-height:1.1;break-after:avoid;margin:0 0 5mm}
h2:not(.first){margin-top:12mm}
h3{font-size:12pt;font-weight:600;font-stretch:104%;letter-spacing:-.018em;line-height:1.3;break-after:avoid}
h4{font-size:9.5pt;font-weight:640;margin:3.4mm 0 .6mm;break-after:avoid}
p+p,ul+p,ol+p,p+ul,p+ol,pre+p,p+pre{margin-top:2mm}p{orphans:3;widows:3}
ul,ol{padding-left:4.6mm}li+li{margin-top:1.2mm}li::marker{color:var(--quiet)}
code,pre,.mono{font-family:"JetBrains Mono",ui-monospace,Menlo,Consolas,monospace;font-variant-ligatures:none}
code{font-size:.88em;background:#edf1f3;padding:.2mm .5mm;overflow-wrap:anywhere}
pre{font-size:7.8pt;line-height:1.5;background:var(--ink);color:#eef3f5;padding:3mm 3.6mm;white-space:pre-wrap;overflow-wrap:anywhere;margin-top:2mm}
.strip{display:grid;grid-template-columns:repeat(5,1fr);border-top:.35mm solid var(--ink);border-bottom:.2mm solid var(--rule);padding:3mm 0 3.4mm;margin-top:5mm}
.strip b{display:block;font-size:17pt;font-weight:600;line-height:1.2;font-variant-numeric:tabular-nums}.strip span{font-size:8.6pt;color:var(--quiet)}.strip .hot b{color:var(--hot)}
table{width:100%;border-collapse:collapse;font-size:8.8pt;line-height:1.42}th{text-align:left;font-weight:620;padding:0 3mm 1.6mm 0;border-bottom:.35mm solid var(--ink);vertical-align:bottom}td{padding:1.8mm 3mm 1.8mm 0;border-bottom:.2mm solid var(--faint);vertical-align:top}tr{break-inside:avoid}thead{display:table-header-group}
td:last-child,th:last-child{padding-right:0}.no{width:9mm;color:var(--quiet);font-variant-numeric:tabular-nums}.q{width:58mm}.a{width:24mm;white-space:nowrap}.a.look{color:var(--hot);font-weight:640}
.glance{margin-top:9mm}.glance td{font-size:9.4pt}
.find{border-top:.35mm solid var(--ink);padding-top:3mm;margin-top:8mm}.find .meta{display:flex;justify-content:space-between;gap:6mm;font-size:8.6pt;color:var(--quiet);margin-bottom:.8mm;break-after:avoid}
.find{break-inside:avoid}.fix{display:grid;grid-template-columns:repeat(auto-fit,minmax(60mm,1fr));gap:3mm 7mm;background:var(--ice);padding:3mm 4mm 3.6mm;margin-top:3.6mm}.fix h4{margin-top:0}.fix>div{min-width:0}
.ad{display:grid;grid-template-columns:1fr auto;gap:6mm;align-items:center;background:var(--ice);padding:4mm 5mm;margin-top:9mm;break-inside:avoid}.ad b{font-weight:620;font-size:10.4pt}.ad p{color:var(--soft);font-size:9pt;margin:.4mm 0 0}.btn{background:var(--ink);color:#fff;padding:2.4mm 4.4mm;font-weight:560;font-size:9.4pt;white-space:nowrap}
.end .body{position:absolute;left:0;right:0;top:134mm;bottom:0;background:#fff;padding:12mm 15mm 14mm}
.end h2{font-size:27pt;margin:0 0 4mm}.end .lead{font-size:11.4pt;line-height:1.48;max-width:150mm;color:var(--soft)}
.end table{margin-top:8mm;font-size:9.6pt}.end td:first-child,.end th:first-child{width:34mm;color:var(--quiet);font-weight:400}.end td:nth-child(2){width:52mm;color:var(--quiet)}.end td:last-child{font-weight:560}
.end .cta{display:flex;align-items:center;gap:6mm;margin-top:9mm;font-size:10.4pt;font-weight:560}.end .btn{font-size:12pt;padding:3.4mm 6mm}
.end .legal{position:absolute;left:15mm;right:15mm;bottom:11mm;font-size:8.2pt;line-height:1.42;color:var(--quiet)}`;

/** The whole report as one page of HTML with nothing outside it. */
export function html(source, { date = new Date() } = {}) {
  const r = parse(source), n = r.findings.length, day = date.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" }), site = "https://coldproofaudits.com";
  const size = Math.max(22, Math.min(50, 50 * 13 / Math.max(...r.name.split(/\s+/).map((w) => w.length), r.name.length / 2.2, 1)));
  const fact = (k, v) => `<div><dt>${k}</dt><dd>${v}</dd></div>`, flagged = r.counts[0][1], unread = !n && !r.questions.length;
  // never say a report is clean just because it couldn't be read
  const things = n ? `${n} thing${n === 1 ? "" : "s"} to look at` : flagged ? `${flagged} question${flagged === 1 ? "" : "s"} flagged` : unread ? "Notes inside" : "Nothing flagged";
  const field = ([k, v]) => `<div><h4>${esc(k)}</h4>${markdown(k === "Where" ? v : v.replace(/^\s*[a-z](?=[a-z]*(?:[\s,;:]|\.(?:\s|$)|-[a-z]|$))/, (c) => c.toUpperCase()))}</div>`;
  const finding = (f, i) => {
    const fix = f.fields.filter(([k]) => /^(fix|test to add)$/i.test(k)), sure = f.fields.find(([k, v]) => k === "How sure" && v.trim().length <= 60 && !v.includes("\n")), rest = f.fields.filter((x) => !fix.includes(x) && x !== sure);
    return `<section class="find"><p class="meta"><span>${String(i + 1).padStart(2, "0")}</span>${sure ? `<span>${inline(sure[1].trim().replace(/\.$/, "").replace(/^[a-z]/, (c) => c.toUpperCase()))}</span>` : ""}</p><h3>${inline(f.title)}</h3>${rest.map(field).join("")}${markdown(f.rest)}${fix.length ? `<div class="fix">${fix.map(field).join("")}</div>` : ""}</section>`;
  };
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none';img-src data:;font-src data:;style-src 'unsafe-inline'"><title>Cold check: ${esc(r.name)}</title><style>@font-face{font-family:Archivo;src:url(${data("archivo.woff2", "font/woff2")});font-weight:100 900;font-stretch:62% 125%}@font-face{font-family:"JetBrains Mono";src:url(${data("jetbrains.woff2", "font/woff2")});font-weight:100 800}${CSS}</style></head><body>
<section class="full"><img src="${data("cover.jpg", "image/jpeg")}" alt=""><img class="logo" style="width:auto;left:15mm;top:15mm" src="${data("logo.svg", "image/svg+xml")}" alt="Cold Proof"><p class="tag">Free cold check</p>
<div class="foot"><div class="row"><p class="name" style="font-size:${size.toFixed(1)}pt">${esc(r.name)}</p><div><p class="big">${things}</p><p class="small">A quick first look by the team's own AI, using Cold Proof's free tool. Not an audit.</p></div></div>
<dl class="facts">${fact("Date", day)}${fact("Commit", r.commit ? `<span class="mono">${r.commit.slice(0, 10)}</span>` : "Not given")}${r.read ? fact("Read", `${r.read[2]} lines in ${r.read[0]} file${r.read[0] === "1" ? "" : "s"}`) : ""}</dl></div></section>
<main><h2 class="first">Summary</h2>${r.intro.trim() ? markdown(r.intro) : `<p>${n ? "Start with the first one below. They're in order, worst first." : unread ? "" : "The AI didn't flag anything to look at first. That doesn't mean there's nothing there."}</p>`}
${r.questions.length ? `<div class="strip"><div class="${n ? "hot" : ""}"><b>${n}</b><span>To look at</span></div>${r.counts.map(([k, v]) => `<div><b>${v}</b><span>${k === "Look" ? "Questions flagged" : esc(k)}</span></div>`).join("")}</div>` : ""}
${n ? `<table class="glance"><thead><tr><th class="no">No.</th><th>Look at these first</th></tr></thead><tbody>${r.findings.map((f, i) => `<tr><td class="no">${String(i + 1).padStart(2, "0")}</td><td>${inline(f.title)}</td></tr>`).join("")}</tbody></table>` : ""}
<div class="ad"><div><b>Want someone to go deeper?</b><p>We attack your contracts in a sandbox and give you the smallest fix.</p></div><a class="btn" href="${site}">coldproofaudits.com</a></div>
${n ? `<h2 style="break-before:page;margin-top:0">In detail</h2>${r.findings.map(finding).join("")}` : ""}${r.smaller.trim() ? `<section class="find"><h3>Smaller things</h3><div style="margin-top:2mm">${markdown(r.smaller)}</div></section>` : ""}
${r.questions.length ? `<h2>All the questions</h2><table><thead><tr><th class="no">No.</th><th class="q">Question</th><th class="a">Answer</th><th>Where</th></tr></thead><tbody>${r.questions.map((q) => `<tr><td class="no">${esc(q.no)}</td><td class="q">${inline(q.q)}</td><td class="a${q.kind === "Look" ? " look" : ""}">${q.kind ? esc(q.kind) : inline(q.a)}</td><td>${inline(q.where)}</td></tr>`).join("")}</tbody></table>` : ""}
${r.sections.map((s) => `<h2>${inline(s.title)}</h2>${markdown(s.body)}`).join("")}</main>
<section class="full end" style="break-before:page"><img src="${data("end.jpg", "image/jpeg")}" alt="Find it before they do."><div class="body"><h2 class="first">That was the free one.</h2><p class="lead">One quick pass by one AI catches the ordinary mistakes. A full Cold Proof audit goes after the ones that empty the pool.</p>
<table><thead><tr><th></th><th>Cold check</th><th>Full audit</th></tr></thead><tbody><tr><td>What's read</td><td>Your contracts</td><td>Your contracts and the off-chain code around them</td></tr><tr><td>How</td><td>Your AI answers 23 questions</td><td>We attack your code in a sandbox and see what breaks</td></tr><tr><td>What you get</td><td>Things to look at</td><td>A working exploit test or the exact lines at fault, and the smallest fix</td></tr><tr><td>After you fix it</td><td>Run it again</td><td>We run the same attacks against your patch</td></tr></tbody></table>
<div class="cta"><a class="btn" href="${site}">Get a free quote</a><a href="${site}">coldproofaudits.com</a><a href="https://x.com/ColdProofAudits">@ColdProofAudits on X</a></div>
<p class="legal">The team ran this check with their own AI, using coldcheck, a free tool made by Cold Proof. It's a first look, not an audit. It won't catch everything, and Cold Proof hasn't reviewed this code.</p></div></section></body></html>`;
}

export function findBrowser() {
  const mac = ["Google Chrome", "Chromium", "Microsoft Edge", "Brave Browser"].flatMap((n) => ["/Applications", path.join(homedir(), "Applications")].map((d) => `${d}/${n}.app/Contents/MacOS/${n}`));
  const win = [process.env.PROGRAMFILES, process.env["PROGRAMFILES(X86)"], process.env.LOCALAPPDATA].filter(Boolean).flatMap((d) => ["Google/Chrome/Application/chrome.exe", "Microsoft/Edge/Application/msedge.exe", "BraveSoftware/Brave-Browser/Application/brave.exe"].map((p) => path.join(d, p)));
  const nix = (process.env.PATH ?? "").split(path.delimiter).filter(Boolean).flatMap((d) => ["google-chrome", "google-chrome-stable", "chromium", "chromium-browser", "microsoft-edge", "brave-browser"].map((n) => path.join(d, n)));
  return [process.env.CHROME_PATH, ...(process.platform === "darwin" ? mac : process.platform === "win32" ? win : []), ...nix].find((p) => p && existsSync(p)) ?? null;
}

/** Writes the PDF and returns its path. With no browser to print it, leaves a web page to print by hand instead. */
export function makePdf(source, out, browser = findBrowser()) {
  const page = html(source), web = out.replace(/\.pdf$/i, "") + ".html";
  if (!browser) { writeFileSync(web, page); return { path: web, pdf: false }; }
  const dir = mkdtempSync(path.join(tmpdir(), "coldcheck-pdf-")), file = path.join(dir, "report.html"), made = path.join(dir, "report.pdf");
  try {
    writeFileSync(file, page);
    const root = process.getuid?.() === 0 ? ["--no-sandbox"] : [];
    spawnSync(browser, ["--headless=new", "--disable-gpu", "--no-first-run", `--user-data-dir=${path.join(dir, "profile")}`, ...root, "--no-pdf-header-footer", `--print-to-pdf=${made}`, `file://${file}`], { stdio: "ignore", timeout: 60_000 });
    if (!existsSync(made)) { writeFileSync(web, page); return { path: web, pdf: false }; }
    writeFileSync(out, readFileSync(made));
    return { path: out, pdf: true };
  } finally { rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); }
}
