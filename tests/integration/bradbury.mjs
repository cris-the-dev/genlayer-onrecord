// End-to-end on Testnet Bradbury (Phase 3), on the packed code that is deployed:
//
//   python deploy/shrink.py contracts/on_record.py build/on_record.py --pack
//   npm i genlayer-js@2.1.0
//   GL_PK0=0x... GL_PK1=0x... GL_PK2=0x... SWAP="ssh ..." node tests/integration/bradbury.mjs build/on_record.py [contract]
//
// GL_PK0 deploys with one approved host, the one serving evidence/ (EVIDENCE). `SWAP` is a shell
// command that publishes the December minutes over the agenda at millbrook-2026-12.html (the
// meeting "happens" mid-run). Market 0 asks whether the council approves the cycle lane: bets on
// both sides, a reading before the minutes says not yet, one after says yes with a quote, winners
// share the pool pro rata and the loser is refused. Market 1 asks whether it rejects it: only a yes
// bet; after the minutes a late bet resolves it no, goes straight back, and with nobody on no the
// market is VOID and refunds. Market 2 (the cup final, unanswered) passes its deadline: VOID. A page
// that already answers, unapproved hosts and bets after closing are refused. Every payout settles.
import { execSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { createAccount, createClient, MessageType, encodeExternalMessageFeeParams } from "genlayer-js";
import { testnetBradbury } from "genlayer-js/chains";

const PRICE = 10n ** 14n;
const EVIDENCE = process.env.EVIDENCE ?? "https://onrecord.cristhedev.com/evidence/";
const HOST = new URL(EVIDENCE).host, ARGS = [new Map([[HOST, "Millbrook Town Council and County FA (evidence pages)"]])];
const DEC = EVIDENCE + "millbrook-2026-12.html", NOV = EVIDENCE + "millbrook-2026-11.html", CUP = EVIDENCE + "county-cup-2027.html";
const Q0 = "Will Millbrook council approve the riverside cycle lane at its 14 December 2026 meeting?";
const Q1 = "Will Millbrook council reject the riverside cycle lane at its 14 December 2026 meeting?";
const Q2 = "Will Riverside FC win the County Cup 2026-27 final?";
const CONSENSUS_MAIN = testnetBradbury.consensusMainContract.address.toLowerCase();
const T_FINALIZED = "0x24196ec40f90671b7144e716978686b4f3c7d6b00b23da3971ef2b52af27d87f";
const PAYOUT_GAS = 100000n, PAYOUT_GAS_PRICE = 1000000000n;
// Bradbury Phase 3: writes and fee estimates go to the chain RPC (the preset default), which serves no
// gen_* methods; reads, receipts and logs go to the public full node.
const endpoint = "https://rpc.bradbury.genlayer.com";
const a0 = createAccount(process.env.GL_PK0);
const a1 = createAccount(process.env.GL_PK1);
const a2 = createAccount(process.env.GL_PK2);
const c0 = createClient({ chain: testnetBradbury, account: a0 });
const c1 = createClient({ chain: testnetBradbury, account: a1 });
const c2 = createClient({ chain: testnetBradbury, account: a2 });
const rd = createClient({ chain: testnetBradbury, endpoint, account: a0 });
const sha = (t) => createHash("sha256").update(t).digest("hex");
const page = async (url) => sha(Buffer.from(await (await fetch(url)).arrayBuffer()));
const fees = async (c, payee) => {
  const messageAllocations = payee && [{
    messageType: MessageType.External, onAcceptance: false, recipient: payee, budget: PAYOUT_GAS * PAYOUT_GAS_PRICE,
    callKey: "0x" + "00".repeat(32), feeParams: encodeExternalMessageFeeParams({ gasLimit: PAYOUT_GAS, maxGasPrice: PAYOUT_GAS_PRICE }),
  }];
  // A read, so retrying a dropped connection is safe.
  let e;
  for (let i = 0; !e; i++) {
    try { e = await c.estimateTransactionFees(payee ? { messageAllocations } : {}); }
    catch (err) { if (i >= 5 || !/fetch failed|ECONNRESET|timed out|timeout|socket|unknown RPC|base fee/i.test(String(err?.details ?? err?.message) + String(err?.cause?.cause ?? ""))) throw err; await new Promise((r) => setTimeout(r, 10000)); }
  }
  return { distribution: e.distribution, feeValue: e.feeValue, ...(payee && { messageAllocations: e.messageAllocations }) };
};
// The public RPC drops connections now and then; retry the wait, never the write.
async function wait(c, hash, waitUntil = "decided") {
  for (let i = 0; ; i++) {
    try {
      return await rd.waitForTransactionReceipt({ hash, waitUntil, interval: 10000, retries: 360 });
    } catch (e) {
      if (i >= 5 || !/fetch failed|ECONNRESET|timed out|timeout|socket|unknown RPC/i.test(String(e?.details ?? e?.message) + String(e?.cause?.cause ?? ""))) throw e;
      await new Promise((r) => setTimeout(r, 10000));
    }
  }
}
const check = (ok, what) => {
  console.log(ok ? "  ok  " : "  FAIL", what);
  if (!ok) process.exit(1);
};
// A finalized leader timeout (NOT_VOTED) or vote without a majority (NO_MAJORITY) applied nothing, so sending the call again is safe. Bradbury still
// moves the value of such a transaction, and of a reverted one, into the contract, where
// get_accounting shows it as unaccounted.
// A dropped connection while sending: send again only if the account's nonce did not move (nothing went out).
async function send(c, req) {
  for (let i = 0; ; i++) {
    const n = await rpc("eth_getTransactionCount", [c.account.address, "pending"]);
    try { return await c.writeContract(req); }
    catch (e) {
      if (i >= 5 || !/fetch failed|ECONNRESET|timed out|timeout|socket|unknown RPC/i.test(String(e?.details ?? e?.message) + String(e?.cause?.cause ?? ""))) throw e;
      await new Promise((r) => setTimeout(r, 15000));
      if ((await rpc("eth_getTransactionCount", [c.account.address, "pending"])) !== n) throw e;
    }
  }
}
let stray = 0n;
const NONE = new Set(["NO_MAJORITY", "MAJORITY_DISAGREE"]);
async function tx(c, label, functionName, args, { value = 0n, payee } = {}) {
  for (let i = 0; ; i++) {
    const hash = await send(c, { address, functionName, args, value, fees: await fees(c, payee) });
    let r = await wait(c, hash);
    // NOT_VOTED / NO_MAJORITY can be an intermediate round (one such buy later finalized and ran on
    // Bradbury): wait for finality and retry only if it still applied nothing.
    if (r.txExecutionResultName === "NOT_VOTED" || NONE.has(r.resultName)) r = await wait(c, hash, "finalized");
    // NO_MAJORITY / MAJORITY_DISAGREE (e.g. the leader's LLM quoted text not on the page, which no
    // validator accepts): nothing was applied, whatever the leader returned.
    const res = NONE.has(r.resultName) ? r.resultName : r.txExecutionResultName;
    console.log(`${label}: ${hash} ${res}`);
    if (res !== "FINISHED_WITH_RETURN") stray += value;
    if ((res !== "NOT_VOTED" && !NONE.has(res)) || i >= 5) return { ...r, txExecutionResultName: res, hash };
  }
}
const ok = async (...a) => { const r = await tx(...a); check(r.txExecutionResultName === "FINISHED_WITH_RETURN", `${a[1]} succeeds`); return r; };
// A rejection is a transaction that ran and reverted, never one that was not voted on.
const fails = async (what, ...a) => check((await tx(...a)).txExecutionResultName === "FINISHED_WITH_ERROR", what);
const read = async (functionName, args = []) => {
  let v;
  for (let i = 0; ; i++) {
    try { v = await rd.readContract({ address, functionName, args }); break; }
    catch (e) { if (i >= 5 || !/fetch failed|ECONNRESET|timed out|timeout|socket|unknown RPC/i.test(String(e?.details ?? e?.message) + String(e?.cause?.cause ?? ""))) throw e; await new Promise((r) => setTimeout(r, 10000)); }
  }
  const plain = (x) => (x instanceof Map ? Object.fromEntries([...x].map(([k, y]) => [k, plain(y)])) : Array.isArray(x) ? x.map(plain) : x);
  return plain(v);
};
// RPC nodes behind the edge can lag the one that reported the receipt: re-read until `ok` holds (or give up).
async function settled(fn, args, ok) {
  for (let i = 0; ; i++) {
    const v = await read(fn, args);
    if (ok(v) || i >= 12) return v;
    await new Promise((r) => setTimeout(r, 10000));
  }
}
// Reads only, so retrying a dropped connection is safe.
const rpc = async (method, params) => {
  for (let i = 0; ; i++) {
    try {
      const r = await fetch(endpoint, { method: "POST", headers: { "content-type": "application/json", "user-agent": "onrecord-e2e" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) });
      return (await r.json()).result;
    } catch (e) { if (i >= 5) throw e; await new Promise((r) => setTimeout(r, 10000)); }
  }
};
// The consensus-layer transaction that finalized `hash`: it emits TransactionFinalized(txId).
async function finalizeTx(hash, fromBlock) {
  for (;;) {
    const to = BigInt(await rpc("eth_blockNumber", []));
    for (let b = fromBlock; b <= to; b += 1000n) {
      const end = b + 999n > to ? to : b + 999n;
      const logs = await rpc("eth_getLogs", [{ address: CONSENSUS_MAIN, topics: [T_FINALIZED, hash], fromBlock: "0x" + b.toString(16), toBlock: "0x" + end.toString(16) }]);
      if (logs?.length) return logs[0].transactionHash;
    }
    await new Promise((r) => setTimeout(r, 30000));
  }
}
async function settle(id, paid, fromBlock) {
  await wait(c0, paid.hash, "finalized");
  const fin = await finalizeTx(paid.hash, fromBlock);
  console.log(`finalized by ${fin}`);
  await ok(c2, `settle payout ${id}`, "settle_payout", [id, paid.hash, fin]);
  check((await settled("get_payout", [id], (x) => x.status === "DELIVERED")).status === "DELIVERED", `payout ${id} DELIVERED`);
  await fails("a payout settles once", c2, "settle again", "settle_payout", [id, paid.hash, fin]);
}

let address = process.argv[3];
if (!address) {
  const hash = await c0.deployContract({ code: readFileSync(process.argv[2], "utf8"), args: ARGS, fees: await fees(c0) });
  const r = await wait(c0, hash);
  address = r.txDataDecoded?.contractAddress;
  console.log(`deploy: ${hash} ${r.txExecutionResultName} -> ${address}`);
  check(r.txExecutionResultName === "FINISHED_WITH_RETURN", "deployed");
}
const fromBlock = BigInt(await rpc("eth_blockNumber", []));
stray = BigInt((await read("get_accounting")).unaccounted);
const pid = Number((await read("get_accounting")).payout_count), low = (x) => x?.toLowerCase();
const now = () => Math.floor(Date.now() / 1000), sleep = (s) => new Promise((r) => setTimeout(r, s * 1000));
const a = (x) => x.address, p = PRICE;
const mid = Number((await read("get_markets", [0, 1])).total), bid = Number((await read("get_bets", [-1, 0, 1])).total);
const flat = async (url) => (await (await fetch(url, { cache: "no-store" })).text()).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").toLowerCase();
const m = (i, ok) => settled("get_market", [mid + i], ok);

check(JSON.stringify(await read("get_sources")).includes(HOST), `${HOST} is the approved host`);
await fails("only the owner approves hosts", c1, "approve a host as a bettor", "set_source", ["bettor.cristhedev.com", "Bettor"]);
await fails("a bettor-controlled page is refused", c1, "open on an unapproved host", "open_market", [Q0, DEC.replace(HOST, "bettor.cristhedev.com"), now() + 3600, now() + 7200]);
await fails("a page that already answers is refused", c1, "open on the November minutes", "open_market", ["Will Millbrook council close the library on Mondays?", NOV, now() + 3600, now() + 7200]);
await ok(c0, "open market 0 (approve?)", "open_market", [Q0, DEC, now() + 86400, now() + 2 * 86400]);
await ok(c0, "open market 1 (reject?)", "open_market", [Q1, DEC, now() + 86400, now() + 2 * 86400]);
const due = now() + 75 * 60;
await ok(c0, "open market 2 (cup final, short deadline)", "open_market", [Q2, CUP, now() + 60 * 60, due]);
check((await m(2, (x) => !!x?.question)).status === "OPEN", "3 markets OPEN");
await ok(c1, "bet 1x yes on market 2", "bet", [mid + 2, "yes"], { value: p, payee: a(a1) });
await ok(c2, "bet 1x no on market 2", "bet", [mid + 2, "no"], { value: p, payee: a(a2) });

await ok(c1, "bet 1x yes on market 0", "bet", [mid, "yes"], { value: p, payee: a(a1) });
await ok(c2, "bet 2x yes on market 0", "bet", [mid, "yes"], { value: 2n * p, payee: a(a2) });
await ok(c0, "bet 4x no on market 0", "bet", [mid, "no"], { value: 4n * p, payee: a(a0) });
await fails("side must be yes or no", c1, "bet maybe", "bet", [mid, "maybe"], { value: p, payee: a(a1) });
await ok(c1, "bet 1x yes on market 1", "bet", [mid + 1, "yes"], { value: p, payee: a(a1) });
await ok(c2, "read market 0 before the meeting", "check", [mid]);
let x = await m(0, (y) => y.yes_n === 2);
check(x.status === "OPEN" && x.outcome === "", `not yet: ${x.reason}`);
await fails("no claim before the answer or deadline", c2, "claim early", "claim", [bid + 2], { payee: a(a1) });

console.log("publishing the December minutes…");
execSync(process.env.SWAP, { stdio: "inherit" });
check((await flat(DEC)).includes("approved the final scheme"), "the minutes are up");
await ok(c2, "read market 0 after the meeting", "check", [mid]);
x = await m(0, (y) => y.status !== "OPEN");
check(x.status === "RESOLVED" && x.outcome === "yes" && x.page_hash === await page(DEC) && (await flat(DEC)).includes(x.quote.toLowerCase()), `yes, page pinned ${x.page_hash.slice(0, 12)}…, quoted: “${x.quote}”`);
await fails("a resolved market takes no bets", c1, "bet after resolution", "bet", [mid, "yes"], { value: p, payee: a(a1) });
await fails("the losing side is not paid", c2, "claim the no bet", "claim", [bid + 4], { payee: a(a0) });
const w1 = await ok(c2, "pay the 1x yes bet", "claim", [bid + 2], { payee: a(a1) });
const w2 = await ok(c0, "pay the 2x yes bet (last winner)", "claim", [bid + 3], { payee: a(a2) });
x = await m(0, (y) => y.claimed_n === 2);
check(BigInt(x.paid) === 7n * p, "the whole 7x pool paid to the yes side");
await fails("a bet is paid once", c2, "pay the 1x yes bet again", "claim", [bid + 2], { payee: a(a1) });

const late = await ok(c2, "a late no bet on market 1 resolves it", "bet", [mid + 1, "no"], { value: p, payee: a(a2) });
x = await m(1, (y) => y.status !== "OPEN");
check(x.status === "VOID" && x.outcome === "no", `answered no, nobody on no: VOID; quoted: “${x.quote}”`);
const r1 = await ok(c2, "refund the yes bet on market 1", "claim", [bid + 5], { payee: a(a1) });

const left = due - now() + 60;
if (left > 0) { console.log(`waiting ${Math.ceil(left / 60)} min for market 2's deadline…`); await sleep(left); }
await fails("no bets after closing", c1, "bet on market 2 after closing", "bet", [mid + 2, "no"], { value: p, payee: a(a1) });
const r2 = await ok(c0, "claim on market 2 after the deadline (last reading)", "claim", [bid], { payee: a(a1) });
check((await m(2, (y) => y.status !== "OPEN")).status === "VOID", "no answer by the deadline: VOID");
const r3 = await ok(c0, "refund the no bet on market 2", "claim", [bid + 1], { payee: a(a2) });

const pays = [["win", 7n * p / 3n, a(a1)], ["win", 7n * p - 7n * p / 3n, a(a2)], ["returned", p, a(a2)], ["refund", p, a(a1)], ["refund", p, a(a1)], ["refund", p, a(a2)]];
const txs = [w1, w2, late, r1, r2, r3];
for (const [i, [kind, amount, to]] of pays.entries()) {
  const q = await settled("get_payout", [pid + i], (y) => !!y?.kind);
  check(q.kind === kind && BigInt(q.amount) === amount && low(q.to) === low(to), `payout ${pid + i}: ${kind} ${amount} to ${to.slice(0, 8)}`);
}
for (const [i, t] of txs.entries()) await settle(pid + i, t, fromBlock);
check(BigInt((await read("get_accounting")).unaccounted) === stray, `balance matches what the contract expects to hold (+${stray} from unexecuted or reverted txs)`);
console.log("contract", address, "markets", mid, mid + 1, mid + 2);
