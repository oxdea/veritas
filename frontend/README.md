# Veritas frontend

Thin single-page frontend for the Veritas Intelligent Contract
(`contracts/veritas.py` in https://github.com/oxdea/veritas).
Static HTML/CSS/JS, no build step, no framework.

## Run locally

```bash
cd frontend
python3 -m http.server 8000
# open http://localhost:8000
```

## Demo mode vs live mode

- **Demo mode** (default): `CONTRACT_ADDRESS` in `config.js` is empty.
  The full lifecycle — submit → validator consensus → verdict — is simulated
  in the browser with seeded sample claims, and labelled DEMO everywhere.
  Nothing is written on-chain.
- **Live mode**: after deploying the contract, set one line in `config.js`:

  ```js
  CONTRACT_ADDRESS: "0x...",   // deployed Veritas address
  CHAIN: "studionet",          // or testnetBradbury / testnetClarke
  EXPLORER_TX_URL: "https://.../tx/",  // optional, links tx hashes
  ```

  The app then loads genlayer-js from CDN, connects the visitor's wallet
  (`window.ethereum`), and calls the real contract:
  `submit_claim(text, source_url)`, `verify_claim(claim_id)`,
  `get_claim(claim_id)`, `get_claim_count()`, `get_credibility(author)`,
  waiting for each transaction receipt (ACCEPTED) before moving on.

## Host it (website for the Builder Projects submission)

Any static host works — copy this folder as-is:

- **GitHub Pages**: commit `frontend/` to the repo, enable Pages on that folder/branch.
- **Netlify / Vercel / Cloudflare Pages**: drag-and-drop or connect the repo,
  publish directory = `frontend`, no build command.

Then put the hosted URL in the submission's Website field, deploy the
contract, plug the address into `config.js`, redeploy the site, run one
real claim end-to-end, and record a short demo video of that flow.
