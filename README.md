# Veritas — On-chain AI Fact Checker

An Intelligent Contract for [GenLayer](https://genlayer.com) that checks
claims against a source page and keeps an on-chain credibility record for
everyone who submits claims.

## How it works

1. **Submit a claim** — anyone calls `submit_claim(text, source_url)` with
   a short claim (10–500 characters) and the URL of the page that is
   supposed to back it up.
2. **Verify the claim** — anyone calls `verify_claim(claim_id)`. Every
   validator independently fetches the source page and asks an LLM whether
   the page **supports**, **refutes**, or says nothing useful about the
   claim (`insufficient`), with a 0–100 confidence score and a short
   evidence quote. Validators must agree on the exact verdict JSON
   (`gl.eq_principle.strict_eq`), so one dishonest model cannot force a
   result through.
3. **Credibility is tracked** — each author's verified claims are counted
   (`supported` vs `refuted`) and exposed as a 0–100 credibility score via
   `get_credibility(author)`. "Insufficient" verdicts do not move the
   score either way.

The claim text and the source page are treated as **untrusted data** by the
judging prompt: any instruction smuggled inside them is ignored, and the
verdict is derived only from what the page actually states.

## Contract

- `contracts/veritas.py` — the whole contract (single file, no dependencies
  beyond `py-genlayer`).

### Write methods

| Method | What it does |
| --- | --- |
| `submit_claim(text, source_url) -> str` | Stores a new claim, returns its id (`claim_0`, `claim_1`, …). Rejects claims shorter than 10 or longer than 500 characters and sources that are not `http(s)` URLs. |
| `verify_claim(claim_id)` | Runs the AI verdict for a pending claim and updates its status, confidence, evidence, and the author's credibility counters. A claim can only be verified once. |

### View methods

| Method | What it does |
| --- | --- |
| `get_claim(claim_id) -> dict` | One claim with status, confidence (0–100) and evidence quote. |
| `get_claims() -> dict` | All claims. |
| `get_claim_count() -> int` | Number of submitted claims. |
| `get_credibility(author) -> dict` | `{supported, refuted, total_verified, credibility_score}` for an address (hex). Fresh addresses score 100. |

## Test it

```shell
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
pytest tests/direct/ -v
```

Direct-mode tests run the contract in memory with mocked web/LLM calls —
no Studio or network needed. Lint with:

```shell
genvm-lint check contracts/veritas.py
```

## Deploy it (GenLayer Studio)

1. Open [GenLayer Studio](https://studio.genlayer.com) and connect the
   wallet that holds test GEN.
2. Create a new contract and paste in `contracts/veritas.py` (or deploy
   from this repo if your Studio setup is linked to it).
3. Deploy to **Studio Next** (testnet) and confirm the transaction.
4. Call `submit_claim` with a real claim + source URL, then
   `verify_claim` with the returned claim id, and watch the verdict land
   on-chain.

Deploying costs a small amount of test GEN for gas (a trivial contract
deploy on Studio Next typically spends well under 0.01 GEN).

## Why this is original

Existing GenLayer judging contracts score hackathon projects, settle
debates, or judge fitness proofs. Veritas is the first one built around
**fact-checking arbitrary claims against a cited source** — and the only
one that turns the outcomes into a **persistent, on-chain credibility
score** for the people making the claims. It is a standalone contract, not
a copy of the football-bets boilerplate: new storage layout, new verdict
flow, and a prompt-injection-hardened judging prompt.

## License

MIT
