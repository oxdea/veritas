// ── Veritas frontend config ─────────────────────────────────────────────
// To go live after deploying contracts/veritas.py, fill in CONTRACT_ADDRESS
// below (one line) and redeploy this folder. Everything else stays the same.
// While CONTRACT_ADDRESS is empty the app runs in clearly-labelled DEMO mode:
// the full transaction lifecycle is simulated locally, nothing is on-chain.
window.VERITAS_CONFIG = {
  CONTRACT_ADDRESS: "0xa9bCf9aa9C16EFaE8d32BD39E1b1f720A15386b6", // studionet, deployed 16 Dec 2026
  CHAIN: "studionet", // genlayer-js chain name: studionet | testnetBradbury | testnetClarke
  EXPLORER_TX_URL: "", // e.g. "https://explorer.example/tx/" — tx hashes link here when set
  GENLAYER_JS_CDN: "https://esm.sh/genlayer-js@2.2.0",
};
