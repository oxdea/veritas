"""Tests for claim submission and read views (no AI needed)."""

from tests.direct.conftest import to_hex

CLAIM = "The city council approved the new park budget on Tuesday."
URL = "https://example.com/news/council-park-budget"


def test_submit_claim_returns_id_and_stores_it(direct_vm, direct_deploy, direct_alice):
    contract = direct_deploy("contracts/veritas.py")
    direct_vm.sender = direct_alice
    alice = to_hex(direct_alice)

    claim_id = contract.submit_claim(CLAIM, URL)

    assert claim_id == "claim_0"
    assert contract.get_claim_count() == 1

    claim = contract.get_claim("claim_0")
    assert claim["id"] == "claim_0"
    assert claim["author"] == alice
    assert claim["text"] == CLAIM
    assert claim["source_url"] == URL
    assert claim["status"] == "pending"
    assert claim["evidence"] == ""
    assert claim["confidence"] == 0


def test_claim_ids_increment(direct_vm, direct_deploy, direct_alice):
    contract = direct_deploy("contracts/veritas.py")
    direct_vm.sender = direct_alice

    first = contract.submit_claim(CLAIM, URL)
    second = contract.submit_claim("A second claim about the budget vote.", URL)

    assert first == "claim_0"
    assert second == "claim_1"
    assert contract.get_claim_count() == 2
    assert len(contract.get_claims()) == 2


def test_different_users_can_submit(direct_vm, direct_deploy, direct_alice, direct_bob):
    contract = direct_deploy("contracts/veritas.py")

    direct_vm.sender = direct_alice
    contract.submit_claim(CLAIM, URL)
    direct_vm.sender = direct_bob
    contract.submit_claim(CLAIM, URL)

    claims = contract.get_claims()
    assert len(claims) == 2
    authors = {c.author for c in claims.values()}
    assert authors == {to_hex(direct_alice), to_hex(direct_bob)}


def test_claim_too_short_fails(direct_vm, direct_deploy, direct_alice):
    contract = direct_deploy("contracts/veritas.py")
    direct_vm.sender = direct_alice

    with direct_vm.expect_revert("Claim must be 10-500 characters"):
        contract.submit_claim("Too short", URL)


def test_claim_too_long_fails(direct_vm, direct_deploy, direct_alice):
    contract = direct_deploy("contracts/veritas.py")
    direct_vm.sender = direct_alice

    with direct_vm.expect_revert("Claim must be 10-500 characters"):
        contract.submit_claim("x" * 501, URL)


def test_non_http_source_fails(direct_vm, direct_deploy, direct_alice):
    contract = direct_deploy("contracts/veritas.py")
    direct_vm.sender = direct_alice

    with direct_vm.expect_revert("Source must be an http(s) URL"):
        contract.submit_claim(CLAIM, "ftp://example.com/file.txt")


def test_get_unknown_claim_fails(direct_vm, direct_deploy, direct_alice):
    contract = direct_deploy("contracts/veritas.py")
    direct_vm.sender = direct_alice

    with direct_vm.expect_revert("Claim does not exist"):
        contract.get_claim("claim_99")


def test_fresh_credibility_is_neutral(direct_vm, direct_deploy, direct_alice):
    contract = direct_deploy("contracts/veritas.py")
    direct_vm.sender = direct_alice
    alice = to_hex(direct_alice)

    credibility = contract.get_credibility(alice)
    assert credibility["supported"] == 0
    assert credibility["refuted"] == 0
    assert credibility["total_verified"] == 0
    assert credibility["credibility_score"] == 100
