# OnRecord — yes/no markets settled by the official page that publishes the answer

[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](LICENSE)

Prediction markets need someone to say who won: an oracle operator, a committee,
a vote of token holders. **OnRecord** names the answer's source before anyone
bets: the official page that will publish it (a council's minutes, a league's
results, a regulator's register). GenLayer validators read that page, agree on
yes, no or not yet, pin its SHA-256 and quote the sentence that decides it. The
winning side shares the whole pool pro rata. No answer by the deadline, or
nobody on the winning side: every stake goes back.

```
owner   ── deploy(sources) / set_source(host, name)          approved official hosts
anyone  ── open_market(question, url, closes_at, resolve_by) ─▶ OnRecord
           url on an approved host; validators agree the page does not answer yet
bettor  ── bet(market, "yes" | "no") + stake                  until closes_at
           validators read the page first: answered ─▶ resolved, stake straight back
anyone  ── check(market)                                      before resolve_by
           yes | no (+ page hash, quote) ─▶ RESOLVED          open ─▶ nothing changes
anyone  ── claim(bet) ─▶ winners pro rata | everyone refunded if VOID
           after resolve_by still OPEN: one last reading, answer or VOID
anyone  ── settle_payout(payout, tx, finalize_tx) / payee ── recover(to)
```

## Live deployment

App: https://onrecord.cristhedev.com (markets, bets, the ruling with its quote and every action; source in [`app/`](app/))  
Testnet Bradbury Phase 3 (chainId 4221, GenVM v0.4): [0x6CCeF1d8f90998dDB45BbCa26E2978904048823F](https://explorer-bradbury.genlayer.com/address/0x6CCeF1d8f90998dDB45BbCa26E2978904048823F)

## Bradbury evidence

Run by [`tests/integration/bradbury.mjs`](tests/integration/bradbury.mjs) on Bradbury Phase 3 (all checks passed). Contract `0x6CCeF1d8f90998dDB45BbCa26E2978904048823F` (deploy [`0x6a1182ba…`](https://explorer-bradbury.genlayer.com/tx/0x6a1182ba9487b7779692ff95f35c573dc05e0df3671eee2ceef196b01c0fc711)), code `build/on_record.py` (sha256 `f9cad1dc…`), deployed with one approved official host: `onrecord.cristhedev.com` (the demo Millbrook Town Council and county cup pages in [`evidence/`](evidence/)). Three accounts open markets, bet and claim; a stake unit is 0.0001 GEN. The run's markets are **#6** (approve the cycle lane?), **#7** (reject it?) and **#8** (cup final, short deadline). Markets #0–5 come from two earlier runs on the same contract stopped before their bets (a deadline too short for Phase 3 confirmation times, then a fee estimate race) and stay open unbet. Market #6 is read against [`millbrook-2026-12.html`](evidence/millbrook-2026-12-agenda.html) while it shows the agenda, then again after the run publishes [the minutes](evidence/millbrook-2026-12-minutes.html) at the same url. Step labels name markets 0, 1, 2 relative to the run. The payout settlement was resumed from the run's own transactions after a test-script fix (an address compared as an object); no contract call was repeated.

| Step | Transaction | Outcome |
|---|---|---|
| approve a host as a bettor | [`0xd8d778e1…`](https://explorer-bradbury.genlayer.com/tx/0xd8d778e1c2db392705e66936c234bb58020392a625944632888642061d272c01) | rejected: only the owner approves hosts |
| open on an unapproved host | [`0xe3690fb0…`](https://explorer-bradbury.genlayer.com/tx/0xe3690fb06ae15946d7f9d50895931953a504a395cff4b7fe48a653c6650b47e3) | rejected: a bettor-controlled page is refused |
| open on the November minutes | [`0x8f6e888e…`](https://explorer-bradbury.genlayer.com/tx/0x8f6e888ec64d6a05cf1edfd45326a2824279d04391afb6e36450c1d82e389856) | rejected: a page that already answers is refused |
| open market 0 (approve?) | [`0xc4583cf0…`](https://explorer-bradbury.genlayer.com/tx/0xc4583cf0aeec17973d1a1328f7612138a636b20862621e4b8dcc22559e12c11b) | ok |
| open market 1 (reject?) | [`0x04c4f3ae…`](https://explorer-bradbury.genlayer.com/tx/0x04c4f3ae291e91fc22a72484ac55988ae2303a75e1e640acd87136bafc470d3d) | NOT_VOTED, nothing applied; sent again |
| open market 1 (reject?) | [`0x115eeff0…`](https://explorer-bradbury.genlayer.com/tx/0x115eeff0f22d292e25d506d608979d66728a13545f525cd297920475b16fd111) | ok |
| open market 2 (cup final, short deadline) | [`0x0021df29…`](https://explorer-bradbury.genlayer.com/tx/0x0021df29f7830628da228fc39eccefeefe3de6e3478f90faf6981b6337282b17) | ok: 3 markets OPEN |
| bet 1x yes on market 2 | [`0xd132526e…`](https://explorer-bradbury.genlayer.com/tx/0xd132526eb628040e648ea755b75173ff1a4430113c60604f944907a045ef387d) | ok |
| bet 1x no on market 2 | [`0x203ef679…`](https://explorer-bradbury.genlayer.com/tx/0x203ef679deedb628a947a085d5c4460abff65b01e8abfbba85557e3b86196c7c) | ok |
| bet 1x yes on market 0 | [`0x848315ed…`](https://explorer-bradbury.genlayer.com/tx/0x848315edca2ce7a247d22f3ce3768eb1c8a771537ffd735cff5fff81cda3dedb) | ok |
| bet 2x yes on market 0 | [`0x6ff7dabf…`](https://explorer-bradbury.genlayer.com/tx/0x6ff7dabfb60d539cc71e5c0bb8145e6df1ae9ef5a639368a2e5705c49932b403) | ok |
| bet 4x no on market 0 | [`0xe42db726…`](https://explorer-bradbury.genlayer.com/tx/0xe42db7265fee76ee2d4949c372c50ea962bf0d359be0641c9cf15b4d64b70e53) | ok |
| bet maybe | [`0xecf62fba…`](https://explorer-bradbury.genlayer.com/tx/0xecf62fba50e4838d1ab59e56ff16506335e7f585c1b4dadd4b28ae7dc99f24b3) | rejected: side must be yes or no |
| bet 1x yes on market 1 | [`0x52b92b7a…`](https://explorer-bradbury.genlayer.com/tx/0x52b92b7a9d147008df780265142d7534b2a51272e17781a607faf538b1ea0716) | ok |
| read market 0 before the meeting | [`0xc1b5e076…`](https://explorer-bradbury.genlayer.com/tx/0xc1b5e076ce1740153b492df42d95c1eb57b0f8f3ae560b6b002bf0ebbe9b0d6c) | ok: not yet: The page only lists the cycle lane as an agenda item for decision and does not state the meeting's outcome. |
| claim early | [`0xfa70b816…`](https://explorer-bradbury.genlayer.com/tx/0xfa70b8166243503ef20bfa2ab704baed74e9e530364c7b03c4c964abd5f86ed5) | rejected: no claim before the answer or deadline; the minutes are up |
| read market 0 after the meeting | [`0xb313ecb9…`](https://explorer-bradbury.genlayer.com/tx/0xb313ecb9fdc5eb2a1f3a6b8e59a4deb944d102c69344eb544953a08f5d859c89) | ok: yes, page pinned d54e91fe47c2…, quoted: “4 Riverside cycle lane: after debate, the council approved the final scheme for the riverside cycle lane by 9 votes to 3.” |
| bet after resolution | [`0x662cdbbe…`](https://explorer-bradbury.genlayer.com/tx/0x662cdbbe2c652c87c7288f5dd959f4ad840f2c48e3a0082321f2c8e243f4e0e4) | rejected: a resolved market takes no bets |
| claim the no bet | [`0x39222215…`](https://explorer-bradbury.genlayer.com/tx/0x3922221567b644c0f55ae1df6c593eb77cd5bba942395edbb6ec7d1695139665) | rejected: the losing side is not paid |
| pay the 1x yes bet | [`0x610796fd…`](https://explorer-bradbury.genlayer.com/tx/0x610796fd2b888cbd8095358b865d99bc92da18897bb6e79a4c16662e62f521fc) | ok |
| pay the 2x yes bet (last winner) | [`0xfcf9d8f7…`](https://explorer-bradbury.genlayer.com/tx/0xfcf9d8f7618f7f3505fb730125312b510e78733e3229d59b0c213f14370ccfab) | ok: the whole 7x pool paid to the yes side |
| pay the 1x yes bet again | [`0x1a115679…`](https://explorer-bradbury.genlayer.com/tx/0x1a11567946490a92afb38d837a66bdcf8137de5ef7593daa26fcbddebe524f4c) | rejected: a bet is paid once |
| a late no bet on market 1 resolves it | [`0x68b382c4…`](https://explorer-bradbury.genlayer.com/tx/0x68b382c49052749d7d29e0e7cf0d75a2316c1f716e2c105b58a7016a49447582) | ok: answered no, nobody on no: VOID; quoted: “Riverside cycle lane: after debate, the council approved the final scheme for the riverside cycle lane by 9 votes to 3.” |
| refund the yes bet on market 1 | [`0xd2aa0db4…`](https://explorer-bradbury.genlayer.com/tx/0xd2aa0db452b872be149f736f0d508a44d9a6d24fc3e4e3aca1cd21a212fe5f68) | ok |
| bet on market 2 after closing | [`0x40f3aedb…`](https://explorer-bradbury.genlayer.com/tx/0x40f3aedbecdcf9a59908623b50b8147ca1135d840263c6487496b3baa7f32609) | rejected: no bets after closing |
| claim on market 2 after the deadline (last reading) | [`0x3aab6654…`](https://explorer-bradbury.genlayer.com/tx/0x3aab6654dc07dba47dec5839cfb5cca85dd0ed164df2d7809921767bc8bec31e) | ok: no answer by the deadline: VOID |
| refund the no bet on market 2 | [`0x981a730b…`](https://explorer-bradbury.genlayer.com/tx/0x981a730b1816a8d1909b9ea322d99f8ce15091794d1390798c99a6b6dcc2bf05) | ok |

Every payout was settled from its own transfer once the paying transaction finalized:

| Payout | Kind | Finalized by | `settle_payout` | Result |
|---|---|---|---|---|
| 0 | win 0.000233 GEN | [`0xb53ee926…`](https://explorer-bradbury.genlayer.com/tx/0xb53ee9262e3e54731a16a7035b3a73264a1b68e9488037770005bd9d39f220b8) | [`0x2d4ea3f2…`](https://explorer-bradbury.genlayer.com/tx/0x2d4ea3f24752856062d6599cf9526bfa7a38fc127422b84e6d8388bf9a89f9c2) | DELIVERED |
| 1 | win 0.000467 GEN | [`0xe061067f…`](https://explorer-bradbury.genlayer.com/tx/0xe061067f7f0676fb5fcc4e63964f04212b84e57fca8a382c2aabdc2716c3fa45) | [`0x5e555d64…`](https://explorer-bradbury.genlayer.com/tx/0x5e555d6448c6a418b42cd60318e09a864cbc8f60e7115679f13d10c40858dc5d) | DELIVERED |
| 2 | returned 0.0001 GEN | [`0xe3ff6013…`](https://explorer-bradbury.genlayer.com/tx/0xe3ff601378f96a82308d3a564086a87ccdfdc01d0a9382b383969eb4a92972e6) | [`0x1fd80482…`](https://explorer-bradbury.genlayer.com/tx/0x1fd804825f31681d89f0332afea1f43bb8331b041f8dcdbe313f085a28c05448) | DELIVERED |
| 3 | refund 0.0001 GEN | [`0xd9c8f71e…`](https://explorer-bradbury.genlayer.com/tx/0xd9c8f71e7d5917182ada51906d3dd412f55d31bf919137d683e387ca3d3f79f7) | [`0xa7749ac1…`](https://explorer-bradbury.genlayer.com/tx/0xa7749ac1edef5d38bc8d0e9c6cf9c4793bea8586ac867b4879d5b695715114e2) | DELIVERED |
| 4 | refund 0.0001 GEN | [`0x101e9864…`](https://explorer-bradbury.genlayer.com/tx/0x101e986438479c21269ac250569a6cfb8867d5798e8820bfc8454e04a3717c77) | [`0x96faf9bc…`](https://explorer-bradbury.genlayer.com/tx/0x96faf9bccbcce79bd6adde465c87ab0b7dd51abf3d761f2f92f3c70f317005b6) | DELIVERED |
| 5 | refund 0.0001 GEN | [`0x6fec0e8f…`](https://explorer-bradbury.genlayer.com/tx/0x6fec0e8ffa8ec319568a5e330f0f2ceb7257822ccb2572422760df4988803597) | [`0x55c4102b…`](https://explorer-bradbury.genlayer.com/tx/0x55c4102b57e262d8cc8ddd973939ba6fa574b9693b0eed58fd0aa2d9af8e3941) | DELIVERED |

Settling the same payout again is rejected ([`0x4695b640…`](https://explorer-bradbury.genlayer.com/tx/0x4695b640561ad397af76731fe3f0a394aba4449c970b21b7adce71c6cdfa03f4), [`0x71aeadcd…`](https://explorer-bradbury.genlayer.com/tx/0x71aeadcd97d97934e1434881297565c1e0c7298dbe93bcc13a673a711ff1f647), [`0xa6a7966c…`](https://explorer-bradbury.genlayer.com/tx/0xa6a7966c6b6dba49ddfdd9b7110baad13812290f67b11a06a43e761a0c63bfc4), [`0x4ed11800…`](https://explorer-bradbury.genlayer.com/tx/0x4ed118003818ac2f72a247c49acc317d5dc69fe794a716d17f37c9a1aeea21a1), [`0x8ba80e74…`](https://explorer-bradbury.genlayer.com/tx/0x8ba80e74a6624fdceaa69f737b8868b6c67380913d42765e89f7be8de23bb213), [`0x0480be9d…`](https://explorer-bradbury.genlayer.com/tx/0x0480be9d644d608d504593c201b5aebafce6a48dd8ad4a8f2e53aecdd5baceac)). Afterwards the contract holds exactly what it expects plus 0.0004 GEN sent with transactions that reverted or were not executed, in this run and the earlier ones (Bradbury still moves such a call's value into the contract), reported by `get_accounting` as unaccounted.

## How a market resolves

1. **A page no bettor writes.** The url must be `https://` on a host the owner
   approved as official (or its subdomain); anything else is refused before it is read.
2. **Not answered at opening.** Validators read the page when the market opens;
   one that already answers is refused.
3. **No betting on a known answer.** Every bet reads the page first; if it now
   answers, the market resolves in that transaction and the stake goes back.
4. **One narrow question.** The LLM sees the question and the page, fenced as
   data: does the page itself state an outcome that settles it? Schedules,
   forecasts and provisional figures are `open`. Text over 20,000 characters is
   refused, never cut.
5. **Consensus on the answer and the page hash, quote checked by text.** Each
   validator reads the page itself; yes or no needs the leader's quote in every
   validator's own copy. The hash is recorded with the outcome.

## Where the money goes

- Stakes stay in the contract until the market ends. They leave as:
  - **win**: the pool × stake / winning side's total; the last winner to claim
    takes the rounding remainder, so the whole pool is paid;
  - **refund**: each stake back, when the market is VOID (no answer by the
    deadline, or nobody on the winning side);
  - **returned**: a bet placed after the page answered, sent straight back.
- Anyone can claim for a bet; the money always goes to the bettor.

## Payments and settlement

Every transfer is a recorded payout (sender and creation time). `settle_payout(payout_id, tx_hash, finalize_tx)`
has validators read the paying transaction (this contract's paying method for that bet or market, by the recorded
sender at the recorded time, finalized with a successful result) and its finalization, and check the
transfer was executed: `DELIVERED`, or `FAILED` and recoverable by the payee with `recover(to)`.
`get_accounting` is informational only.

## Limits

- Validators read what the page says, not what is true elsewhere: the choice of
  page is part of the market, and the owner decides which hosts count.
- A page taken down for good keeps the stakes locked until it can be read; after
  the deadline, the first claim that reads it settles the market.
- Pari-mutuel only: no order book, no early exit.

## The app

https://onrecord.cristhedev.com ([`app/`](app/)) reads finalized state and treats a write as done only when it is `FINALIZED` with `FINISHED_WITH_RETURN`
and reading the contract back shows the change. GEN amounts use BigInt only. Bet appears only while betting is open; "read the page" only before the
deadline; a claim button only for bets the contract would pay. `node app/check-actions.mjs app/index.html` (CI) asserts the controls per market state, time and bet.

## API

| Method | Who | Notes |
|---|---|---|
| `set_source(host, name)` | owner | approve an official host; empty name withdraws it |
| `open_market(question, url, closes_at, resolve_by)` | anyone | question 10–200 chars; both times within a year; page must not answer yet |
| `bet(market_id, side)` payable | anyone | yes or no, before closing; returns -1 if the page already answered |
| `check(market_id)` | anyone | before the deadline; returns yes, no or open |
| `claim(bet_id)` | anyone | pays the bettor what it is owed |
| `settle_payout(payout_id, tx_hash, finalize_tx)` / `recover(to)` | anyone / payee | |
| `get_market`, `get_markets`, `get_bet`, `get_bets`, `get_sources`, `get_payout`, `get_payouts`, `get_accounting`, `get_recoverable` | view | |

## Run

```bash
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
genvm-lint check contracts/on_record.py
pytest tests/direct -v                         # 30 tests
python deploy/shrink.py contracts/on_record.py build/on_record.py --pack
SWAP="…" node tests/integration/bradbury.mjs build/on_record.py
```

Bradbury rejects deploys above ~20 KB; deploy the packed build (31.7 KB → 9.0 KB). CI re-runs the direct tests on it. The E2E pages are in [`evidence/`](evidence/).

## Tests (30 direct)

- **Opening** — the page is read; one that already answers is refused; only the owner approves sources; field and time validation; unapproved and look-alike hosts; a page over the limit is refused, never cut.
- **Bets** — side, amount and closing time; a bet on an answered page resolves the market and goes back.
- **Resolution** — not yet changes nothing; yes or no resolves with the page hash and quote; a quote not on the page is an LLM error; nobody on the winning side is VOID; no answer by the deadline is VOID; an answer read after the deadline still resolves; an unreadable page moves nothing.
- **Claims** — pro-rata winnings with the remainder to the last winner, losers refused, paid once; refunds when VOID; the balance is needed.
- **Settlement** — delivered and failed payouts, recovery by the bettor, a transaction that is not this payout is rejected.

## License

MIT
