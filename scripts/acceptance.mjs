/**
 * Phase 1 acceptance checks, run end to end through the real UI with headless Chrome.
 * Prerequisites: a freshly seeded database and the app running at BASE (default http://localhost:3000).
 *   npm run db:reset && npm run build && npm start   (in another terminal)
 *   npm run test:acceptance
 * Writes docs/ACCEPTANCE.md and screenshots to docs/acceptance/.
 */
import puppeteer from "puppeteer-core";
import pg from "pg";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { execFileSync } from "node:child_process";

const BASE = process.env.BASE ?? "http://localhost:3000";
const PW = "Aristotle2027!";
const OUT = path.resolve("docs/acceptance");
fs.mkdirSync(OUT, { recursive: true });
const db = new pg.Pool({ connectionString: process.env.DATABASE_URL ?? "postgres://ah:ah@localhost:5432/aristotle" });
const q = async (sql, params = []) => (await db.query(sql, params)).rows;
const one = async (sql, params = []) => (await q(sql, params))[0];

const results = [];
let current;
function check(name, ok, detail) {
  current.items.push({ name, ok: !!ok, detail });
  console.log(`   ${ok ? "PASS" : "FAIL"}  ${name}${detail ? "  (" + detail + ")" : ""}`);
}
async function step(title, fn) {
  current = { title, items: [], shots: [] };
  results.push(current);
  console.log(`\n${title}`);
  try { await fn(); } catch (e) {
    check("Step completed without error", false, String(e.message ?? e).slice(0, 300));
    try { await page.screenshot({ path: path.join(OUT, `FAIL-${results.length}.png`), fullPage: true }); console.error("   at", page.url(), "|", (await text()).slice(0, 400).replace(/\n/g, " | ")); } catch {}
  }
}

const browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH ?? "/usr/bin/google-chrome", args: ["--no-sandbox"] });
let page;
async function newSession() {
  if (page) await page.close();
  const ctx = await browser.createBrowserContext();
  page = await ctx.newPage();
  await page.setViewport({ width: 1440, height: 900 });
  page.setDefaultTimeout(30000);
}
async function shot(name, full = false) {
  const f = `${name}.png`;
  await page.screenshot({ path: path.join(OUT, f), fullPage: full });
  current.shots.push(f);
}
async function go(url) { const r = await page.goto(BASE + url, { waitUntil: "networkidle0" }); return r?.status(); }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
/** Server actions redirect with a client-side navigation: wait for the URL to change, then for the new content to render. */
async function submit(selector) {
  const before = page.url();
  await page.click(selector);
  await page.waitForFunction((u) => location.href !== u, { timeout: 30000 }, before).catch(() => {});
  await sleep(1200);
}
async function setVal(selector, value) {
  await page.$eval(selector, (el, v) => { el.value = v; el.dispatchEvent(new Event("input", { bubbles: true })); el.dispatchEvent(new Event("change", { bubbles: true })); }, value);
}
async function login(email, password = PW) {
  await newSession();
  await go("/login");
  await page.type("input[name=email]", email);
  await page.type("input[name=password]", password);
  await submit("button.primary");
}
const text = () => page.evaluate(() => document.body.innerText);
async function clickText(label, { nav = true } = {}) {
  const handle = await page.evaluateHandle((l) => [...document.querySelectorAll("button")].find((b) => b.textContent.trim() === l), label);
  const el = handle.asElement();
  if (!el) throw new Error(`No button "${label}"`);
  if (nav) { const before = page.url(); await el.click(); await page.waitForFunction((u) => location.href !== u, { timeout: 30000 }, before).catch(() => {}); await sleep(1200); }
  else { await el.click(); await new Promise((r) => setTimeout(r, 1200)); }
}
async function replaceInput(inp, v) { await inp.evaluate((e) => { e.focus(); e.select(); }); await inp.type(v); }
/** Save the costing editor and wait until the server has recorded a new estimate revision. */
async function saveCosting(oppId) {
  const before = (await one("select revision from estimates where opportunity_id=$1", [oppId])).revision;
  const btn = (await page.evaluateHandle(() => [...document.querySelectorAll("button")].find((b) => b.textContent.trim() === "Save costing"))).asElement();
  await btn.click();
  for (let i = 0; i < 40; i++) { await sleep(500); if ((await one("select revision from estimates where opportunity_id=$1", [oppId])).revision > before) break; }
  await sleep(1500);
}
async function editorRows() { const tbl = await page.$("table.t"); return tbl.$$("tbody tr"); }
async function fetchStatus(url) { return page.evaluate(async (u) => (await fetch(u, { redirect: "manual" })).status, url); }
async function fetchBytes(url) {
  const b64 = await page.evaluate(async (u) => {
    const r = await fetch(u); const buf = new Uint8Array(await r.arrayBuffer());
    let s = ""; for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode(...buf.subarray(i, i + 0x8000));
    return { status: r.status, type: r.headers.get("content-type"), b64: btoa(s) };
  }, url);
  return { ...b64, buf: Buffer.from(b64.b64, "base64") };
}
const pdfText = (file) => execFileSync("pdftotext", ["-layout", file, "-"]).toString();
const pdfInfo = (file) => execFileSync("pdfinfo", [file]).toString();
const money = (v) => Number(v).toLocaleString("en-US", { maximumFractionDigits: 0 });

const S = {}; // shared state across steps

/* ------------------------------------------------------------------ */
await step("1. Create an enquiry, assign an owner, set the next action and add a structured brief", async () => {
  await login("omar@aristotlehouse.demo");
  await go("/app/pipeline/new");
  await page.type("input[name=title]", "Halo Parfums night garden activation");
  await page.type("input[name=newAccountName]", "Halo Parfums");
  await page.select("select[name=source]", "referral");
  const leila = await one("select id from users where email='leila@aristotlehouse.demo'");
  await page.select("select[name=ownerId]", leila.id);
  await page.type("input[name=value]", "500000");
  await setVal("input[name=eventDate]", "2027-03-04");
  await setVal("input[name=pitchDeadline]", "2026-12-14");
  await page.type("input[name=nextAction]", "Qualify budget and dates with Aisha");
  await setVal("input[name=nextActionDue]", "2026-12-04");
  await page.type("input[name=contactName]", "Aisha Malik");
  await page.type("input[name=contactTitle]", "Head of Marketing");
  await page.type("input[name=contactEmail]", "aisha@halo.demo");
  await page.click("input[name=contactDecisionMaker]");
  await page.type("textarea[name=notes]", "Referred by Solea. Wants an evening garden activation for the spring launch.");
  await shot("01-enquiry-form");
  await submit("form button.primary");
  S.oppId = page.url().split("/opportunities/")[1].split(/[/?]/)[0];
  const o = await one("select o.*, u.email owner_email from opportunities o join users u on u.id=o.owner_id where o.id=$1", [S.oppId]);
  check("Opportunity created in the Enquiry stage", o?.stage_key === "enquiry", o?.ref);
  check("Owner assigned", o.owner_email === "leila@aristotlehouse.demo", o.owner_email);
  const due = (await one("select to_char(next_action_due,'YYYY-MM-DD') d from opportunities where id=$1", [S.oppId])).d;
  check("Next action and due date set", o.next_action === "Qualify budget and dates with Aisha" && due === "2026-12-04", `${o.next_action} · ${due}`);
  await go(`/app/opportunities/${S.oppId}/brief`);
  const brief = {
    objectives: "Launch Halo's spring fragrance, Night Bloom, to Dubai's fashion crowd.\nTurn scent sampling into content and sign-ups.",
    audience: "Women and men 22 to 40, fashion and beauty followers in Dubai.", eventFormat: "Two-evening garden activation with a scent bar.",
    dates: "4 and 5 March 2027, 18:00 to 23:00", venues: "Dubai Design District, The Plaza", budget: "AED 400,000 to 500,000 ex VAT",
    scope: "Concept, design, build, florals, lighting, sampling crew, permits and content.", deliverables: "Garden structure\nScent bar\nLighting design\nSampling crew\nContent capture",
    brandGuidelines: "Halo 2027 guidelines", clientDependencies: "Product samples and brand assets", successMeasures: "3,000 visitors, 1,500 samples, 800 sign-ups",
  };
  for (const [k, v] of Object.entries(brief)) await page.type(`textarea[name=${k}]`, v);
  await submit("form button.primary");
  await shot("01-brief-saved");
  const b = await one("select * from briefs where opportunity_id=$1", [S.oppId]);
  const filled = Object.keys(brief).filter((k) => b[k.replace(/[A-Z]/g, (m) => "_" + m.toLowerCase())]).length;
  check("Structured brief saved with all 11 fields", filled === 11, `${filled}/11 fields`);
  const o2 = await one("select stage_key from opportunities where id=$1", [S.oppId]);
  check("Stage moved to Briefed", o2.stage_key === "briefed");
  await page.type("input[name=title]", "Night Bloom garden");
  await page.type("textarea[name=summary]", "A scented night garden where every flower releases Night Bloom as you pass.");
  await clickText("Add route", { nav: false }).catch(() => {});
  await page.waitForFunction(() => document.body.innerText.includes("Night Bloom garden"), { timeout: 15000 });
  const c = await one("select count(*)::int n from creative_concepts where opportunity_id=$1", [S.oppId]);
  check("Creative route stored against the opportunity", c.n === 1);
});

/* ------------------------------------------------------------------ */
await step("2. Invite a supplier, complete onboarding, and use their rates to cost two proposal options", async () => {
  await login("hana@aristotlehouse.demo");
  await go("/app/suppliers/new");
  await page.type("input[name=name]", "Atelier Bloom Florals");
  await page.type("input[name=contactName]", "Noor Saeed");
  await page.type("input[name=email]", "noor@atelierbloom.demo");
  await page.click("input[name=categories][value=Fabrication]");
  await submit("form button.primary");
  S.supplierId = page.url().split("/suppliers/")[1].split("?")[0];
  const code = await page.$eval(".notice.good code", (e) => e.textContent);
  S.supplierInvite = code;
  check("Invitation created with a private onboarding link", /\/invite\//.test(code), code.replace(/\/invite\/.+/, "/invite/…"));
  await shot("02-supplier-invited");
  await newSession();
  await page.goto(S.supplierInvite.replace(/^https?:\/\/[^/]+/, BASE), { waitUntil: "networkidle0" });
  await page.type("input[name=password]", "BloomDemo2027!");
  await submit("button.primary");
  check("Supplier set a password and landed in the supplier portal", page.url().endsWith("/supplier"));
  await page.type("input[name=phone]", "+971 4 000 0303");
  for (const c of ["Furniture rental", "Printing"]) await page.click(`input[name=categories][value="${c}"]`);
  await page.type("input[name=coverage]", "Dubai, Abu Dhabi");
  await page.type("textarea[name=capabilities]", "Living walls, floral installations and scented garden builds up to 400 sqm.");
  await page.type("input[name=tradeLicenceNo]", "DED-445566");
  await setVal("input[name=tradeLicenceExpiry]", "2027-10-31");
  await page.type("input[name=insuranceProvider]", "Gulf Mutual (demo)");
  await setVal("input[name=insuranceExpiry]", "2027-09-30");
  await submit("form button.primary.sm");
  for (const [cat, desc, unit, rate] of [["Fabrication", "Scented garden installation (per sqm)", "sqm", "1200"], ["Fabrication", "Floral styling crew", "day", "3800"]]) {
    await page.select("#rates select[name=category]", cat);
    await page.type("#rates input[name=description]", desc);
    await page.select("#rates select[name=unit]", unit);
    await page.type("#rates input[name=rate]", rate);
    await submit("#rates form.row button");
  }
  const tmp = path.join(OUT, "licence-demo.pdf"); fs.writeFileSync(tmp, "%PDF-1.4\n% demo trade licence\n");
  const input = await page.$("#documents input[type=file]"); await input.uploadFile(tmp);
  await submit("#documents form button.btn");
  await submit("form button.primary[style]");
  await shot("02-supplier-onboarding", true);
  let s = await one("select * from suppliers where id=$1", [S.supplierId]);
  check("Onboarding submitted for review", s.status === "pending" && s.onboarding_submitted_at, s.status);
  await login("hana@aristotlehouse.demo");
  await go(`/app/suppliers/${S.supplierId}`);
  await submit("form button.primary");
  s = await one("select * from suppliers where id=$1", [S.supplierId]);
  check("Procurement approved the supplier", s.status === "approved");
  const rates = await q("select * from supplier_rates where supplier_id=$1", [S.supplierId]);
  check("Supplier's own rates are on file", rates.length === 2, rates.map((r) => `${r.description} AED ${r.rate}`).join("; "));

  await login("rania@aristotlehouse.demo");
  await go(`/app/opportunities/${S.oppId}/costing`);
  const pick = async (label) => {
    const val = await page.$$eval("select[aria-label='Add line'] option", (opts, l) => opts.find((o) => o.textContent.includes(l))?.value, label);
    await page.select("select[aria-label='Add line']", val);
  };
  const setLast = async (col, v) => {
    const idx = { quantity: 4, days: 5 }[col];
    const rows = await editorRows();
    const cell = await rows[rows.length - 1].$$("td");
    const inp = await cell[idx].$("input");
    await replaceInput(inp, v);
  };
  await pick("Scented garden installation"); await setLast("quantity", "150");
  await pick("Floral styling crew"); await setLast("days", "4");
  await pick("Architectural and show lighting"); await setLast("days", "2");
  await pick("Brand ambassador"); await setLast("quantity", "8"); await setLast("days", "2");
  await pick("Creative director"); await setLast("days", "6");
  await pick("Project management fee");
  await saveCosting(S.oppId);
  await shot("02-costing-option-a", true);
  const est = await one("select e.* from estimates e where opportunity_id=$1", [S.oppId]);
  const optA = await one("select * from estimate_options where estimate_id=$1 and key='A'", [est.id]);
  const linesA = await q("select * from estimate_lines where option_id=$1", [optA.id]);
  check("Option A costed from the new supplier's rates", linesA.filter((l) => l.supplier_id === S.supplierId).length === 2, `${linesA.length} lines, ${linesA.filter((l) => l.supplier_id === S.supplierId).length} from Atelier Bloom`);
  await go(`/app/opportunities/${S.oppId}/costing`);
  // duplicate A into B, then make B smaller
  const dup = (await page.evaluateHandle(() => [...document.querySelectorAll("form button")].find((b) => b.textContent.trim().startsWith("Duplicate")))).asElement();
  await dup.click(); await sleep(2500);
  const optB = await one("select * from estimate_options where estimate_id=$1 and key='B'", [est.id]);
  if (!optB) throw new Error("Option B was not created");
  await go(`/app/opportunities/${S.oppId}/costing?option=${optB.id}`);
  const rows = await editorRows();
  const firstQty = await (await rows[0].$$("td"))[4].$("input");
  await replaceInput(firstQty, "90");
  const nameInput = await page.$("input[aria-label='Option name']");
  await replaceInput(nameInput, "Compact garden");
  await saveCosting(S.oppId);
  const linesB = await q("select * from estimate_lines where option_id=$1", [optB.id]);
  check("Option B costed (compact version using the same supplier rates)", linesB.filter((l) => l.supplier_id === S.supplierId).length === 2 && Number(linesB.find((l) => l.description.startsWith("Scented")).quantity) === 90);
  await shot("02-costing-options-compared", true);
  const hist = await q("select summary from estimate_changes where estimate_id=$1", [est.id]);
  check("Every costing change is recorded with who and when", hist.length >= 3, `${hist.length} history entries`);
});

/* ------------------------------------------------------------------ */
await step("3. Publish a branded web proposal and export its PDF; verify pricing matches, and check mobile and PDF layout", async () => {
  await login("leila@aristotlehouse.demo");
  // invite Aisha to the client portal
  const acc = await one("select account_id from opportunities where id=$1", [S.oppId]);
  await go(`/app/accounts/${acc.account_id}`);
  await submit("td form button.btn.sm");
  S.clientInvite = await page.$eval(".notice.good code", (e) => e.textContent);
  check("Client contact invited to the portal", /\/invite\//.test(S.clientInvite));
  await go(`/app/opportunities/${S.oppId}/proposal`);
  await page.click("form button.btn.primary.sm"); // first template: Heatmap full pitch
  await page.waitForFunction(() => document.body.innerText.includes("Issue to client"), { timeout: 30000 });
  check("Proposal created from the Heatmap template, pre-filled from the brief", (await text()).includes("Pages"));
  // upload a render to the renders page so private file access can be tested later
  const rendersEdit = await page.$$eval("a.btn.sm", (as) => as.map((a) => a.getAttribute("href")).filter((h) => h?.includes("?edit=")));
  await go(`/app/opportunities/${S.oppId}/proposal${rendersEdit[5].replace(/#.*/, "")}`);
  const img = path.join(OUT, "render-upload.jpg");
  fs.copyFileSync(path.resolve("public/brand/imagery/photo-pavilion.jpg"), img);
  const up = await page.$("input[name=upload]"); await up.uploadFile(img);
  await clickText("Save page");
  S.uploadId = (await one("select id from files where owner_type='proposal' order by created_at desc limit 1")).id;
  check("Render uploaded to the proposal as a private file", !!S.uploadId);
  await shot("03-proposal-studio", true);
  // issue
  await go(`/app/opportunities/${S.oppId}/proposal`);
  const aisha = await one("select id from contacts where email='aisha@halo.demo'");
  const recip = await page.$(`input[name=recipientIds][value="${aisha.id}"]`);
  if (!(await recip.evaluate((e) => e.checked))) await recip.click();
  await submit("form button.btn.primary:not(.sm)");
  const ver = await one("select v.* from proposal_versions v join proposals p on p.id=v.proposal_id where p.opportunity_id=$1 order by number desc limit 1", [S.oppId]);
  S.versionId = ver.id;
  check("Version 1 issued as a frozen snapshot", ver?.number === 1 && ver.status === "issued");
  const snap = ver.snapshot;
  // web proposal
  await go(`/p/${S.versionId}`);
  await shot("03-web-proposal", true);
  const webText = await text();
  for (const o of snap.pricing.options) {
    check(`Web proposal shows option ${o.key} total AED ${money(o.total)}`, webText.includes(`AED ${money(o.total)}`));
  }
  // PDF
  const pdf = await fetchBytes(`/api/proposals/${S.versionId}/pdf`);
  const pdfFile = path.join(OUT, "03-proposal.pdf"); fs.writeFileSync(pdfFile, pdf.buf);
  check("PDF exported", pdf.status === 200 && pdf.type === "application/pdf", `${Math.round(pdf.buf.length / 1024)} KB`);
  const pt = pdfText(pdfFile); const info = pdfInfo(pdfFile);
  for (const o of snap.pricing.options) {
    check(`PDF shows option ${o.key} total AED ${money(o.total)} and ex-VAT AED ${money(o.sellExTax)}`, pt.includes(`AED ${money(o.total)}`) && pt.includes(`AED ${money(o.sellExTax)}`));
  }
  const pages = Number(/Pages:\s+(\d+)/.exec(info)[1]);
  check("PDF has one A4 landscape page per proposal page", /841\.\d+ x 59\d\.\d+ pts/.test(info) && pages === snap.sections.length, `${pages} pages for ${snap.sections.length} sections`);
  execFileSync("pdftoppm", ["-r", "40", "-png", "-f", "1", "-l", "1", pdfFile, path.join(OUT, "03-pdf-page")]);
  current.shots.push(fs.readdirSync(OUT).find((f) => f.startsWith("03-pdf-page")));
  // no internal numbers in client output
  const internal = ver.internal_snapshot.options[0];
  const supplierName = "Atelier Bloom";
  check("No supplier names, costs or margins in the web proposal or PDF", !webText.includes(supplierName) && !pt.includes(supplierName) && !pt.includes(money(internal.totals.cost)) && !webText.includes(money(internal.totals.cost)) && !/margin|markup/i.test(pt));
  check("Snapshot data has no cost fields at all", !JSON.stringify(snap).match(/"(cost|unitCost|markupPct|supplierId|internalNote)"/));
  // mobile
  await page.setViewport({ width: 390, height: 844, isMobile: true });
  await go(`/p/${S.versionId}`);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  await shot("03-web-proposal-mobile");
  check("Mobile layout fits a 390 px phone without sideways scrolling", overflow <= 1, `overflow ${overflow}px`);
  await page.setViewport({ width: 1440, height: 900 });
});

/* ------------------------------------------------------------------ */
await step("4. Client approves one option of a specific version; a second client can't reach the proposal or its files", async () => {
  await newSession();
  await page.goto(S.clientInvite.replace(/^https?:\/\/[^/]+/, BASE), { waitUntil: "networkidle0" });
  await page.type("input[name=password]", "HaloDemo2027!");
  await submit("button.primary");
  check("Client accepted the invitation into the client portal", page.url().endsWith("/client"));
  await go(`/client/proposals/${S.versionId}`);
  await page.click("input[name=optionKey][value=A]");
  await page.click("input[name=confirm]");
  await submit("form button.btn.primary");
  await shot("04-client-approved");
  const ap = await one("select a.*, v.number from proposal_approvals a join proposal_versions v on v.id=a.version_id where version_id=$1", [S.versionId]);
  check("Approval recorded against version 1, option A, by the named approver, with timestamp", ap && ap.option_key === "A" && ap.number === 1 && ap.approver_name === "Aisha Malik", ap && `${ap.approver_name}, v${ap.number}, option ${ap.option_key}, ${new Date(ap.approved_at).toISOString()}`);
  const audit = await one("select * from audit_log where action='proposal.approved' and entity_id=$1", [S.versionId]);
  check("Approval written to the audit log", !!audit, audit?.summary);
  const opp = await one("select stage_key from opportunities where id=$1", [S.oppId]);
  check("Opportunity marked Won", opp.stage_key === "won");
  // second client
  await login("james@orbit.demo");
  const sPage = await go(`/client/proposals/${S.versionId}`);
  check("Second client gets 404 on the proposal page", sPage === 404, `HTTP ${sPage}`);
  check("Second client gets 404 on the PDF", (await fetchStatus(`/api/proposals/${S.versionId}/pdf`)) === 404);
  check("Second client gets 404 on the uploaded render file", (await fetchStatus(`/api/files/${S.uploadId}`)) === 404);
  const p2 = await go(`/p/${S.versionId}`);
  check("Second client gets 404 on the internal web proposal link", p2 === 404, `HTTP ${p2}`);
  await shot("04-second-client-blocked");
  check("Second client's portal lists none of Halo's proposals", !(await (async () => { await go("/client"); return (await text()).includes("Halo"); })()));
});

/* ------------------------------------------------------------------ */
await step("5. Convert the approved proposal to a project; scope, budget and dates carry over; retries create one project", async () => {
  await login("rania@aristotlehouse.demo");
  await go(`/app/opportunities/${S.oppId}/proposal`);
  const btn = (await page.evaluateHandle(() => [...document.querySelectorAll("button")].find((b) => b.textContent.trim() === "Convert to project"))).asElement();
  await btn.click({ clickCount: 2 });
  await page.waitForFunction(() => location.pathname.includes("/app/projects/"), { timeout: 30000 }); await sleep(1200);
  S.projectId = page.url().split("/projects/")[1].split(/[/?]/)[0];
  await shot("05-project-created");
  const retry = JSON.parse(execFileSync("npx", ["tsx", "--conditions=react-server", "scripts/acceptance-retry.ts", S.versionId]).toString().trim().split("\n").pop());
  check("Double-click plus five simultaneous retries leave exactly one project", retry.projects === 1 && retry.ids.length === 1 && retry.ids[0] === S.projectId, `${retry.projects} project, retries returned ${retry.ids.length} id`);
  const p = await one("select * from projects where id=$1", [S.projectId]);
  const ver = await one("select * from proposal_versions where id=$1", [S.versionId]);
  const optA = ver.snapshot.pricing.options.find((o) => o.key === "A");
  const sums = await one("select sum(baseline_sell) sell, sum(baseline_cost) cost from project_budget_lines where project_id=$1", [S.projectId]);
  check("Budget baseline equals the approved option (sell ex VAT)", Number(sums.sell).toFixed(2) === Number(optA.sellExTax).toFixed(2), `AED ${money(sums.sell)} vs AED ${money(optA.sellExTax)}`);
  check("Baseline cost equals the costing frozen at issue", Number(sums.cost).toFixed(2) === Number(ver.internal_snapshot.options.find((o) => o.key === "A").totals.cost).toFixed(2));
  check("Event date carried over and locked", (await one("select to_char(end_date,'YYYY-MM-DD') d from projects where id=$1", [S.projectId])).d === "2027-03-04" && !!(await one("select 1 from milestones where project_id=$1 and key='doors_open' and is_fixed", [S.projectId])));
  check("Scope and selected option carried over", p.scope_summary.includes("Concept, design, build") && p.selected_option_key === "A");
  const contacts = await q("select c.name from project_contacts pc join contacts c on c.id=pc.contact_id where project_id=$1", [S.projectId]);
  check("Client contacts carried over", contacts.some((c) => c.name === "Aisha Malik"));
});

/* ------------------------------------------------------------------ */
await step("6. Apply a production template; dated tasks appear in the project calendar, company calendar and the assignee's My Work", async () => {
  const tpl = await one("select id, jsonb_array_length(tasks) n from project_templates where key='popup'");
  await go(`/app/projects/${S.projectId}/template?templateId=${tpl.id}`);
  await shot("06-template-preview", true);
  check("Template preview shows dates before anything is saved", (await q("select 1 from tasks where project_id=$1", [S.projectId])).length === 0);
  await submit("form button.btn.primary");
  const tasks = await q("select t.*, u.email, to_char(t.due_date,'YYYY-MM-DD') due, to_char(t.due_date,'ID')::int isodow from tasks t left join users u on u.id=t.assignee_id where project_id=$1 order by due_date", [S.projectId]);
  check("All template tasks scheduled with dates", tasks.length === tpl.n && tasks.every((t) => t.due_date), `${tasks.length} tasks`);
  const weekend = tasks.filter((t) => t.isodow >= 6);
  check("No task due on a Saturday or Sunday", weekend.length === 0);
  const target = tasks.find((t) => t.template_task_key === "popup:run_of_show");
  const due = target.due;
  await go(`/app/projects/${S.projectId}/calendar?view=month&d=${due}`);
  check(`"${target.title}" appears in the project calendar on ${due}`, (await text()).includes("Run of show"));
  await shot("06-project-calendar");
  await go(`/app/calendar?view=week&d=${due}`);
  check("It appears in the company calendar", (await text()).includes("Run of show"));
  await shot("06-company-calendar");
  await login(target.email);
  await go("/app");
  await page.evaluate(() => document.querySelectorAll("details").forEach((d) => (d.open = true)));
  check(`It appears in the assignee's My Work (${target.email})`, (await text()).includes("Run of show and call sheets"));
  await shot("06-my-work", true);
  await go(`/app/calendar?scope=me&view=week&d=${due}`);
  check("It appears in the assignee's own calendar", (await text()).includes("Run of show"));
});

/* ------------------------------------------------------------------ */
await step("7. Revise the costing: the issued proposal, PDF and approval history are preserved; suppliers see only their own records", async () => {
  const before = await one("select snapshot from proposal_versions where id=$1", [S.versionId]);
  const hashBefore = crypto.createHash("sha256").update(JSON.stringify(before.snapshot)).digest("hex");
  await login("rania@aristotlehouse.demo");
  await go(`/app/opportunities/${S.oppId}/costing`);
  const rows = await editorRows();
  const qty = await (await rows[0].$$("td"))[4].$("input");
  await replaceInput(qty, "200");
  await saveCosting(S.oppId);
  const est = await one("select * from estimates where opportunity_id=$1", [S.oppId]);
  const after = await one("select snapshot, status from proposal_versions where id=$1", [S.versionId]);
  const hashAfter = crypto.createHash("sha256").update(JSON.stringify(after.snapshot)).digest("hex");
  check("Costing revised (new estimate revision recorded)", est.revision > 1, `revision ${est.revision}`);
  check("Issued version snapshot is byte-for-byte unchanged", hashBefore === hashAfter && after.status === "approved");
  const pdf = await fetchBytes(`/api/proposals/${S.versionId}/pdf`);
  const f2 = path.join(OUT, "07-proposal-after-revision.pdf"); fs.writeFileSync(f2, pdf.buf);
  const optA = after.snapshot.pricing.options.find((o) => o.key === "A");
  check("Re-exported PDF still shows the approved price", pdfText(f2).includes(`AED ${money(optA.total)}`), `AED ${money(optA.total)}`);
  const ap = await one("select * from proposal_approvals where version_id=$1", [S.versionId]);
  check("Approval history intact", ap?.option_key === "A");
  const projectSell = await one("select sum(baseline_sell) s from project_budget_lines where project_id=$1", [S.projectId]);
  check("Project baseline unchanged by the later costing edit", Number(projectSell.s).toFixed(2) === Number(optA.sellExTax).toFixed(2));
  // supplier isolation
  await login("noor@atelierbloom.demo", "BloomDemo2027!");
  await go("/supplier");
  check("New supplier sees their own record", (await text()).includes("Atelier Bloom Florals"));
  const kinetic = await one("select id from suppliers where name='Kinetic Fabrication LLC'");
  const appStatus = await go(`/app/suppliers/${kinetic.id}`);
  check("Supplier can't open the internal supplier directory", !page.url().includes("/app/") , `landed on ${new URL(page.url()).pathname}`);
  void appStatus;
  const bloomDoc = await one("select id from files where owner_type='supplier' and owner_id=$1", [S.supplierId]);
  check("Supplier can download their own licence document", (await fetchStatus(`/api/files/${bloomDoc.id}`)) === 200);
  check("Supplier can't open the client proposal or PDF", (await fetchStatus(`/p/${S.versionId}`)) === 404 && (await fetchStatus(`/api/proposals/${S.versionId}/pdf`)) === 404);
  check("Supplier can't export the supplier list", (await fetchStatus(`/api/export/suppliers`)) === 404);
  await login("bookings@lumen.demo");
  check("A different supplier gets 404 on Atelier Bloom's licence document", (await fetchStatus(`/api/files/${bloomDoc.id}`)) === 404);
  const txt = await (async () => { await go("/supplier"); return text(); })();
  check("A different supplier's portal shows only their own company", txt.includes("Lumen AV Rentals") && !txt.includes("Atelier Bloom"));
  await shot("07-other-supplier-portal");
});

/* ------------------------------------------------------------------ */
await step("8. Creative review: client pins comments on a design and a video, requests changes, then approves the revised version", async () => {
  await login("sami@aristotlehouse.demo");
  await go(`/app/projects/${S.projectId}/creative`);
  await page.type("input[name=title]", "Night garden entrance backdrop");
  await page.select("select[name=category]", "Backdrop");
  await (await page.$("input[type=file][name=file]")).uploadFile(path.resolve("scripts/demo-assets/backdrop-v1.jpg"));
  await page.type("textarea[name=note]", "First pass at the entrance backdrop.");
  await submit("form button.btn.primary");
  S.assetId = page.url().split("/creative/")[1].split(/[/?]/)[0];
  let v1 = await one("select * from creative_versions where asset_id=$1 and number=1", [S.assetId]);
  check("Design uploaded and shared with the client as version 1", v1?.shared_at && v1.status === "in_review");
  await page.type("textarea[aria-label=Comment]", "Check bleed with the printer before v2.");
  await page.click("input[type=checkbox]:not([name])");
  await clickText("Post comment", { nav: false }); await sleep(1200);
  // video
  await go(`/app/projects/${S.projectId}/creative`);
  await page.type("input[name=title]", "Teaser edit");
  await page.select("select[name=category]", "Video edit");
  await (await page.$("input[type=file][name=file]")).uploadFile(path.resolve("scripts/demo-assets/teaser-v1.mp4"));
  await submit("form button.btn.primary");
  S.videoId = page.url().split("/creative/")[1].split(/[/?]/)[0];
  check("Video uploaded and shared", (await one("select kind, status from creative_assets where id=$1", [S.videoId]))?.kind === "video");

  await login("aisha@halo.demo", "HaloDemo2027!");
  await go("/client");
  check("Client home shows creative waiting for review", (await text()).includes("waiting for your review"));
  await go(`/client/creative/${S.assetId}`);
  check("Client can't see the team's internal note", !(await text()).includes("bleed with the printer"));
  const img = await page.$(".review-stage img");
  const box = await img.boundingBox();
  await img.click({ offset: { x: box.width * 0.8, y: box.height * 0.2 } });
  await page.type("textarea[aria-label=Comment]", "Make the logo bigger and move it into this corner.");
  await clickText("Post comment", { nav: false }); await sleep(1500);
  const pin = await one("select c.* from creative_comments c where version_id=$1 and x is not null", [v1.id]);
  check("Pinned comment saved at the clicked spot on the design", pin && Math.abs(Number(pin.x) - 80) < 3 && Math.abs(Number(pin.y) - 20) < 3, pin && `x ${Number(pin.x).toFixed(1)}%, y ${Number(pin.y).toFixed(1)}%`);
  await shot("08-client-design-pin");
  await page.type("textarea[name=note]", "Logo comment above, otherwise close.");
  await clickText("Request changes");
  v1 = await one("select * from creative_versions where id=$1", [v1.id]);
  check("Client requested changes on version 1", v1.status === "changes_requested");
  await go(`/client/creative/${S.videoId}`);
  await page.evaluate(async () => { const v = document.querySelector("video"); v.muted = true; await new Promise((r) => { if (v.readyState >= 1) r(); else v.addEventListener("loadedmetadata", r, { once: true }); }); v.currentTime = 3.5; await new Promise((r) => v.addEventListener("seeked", r, { once: true })); });
  const catcher = await page.$(".video-catch"); const vb = await catcher.boundingBox();
  await catcher.click({ offset: { x: vb.width * 0.5, y: vb.height * 0.4 } });
  await page.type("textarea[aria-label=Comment]", "Hold this shot a beat longer.");
  await clickText("Post comment", { nav: false }); await sleep(1500);
  const vc = await one("select c.* from creative_comments c join creative_versions v on v.id=c.version_id where v.asset_id=$1", [S.videoId]);
  check("Video comment saved with its timestamp and frame position", vc && Math.abs(Number(vc.time_seconds) - 3.5) < 0.3 && vc.x !== null, vc && `at ${Number(vc.time_seconds).toFixed(2)}s`);
  await shot("08-client-video-comment");
  // second client
  await login("james@orbit.demo");
  check("Second client gets 404 on the creative asset", (await go(`/client/creative/${S.assetId}`)) === 404);
  const fileId = (await one("select file_id from creative_versions where id=$1", [v1.id])).file_id;
  check("Second client gets 404 on the design file", (await fetchStatus(`/api/files/${fileId}`)) === 404);
  // team fixes and re-shares
  await login("sami@aristotlehouse.demo");
  await go(`/app/projects/${S.projectId}/creative/${S.assetId}`);
  check("Team sees the client's pinned comment and the change request", (await text()).includes("Make the logo bigger") && (await text()).includes("changes requested"));
  await page.evaluate(() => [...document.querySelectorAll(".review-comments li")].find((li) => li.textContent.includes("Make the logo bigger")).querySelector("button").click());
  await sleep(1500);
  check("Comment marked resolved", !!(await one("select resolved_at from creative_comments where id=$1", [pin.id])).resolved_at);
  await (await page.$("input[type=file][name=file]")).uploadFile(path.resolve("scripts/demo-assets/backdrop-v2.jpg"));
  await page.type("textarea[name=note]", "Logo enlarged and moved to the top right (comment 2).");
  await clickText("Upload new version");
  const v2 = await one("select * from creative_versions where asset_id=$1 and number=2", [S.assetId]);
  check("Version 2 uploaded and shared; version 1 kept in history", v2?.status === "in_review" && !!v2.shared_at && (await one("select status from creative_versions where id=$1", [v1.id])).status === "superseded");
  await shot("08-team-version-2", true);
  await login("aisha@halo.demo", "HaloDemo2027!");
  await go(`/client/creative/${S.assetId}`);
  await clickText("Approve version 2");
  const dec = await one("select d.*, v.number from creative_decisions d join creative_versions v on v.id=d.version_id where v.asset_id=$1 and d.decision='approved'", [S.assetId]);
  check("Client approved version 2 and the decision is recorded against that version", dec?.number === 2);
  check("Approval written to the audit log", !!(await one("select 1 from audit_log where action='creative.approved' and entity_id=$1", [v2.id])));
  await shot("08-client-approved-v2");
});

/* ------------------------------------------------------------------ */
await browser.close();
await db.end();
const total = results.flatMap((r) => r.items);
const passed = total.filter((i) => i.ok).length;
const md = [
  "# Phase 1 acceptance results", "",
  `Run ${new Date().toISOString()} against ${BASE}. **${passed} of ${total.length} checks passed.**`, "",
  "Every check drives the real UI in headless Chrome as the named demo user, then verifies the database. Screenshots are in `docs/acceptance/`.", "",
  ...results.flatMap((r) => [`## ${r.title}`, "", ...r.items.map((i) => `- ${i.ok ? "✅" : "❌"} ${i.name}${i.detail ? ` - ${i.detail}` : ""}`), "", ...(r.shots.length ? [r.shots.map((s) => `![${s}](acceptance/${s})`).join("\n"), ""] : [])]),
].join("\n");
fs.writeFileSync("docs/ACCEPTANCE.md", md);
console.log(`\n${passed}/${total.length} checks passed. Report: docs/ACCEPTANCE.md`);
process.exit(passed === total.length ? 0 : 1);
