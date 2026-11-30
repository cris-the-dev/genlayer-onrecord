// Asserts which OnRecord app controls appear per market state, time and bet, and that GEN amounts are exact
// (run: node app/check-actions.mjs app/index.html).
import { readFileSync } from "node:fs";
const html = readFileSync(process.argv[2], "utf8");
const js = html.match(/<script type="module">([\s\S]*?)<\/script>/)[1];
const body = js.slice(js.indexOf("function actions"), js.indexOf("async function show"));
const gl = readFileSync(new URL("./gl.js", import.meta.url), "utf8");
const pick = (name) => gl.slice(gl.indexOf(`export const ${name} =`), gl.indexOf("\n};\n", gl.indexOf(`export const ${name} =`)) + 3).replace("export ", "");
const { gen, toWei } = new Function(`${pick("gen")}\n${pick("toWei")}\nreturn { gen, toWei };`)();
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const line = (name) => js.match(new RegExp(`const ${name} = .*;`))[0];
const make = new Function("esc", "gen", "B", "short", "EXPLORER", "ctx", `let me = ctx.me; const view = ctx.view; const when = (t) => String(t); ${line("addr")} ${body}; return { actions, bets, ruling, claimable };`);
const CLOSE = 1000, DUE = 2000, P = 10n ** 15n;
const mk = { id: 0, status: "OPEN", outcome: "", quote: "", reason: "", page_hash: "", closes_at: CLOSE, resolve_by: DUE, yes_total: P, no_total: 2n * P, yes_n: 1, no_n: 1 };
const bs = [{ id: 0, side: "yes", amount: P, bettor: "0xA", status: "HELD", payout: 0 }, { id: 1, side: "no", amount: 2n * P, bettor: "0xB", status: "HELD", payout: 0 }];
const fns = (me) => make(esc, gen, BigInt, (a) => a, "x", { me, view: { bets: bs } });
const run = (me, m = {}, now = 10, recov = 0) => fns(me).actions({ ...mk, ...m }, recov, now);
const has = (s, f) => s.includes(`data-form="${f}"`);
const check = (name, ok) => { console.log(ok ? "ok  " : "FAIL", name); if (!ok) process.exitCode = 1; };

check("no wallet: prompt only", run(null).includes("Connect a wallet") && !run(null).includes("form"));
check("bet only while open and before close", has(run("0xA"), "bet") && !has(run("0xA", {}, CLOSE), "bet") && !has(run("0xA", { status: "RESOLVED" }), "bet"));
check("read the page only while open and before the deadline", has(run("0xA", {}, CLOSE), "check") && !has(run("0xA", {}, DUE), "check") && !has(run("0xA", { status: "VOID" }), "check"));
check("recover only with a failed transfer", has(run("0xX", {}, 10, 5n), "recover") && !run("0xX", {}, 10, 0n).includes("recover"));
const c = fns("0xX").claimable;
check("claim: winners only once resolved", c({ ...mk, status: "RESOLVED", outcome: "yes" }, bs[0], 10) === "win" && c({ ...mk, status: "RESOLVED", outcome: "yes" }, bs[1], 10) === "");
check("claim: every bet refunded when void, none once paid", c({ ...mk, status: "VOID" }, bs[1], 10) === "refund" && c({ ...mk, status: "VOID" }, { ...bs[1], status: "PAID" }, 10) === "");
check("claim: open only after the deadline, as a last reading", c(mk, bs[0], DUE - 1) === "" && c(mk, bs[0], DUE) === "last");
check("bets: no claim button without a wallet", !fns(null).bets({ ...mk, status: "VOID" }, 10).includes("data-act") && fns("0xX").bets({ ...mk, status: "VOID" }, 10).includes('data-act="claim"'));
const r = fns("0xX").ruling;
check("ruling: quote escaped; void without answer explained", r({ ...mk, status: "RESOLVED", outcome: "yes", quote: "<b>", page_hash: "ab" }).includes("&lt;b&gt;") && r({ ...mk, status: "VOID" }).includes("deadline"));
check("exact amounts", gen(10n ** 14n) === "0.0001" && toWei("0.009007199254740993") === 9007199254740993n);
