"""Tests for AI verification — web + LLM are mocked."""

import json

from tests.direct.conftest import to_hex

CLAIM = "The city council approved the new park budget on Tuesday."
URL = "https://example.com/news/council-park-budget"


def _setup_verdict_mocks(vm, verdict, confidence, evidence, page_body):
    vm.mock_web(
        r".*example\.com.*",
        {"status": 200, "body": page_body},
    )
    vm.mock_llm(
        r".*impartial fact-checker.*",
        json.dumps(
            {"verdict": verdict, "confidence": confidence, "evidence": evidence}
        ),
    )


def test_verify_supported_updates_status_and_credibility(
    direct_vm, direct_deploy, direct_alice
):
    contract = direct_deploy("contracts/veritas.py")
    direct_vm.sender = direct_alice
    alice = to_hex(direct_alice)

    contract.submit_claim(CLAIM, URL)
    _setup_verdict_mocks(
        direct_vm,
        "supported",
        92,
        "The council approved the budget on Tuesday.",
        "City council minutes: the park budget was approved on Tuesday.",
    )

    contract.verify_claim("claim_0")

    claim = contract.get_claim("claim_0")
    assert claim["status"] == "supported"
    assert claim["confidence"] == 92
    assert claim["evidence"] == "The council approved the budget on Tuesday."

    credibility = contract.get_credibility(alice)
    assert credibility["supported"] == 1
    assert credibility["refuted"] == 0
    assert credibility["total_verified"] == 1
    assert credibility["credibility_score"] == 100


def test_verify_refuted_counts_against_credibility(
    direct_vm, direct_deploy, direct_alice
):
    contract = direct_deploy("contracts/veritas.py")
    direct_vm.sender = direct_alice
    alice = to_hex(direct_alice)

    contract.submit_claim(CLAIM, URL)
    _setup_verdict_mocks(
        direct_vm,
        "refuted",
        88,
        "The budget vote was postponed to next month.",
        "City council minutes: the budget vote was postponed.",
    )

    contract.verify_claim("claim_0")

    claim = contract.get_claim("claim_0")
    assert claim["status"] == "refuted"
    assert claim["confidence"] == 88

    credibility = contract.get_credibility(alice)
    assert credibility["supported"] == 0
    assert credibility["refuted"] == 1
    assert credibility["credibility_score"] == 0


def test_verify_insufficient_when_source_says_nothing(
    direct_vm, direct_deploy, direct_alice
):
    contract = direct_deploy("contracts/veritas.py")
    direct_vm.sender = direct_alice
    alice = to_hex(direct_alice)

    contract.submit_claim(CLAIM, URL)
    _setup_verdict_mocks(
        direct_vm, "insufficient", 40, "", "A page about local weather."
    )

    contract.verify_claim("claim_0")

    claim = contract.get_claim("claim_0")
    assert claim["status"] == "insufficient"
    assert claim["confidence"] == 40
    assert claim["evidence"] == ""

    # Insufficient verdicts do not move credibility either way.
    credibility = contract.get_credibility(alice)
    assert credibility["total_verified"] == 0


def test_verify_unknown_claim_fails(direct_vm, direct_deploy, direct_alice):
    contract = direct_deploy("contracts/veritas.py")
    direct_vm.sender = direct_alice

    with direct_vm.expect_revert("Claim does not exist"):
        contract.verify_claim("claim_99")


def test_verify_twice_fails(direct_vm, direct_deploy, direct_alice):
    contract = direct_deploy("contracts/veritas.py")
    direct_vm.sender = direct_alice

    contract.submit_claim(CLAIM, URL)
    _setup_verdict_mocks(
        direct_vm, "supported", 90, "Approved on Tuesday.", "Approved on Tuesday."
    )
    contract.verify_claim("claim_0")

    with direct_vm.expect_revert("Claim already verified"):
        contract.verify_claim("claim_0")


def test_mixed_credibility_score(direct_vm, direct_deploy, direct_alice):
    contract = direct_deploy("contracts/veritas.py")
    direct_vm.sender = direct_alice
    alice = to_hex(direct_alice)

    contract.submit_claim(CLAIM, URL)
    contract.submit_claim("A second claim about the budget vote.", URL)
    contract.submit_claim("A third claim about the budget vote.", URL)

    _setup_verdict_mocks(
        direct_vm, "supported", 90, "Approved.", "Approved."
    )
    contract.verify_claim("claim_0")
    direct_vm.clear_mocks()
    _setup_verdict_mocks(
        direct_vm, "supported", 80, "Approved.", "Approved."
    )
    contract.verify_claim("claim_1")
    direct_vm.clear_mocks()
    _setup_verdict_mocks(
        direct_vm, "refuted", 70, "Postponed.", "Postponed."
    )
    contract.verify_claim("claim_2")

    credibility = contract.get_credibility(alice)
    assert credibility["supported"] == 2
    assert credibility["refuted"] == 1
    assert credibility["total_verified"] == 3
    assert credibility["credibility_score"] == 66
