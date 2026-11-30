"""Opening on an unanswered official page, bets, resolution by validators reading it, pro-rata claims, VOID refunds and payout settlement."""

import hashlib

import pytest

from tests.direct.conftest import BET, DAY, QUESTION, QUOTES, URL, YES_PAGE, bet, chain_balance, open_market, page, tick, to_hex

def check(vm, c, answer, mid=0, **kw):
    page(vm, answer, **kw)
    tick(vm)
    return c.check(mid)

def claim(vm, c, bid, who=None, answer="open", **kw):
    page(vm, answer, **kw)
    if who is not None:
        vm.sender = who
    tick(vm)
    return c.claim(bid)

def test_open_reads_the_page(market, direct_alice):
    m = market.get_market(0)
    assert (m["status"], m["question"], m["source"], m["page_hash"], m["creator"].lower()) == ("OPEN", QUESTION, "council.example", "", to_hex(direct_alice).lower())

def test_a_page_that_already_answers_is_refused(market, direct_vm, direct_bob):
    with direct_vm.expect_revert("already answers yes"):
        open_market(direct_vm, market, direct_bob, answer="yes")

def test_only_the_owner_approves_sources(market, direct_vm, direct_alice, direct_bob):
    direct_vm.sender = direct_bob
    with direct_vm.expect_revert("not authorised"):
        market.set_source("mine.example", "Mine")
    direct_vm.sender = direct_alice
    market.set_source("league.example", "League")
    assert market.get_sources()["league.example"] == "League"

@pytest.mark.parametrize(
    "kw, msg",
    [
        ({"question": "short"}, "10-200"),
        ({"closes": 0}, "within a year"),
        ({"closes": 10, "resolve": 10}, "within a year"),
        ({"closes": 400, "resolve": 401}, "within a year"),
        ({"url": "https://bettor.example/x"}, "not an approved source"),
        ({"url": "https://council.example.evil/x"}, "not an approved source"),
        ({"url": "http://council.example/x"}, "https url"),
    ],
)
def test_open_validation(kw, msg, market, direct_vm, direct_bob):
    with direct_vm.expect_revert(msg):
        open_market(direct_vm, market, direct_bob, **kw)

def test_a_page_over_the_limit_is_refused_never_cut(market, direct_vm, direct_bob):
    with direct_vm.expect_revert("over 20000"):
        open_market(direct_vm, market, direct_bob, body="<p>" + "x " * 10_001 + "</p>")

def test_a_quote_not_on_the_page_is_refused(market, direct_vm, direct_bob):
    bet(direct_vm, market, direct_bob, "yes")
    with direct_vm.expect_revert("not on the page"):
        check(direct_vm, market, "yes", quote="The council approved everything unanimously.")
    assert market.get_market(0)["status"] == "OPEN"

def test_bet_validation(market, direct_vm, direct_bob):
    with direct_vm.expect_revert("yes or no"):
        bet(direct_vm, market, direct_bob, "maybe")
    with direct_vm.expect_revert("above 0"):
        bet(direct_vm, market, direct_bob, "yes", value=0)
    tick(direct_vm, 10 * DAY)
    with direct_vm.expect_revert("betting closed"):
        bet(direct_vm, market, direct_bob, "yes")

def test_winners_share_the_pool_pro_rata(market, direct_vm, direct_bob, direct_charlie, direct_alice, ledger):
    bet(direct_vm, market, direct_bob, "yes", BET)
    bet(direct_vm, market, direct_charlie, "yes", 2 * BET)
    bet(direct_vm, market, direct_alice, "no", 4 * BET)
    chain_balance(direct_vm, 7 * BET)
    with direct_vm.expect_revert("unresolved"):
        claim(direct_vm, market, 0, direct_bob)
    assert check(direct_vm, market, "open") == "open" and market.get_market(0)["status"] == "OPEN"
    assert check(direct_vm, market, "yes") == "yes"
    m = market.get_market(0)
    assert (m["status"], m["outcome"], m["quote"], m["page_hash"]) == ("RESOLVED", "yes", QUOTES["yes"], hashlib.sha256(YES_PAGE.encode()).hexdigest())
    with direct_vm.expect_revert("is RESOLVED"):
        check(direct_vm, market, "yes")
    with direct_vm.expect_revert("this bet lost"):
        claim(direct_vm, market, 2, direct_alice)
    assert claim(direct_vm, market, 0, direct_alice) == 7 * BET // 3  # anyone claims for the bettor
    assert claim(direct_vm, market, 1) == 7 * BET - 7 * BET // 3  # the last winner takes the remainder
    assert ledger.paid_to(direct_bob) + ledger.paid_to(direct_charlie) == 7 * BET and market.get_market(0)["paid"] == 7 * BET
    with direct_vm.expect_revert("already paid"):
        claim(direct_vm, market, 0)

def test_a_bet_on_an_answered_page_resolves_and_goes_back(market, direct_vm, direct_bob, direct_charlie, ledger):
    bet(direct_vm, market, direct_bob, "no")
    chain_balance(direct_vm, 2 * BET)
    assert bet(direct_vm, market, direct_charlie, "no", answer="no") == -1
    assert ledger.paid_to(direct_charlie) == BET and market.get_market(0)["status"] == "RESOLVED"
    p = market.get_payout(0)
    assert (p["kind"], p["ref"]) == ("returned", 0) and market.get_accounting()["expected_balance"] == BET

def test_no_winners_makes_it_void(market, direct_vm, direct_bob, direct_charlie, ledger):
    bet(direct_vm, market, direct_bob, "no", BET)
    bet(direct_vm, market, direct_charlie, "no", 3 * BET)
    chain_balance(direct_vm, 4 * BET)
    check(direct_vm, market, "yes")
    assert market.get_market(0)["status"] == "VOID"
    assert claim(direct_vm, market, 0) == BET and claim(direct_vm, market, 1) == 3 * BET
    assert market.get_payout(0)["kind"] == "refund" and ledger.paid_to(direct_charlie) == 3 * BET

def test_no_answer_by_the_deadline_makes_it_void(market, direct_vm, direct_bob, direct_charlie, ledger):
    bet(direct_vm, market, direct_bob, "yes")
    bet(direct_vm, market, direct_charlie, "no")
    chain_balance(direct_vm, 2 * BET)
    tick(direct_vm, 40 * DAY)
    with direct_vm.expect_revert("deadline passed"):
        check(direct_vm, market, "yes")
    assert claim(direct_vm, market, 0, direct_bob, "open") == BET and market.get_market(0)["status"] == "VOID"
    assert claim(direct_vm, market, 1) == BET and ledger.paid_to(direct_charlie) == BET

def test_an_answer_read_after_the_deadline_still_resolves(market, direct_vm, direct_bob, direct_charlie):
    bet(direct_vm, market, direct_bob, "yes")
    bet(direct_vm, market, direct_charlie, "no")
    chain_balance(direct_vm, 2 * BET)
    tick(direct_vm, 40 * DAY)
    with direct_vm.expect_revert("this bet lost"):
        claim(direct_vm, market, 1, direct_charlie, "yes")
    assert claim(direct_vm, market, 0, direct_bob, "yes") == 2 * BET

def test_an_unreadable_page_moves_nothing(market, direct_vm, direct_bob):
    bet(direct_vm, market, direct_bob, "yes")
    chain_balance(direct_vm, BET)
    tick(direct_vm, 40 * DAY)
    with direct_vm.expect_revert():
        claim(direct_vm, market, 0, direct_bob, "open", status=503)
    assert market.get_market(0)["status"] == "OPEN" and market.get_bet(0)["status"] == "HELD"

def test_a_payout_needs_the_balance(market, direct_vm, direct_bob):
    bet(direct_vm, market, direct_bob, "yes")
    check(direct_vm, market, "yes")
    chain_balance(direct_vm, 0)
    with direct_vm.expect_revert("balance below payout"):
        claim(direct_vm, market, 0, direct_bob)
    assert market.get_bet(0)["status"] == "HELD"

def won(vm, c, who):
    bet(vm, c, who, "yes")
    chain_balance(vm, BET)
    check(vm, c, "yes")
    claim(vm, c, 0, who)

def test_delivered_win_settles(market, direct_vm, direct_bob, chain):
    won(direct_vm, market, direct_bob)
    tx, fin = chain.pay(market, 0, "claim", [0])
    assert market.settle_payout(0, tx, fin) == "DELIVERED"
    with direct_vm.expect_revert("already settled"):
        market.settle_payout(0, tx, fin)

def test_failed_win_is_recoverable_by_the_bettor(market, direct_vm, direct_bob, direct_charlie, chain, ledger):
    won(direct_vm, market, direct_bob)
    tx, fin = chain.pay(market, 0, "claim", [0], delivered=False)
    assert market.settle_payout(0, tx, fin) == "FAILED" and market.get_recoverable(to_hex(direct_bob)) == BET
    direct_vm.sender = direct_bob
    tick(direct_vm)
    assert market.recover(to_hex(direct_charlie)) == BET and ledger.paid_to(direct_charlie) == BET
    with direct_vm.expect_revert("nothing to recover"):
        market.recover(to_hex(direct_charlie))

@pytest.mark.parametrize("kw", [{"sender": "0x" + "66" * 20}, {"at": 1}, {"status": 5}, {"result": 2}, {"delivered": None}, {"method": "bet"}, {"args": [1]}])
def test_settle_rejects_a_transaction_that_is_not_this_payout(kw, market, direct_vm, direct_bob, chain):
    won(direct_vm, market, direct_bob)
    method, a = kw.pop("method", "claim"), kw.pop("args", [0])
    tx, fin = chain.pay(market, 0, method, a, **{"delivered": False, **kw})
    with direct_vm.expect_revert():
        market.settle_payout(0, tx, fin)

def test_views_page(market, direct_vm, direct_bob):
    bet(direct_vm, market, direct_bob, "yes")
    assert market.get_markets(0, 10)["total"] == 1 and market.get_bets(0, 0, 10)["items"][0]["side"] == "yes"
    assert market.get_bets(1, 0, 10)["items"] == []
