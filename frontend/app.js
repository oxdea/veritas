"use strict";
/* Veritas frontend.
   Contract interface (contracts/veritas.py):
     submit_claim(text, source_url) -> claim_id ("claim_N")   [write]
     verify_claim(claim_id)                                   [write]
     get_claim(claim_id) -> {id, author, text, source_url,
                             status, evidence, confidence}    [view]
     get_claim_count() -> int                                 [view]
     get_credibility(author) -> {author, supported, refuted,
                                 total_verified, credibility_score} [view]
   Live mode talks to the contract through genlayer-js (loaded from CDN).
   Demo mode (no CONTRACT_ADDRESS in config.js) simulates the exact same
   lifecycle locally and is labelled as such everywhere. */

const CFG = window.VERITAS_CONFIG || {};
const LIVE = Boolean(CFG.CONTRACT_ADDRESS);
const $ = (id) => document.getElementById(id);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const short = (a) => (a && a.length > 14 ? a.slice(0, 8) + "…" + a.slice(-6) : a || "–");

let walletAddress = null;
let client = null; // genlayer-js client, live mode only

// ── Mode badge / banner ──────────────────────────────────────────────────
if (LIVE) {
  $("modeBadge").textContent = "LIVE · " + (CFG.CHAIN || "studionet");
  $("modeBadge").className = "badge badge-live";
} else {
  $("demoBanner").hidden = false;
}

// ── Lifecycle stepper ────────────────────────────────────────────────────
function setStep(step, state) {
  const li = document.querySelector(`#lifecycle li[data-step="${step}"]`);
  if (!li) return;
  li.dataset.state = state;
  li.querySelector(".state").textContent = state;
}
function resetSteps() {
  ["submit", "verify", "verdict"].forEach((s) => setStep(s, "idle"));
  $("txLog").innerHTML = "";
}
function logTx(label, hash) {
  const div = document.createElement("div");
  if (hash && CFG.EXPLORER_TX_URL) {
    div.innerHTML = `${label}: <a href="${CFG.EXPLORER_TX_URL}${hash}" target="_blank" rel="noopener noreferrer" class="mono">${short(hash)}</a>`;
  } else if (hash) {
    div.innerHTML = `${label}: <span class="mono">${short(hash)}</span>`;
  } else {
    div.textContent = label;
  }
  $("txLog").appendChild(div);
}

// ── Demo engine (simulated, clearly labelled) ────────────────────────────
const DEMO_AUTHOR = "0xDea00000000000000000000000000000000demo";
const demoStore = new Map();
let demoSeq = 0;
const demoCred = { supported: 2, refuted: 1 };

const PRESETS = {
  supported: {
    text: "GenLayer's Clarke testnet is described as the mainnet release candidate.",
    url: "https://www.genlayer.com/",
    verdict: "supported", confidence: 87,
    evidence: "Clarke — the mainnet release candidate (simulated evidence quote).",
  },
  refuted: {
    text: "The $GEN token has been trading on mainnet since 2023.",
    url: "https://www.genlayer.com/",
    verdict: "refuted", confidence: 92,
    evidence: "$GEN is live — launch announced this December (simulated evidence quote).",
  },
  insufficient: {
    text: "Veritas will win every GenLayer builder round it enters.",
    url: "https://example.com/unrelated-page",
    verdict: "insufficient", confidence: 34,
    evidence: "",
  },
};

function demoVerdictFor(text) {
  for (const p of Object.values(PRESETS)) if (p.text === text) return p;
  // Deterministic pseudo-verdict for free-typed demo claims.
  let h = 0;
  for (const c of text) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  const verdicts = ["supported", "refuted", "insufficient"];
  const verdict = verdicts[h % 3];
  return {
    verdict,
    confidence: 45 + (h % 50),
    evidence: verdict === "insufficient" ? "" : "Simulated evidence quote from the source page (demo mode).",
  };
}

async function demoSubmit(text, url) {
  const id = "claim_" + demoSeq++;
  demoStore.set(id, {
    id, author: DEMO_AUTHOR, text, source_url: url,
    status: "pending", evidence: "", confidence: 0,
  });
  return id;
}
async function demoVerify(id) {
  const claim = demoStore.get(id);
  if (!claim) throw new Error("Claim does not exist");
  if (claim.status !== "pending") throw new Error("Claim already verified");
  const v = demoVerdictFor(claim.text);
  claim.status = v.verdict;
  claim.confidence = v.confidence;
  claim.evidence = v.evidence;
  if (v.verdict === "supported") demoCred.supported++;
  if (v.verdict === "refuted") demoCred.refuted++;
}
async function demoGetClaim(id) {
  const claim = demoStore.get(id);
  if (!claim) throw new Error("Claim does not exist");
  return { ...claim };
}
async function demoGetCredibility(author) {
  const total = demoCred.supported + demoCred.refuted;
  return {
    author, supported: demoCred.supported, refuted: demoCred.refuted,
    total_verified: total,
    credibility_score: total === 0 ? 100 : Math.floor((demoCred.supported * 100) / total),
  };
}

// Seed demo history so "Recent claims" is not empty.
(function seedDemo() {
  if (LIVE) return;
  const seeds = [
    { text: "Intelligent Contracts can fetch live web data during consensus.", url: "https://docs.genlayer.com/", status: "supported", confidence: 94, evidence: "Validators independently fetch the source page (simulated)." },
    { text: "Veritas verdicts are decided by a single validator.", url: "https://docs.genlayer.com/", status: "refuted", confidence: 96, evidence: "Validators must agree on the exact verdict (simulated)." },
    { text: "The moon landing was filmed in a studio.", url: "https://example.com/off-topic", status: "insufficient", confidence: 28, evidence: "" },
  ];
  for (const s of seeds) {
    const id = "claim_" + demoSeq++;
    demoStore.set(id, { id, author: DEMO_AUTHOR, text: s.text, source_url: s.url, status: s.status, evidence: s.evidence, confidence: s.confidence });
  }
})();

// ── Live engine (genlayer-js) ────────────────────────────────────────────
async function getClient() {
  if (client) return client;
  const base = CFG.GENLAYER_JS_CDN || "https://esm.sh/genlayer-js@2.2.0";
  const [sdk, chains] = await Promise.all([
    import(/* @vite-ignore */ base),
    import(/* @vite-ignore */ base + "/chains"),
  ]);
  const chain = chains[CFG.CHAIN || "studionet"];
  if (!chain) throw new Error("Unknown chain in config.js: " + CFG.CHAIN);
  const config = { chain };
  if (walletAddress && window.ethereum) {
    config.account = walletAddress;
    config.provider = window.ethereum;
  }
  client = sdk.createClient(config);
  client.__sdk = sdk;
  return client;
}

async function liveWrite(functionName, args) {
  const c = await getClient();
  // Studionet rejects zero feeValue (FeeValueMustBeNonZero) — estimate first.
  const est = await c.estimateTransactionFees();
  const hash = await c.writeContract({
    address: CFG.CONTRACT_ADDRESS, functionName, args, value: 0n,
    fees: { distribution: est.distribution, feeValue: est.feeValue },
  });
  return hash;
}
async function liveWait(hash) {
  const c = await getClient();
  const { TransactionStatus } = await import(
    /* @vite-ignore */ (CFG.GENLAYER_JS_CDN || "https://esm.sh/genlayer-js@2.2.0") + "/types"
  ).catch(() => ({ TransactionStatus: null }));
  return c.waitForTransactionReceipt({
    hash,
    ...(TransactionStatus ? { status: TransactionStatus.ACCEPTED } : {}),
    retries: 240, interval: 5000,
    // Full receipt carries consensus_data.leader_receipt, whose result is
    // the value submit_claim returned — the authoritative claim ID.
    fullTransaction: true,
  });
}

// Extract the claim ID a successful submit_claim transaction returned.
// The leader receipt result is base64: one status byte (0 = return)
// followed by calldata-encoded return value. Some SDK paths pre-decode it
// into {status: "return", payload: {readable: '"claim_N"'}} instead.
// Never derive the ID from get_claim_count read before submitting: a
// concurrent submission can take that ID first (reviewer finding,
// 16 Dec 2026), and the UI would then verify someone else's claim.
function claimIdFromReceipt(receipt) {
  const receipts = receipt?.consensus_data?.leader_receipt;
  const list = Array.isArray(receipts) ? receipts : receipts ? [receipts] : [];
  for (const entry of list) {
    const result = entry?.result;
    const candidates = [];
    if (typeof result === "string") {
      candidates.push(result);
      try {
        const raw = Uint8Array.from(atob(result), (c) => c.charCodeAt(0));
        const decode = client?.__sdk?.abi?.calldata?.decode;
        if (raw[0] === 0 && decode) candidates.push(decode(raw.slice(1)));
      } catch { /* not base64 calldata; try next candidate */ }
    } else if (result && typeof result === "object") {
      candidates.push(result.payload?.readable, result.readable, result.payload);
    }
    for (const candidate of candidates) {
      if (typeof candidate !== "string") continue;
      const trimmed = candidate.trim();
      if (/^"?claim_\d+"?$/.test(trimmed)) return trimmed.replace(/"/g, "");
    }
  }
  return null;
}

async function readClaim(id) {
  return plain(await liveRead("get_claim", [id]));
}

// Fallback only if the receipt carries no decodable return value: find the
// claim this wallet just stored by matching author + exact text + source
// URL in post-submit state. Still never the pre-submit count.
async function findOwnClaim(text, url) {
  if (!walletAddress) return null;
  for (let attempt = 0; attempt < 5; attempt++) {
    const count = Number(plain(await liveRead("get_claim_count", [])));
    for (let i = count - 1; i >= 0 && i >= count - 50; i--) {
      const id = "claim_" + i;
      try {
        const claim = await readClaim(id);
        if (
          String(claim.author).toLowerCase() === walletAddress.toLowerCase() &&
          claim.text === text &&
          claim.source_url === url
        ) return id;
      } catch { /* unreadable claim; keep scanning */ }
    }
    await sleep(2000);
  }
  return null;
}
async function liveRead(functionName, args) {
  const c = await getClient();
  return c.readContract({ address: CFG.CONTRACT_ADDRESS, functionName, args });
}

// Normalise genlayer-js return values (Map / bigint) into plain objects.
function plain(v) {
  if (v instanceof Map) return Object.fromEntries([...v.entries()].map(([k, val]) => [k, plain(val)]));
  if (typeof v === "bigint") return Number(v);
  if (Array.isArray(v)) return v.map(plain);
  if (v && typeof v === "object") {
    return Object.fromEntries(Object.entries(v).map(([k, val]) => [k, plain(val)]));
  }
  return v;
}

// ── Unified contract API ─────────────────────────────────────────────────
const api = {
  async submitClaim(text, url, onTx) {
    if (!LIVE) {
      await sleep(700);
      const id = await demoSubmit(text, url);
      onTx && onTx("submit_claim (simulated)", null);
      return id;
    }
    const hash = await liveWrite("submit_claim", [text, url]);
    onTx && onTx("submit_claim tx", hash);
    const receipt = await liveWait(hash);
    // Use the claim ID assigned by the successful submit transaction
    // itself. Reading get_claim_count before submitting races with other
    // authors: their claim can take that ID, and this UI would verify
    // and display their claim while ours stays pending.
    const claimId = claimIdFromReceipt(receipt) || (await findOwnClaim(text, url));
    if (!claimId) {
      throw new Error(
        "Submit was accepted but its claim ID could not be read from the " +
        "transaction receipt. Not verifying any other claim."
      );
    }
    // Final guard before verify_claim: the claim must be this wallet's,
    // with the exact text and source just submitted.
    let claim = null;
    for (let attempt = 0; attempt < 5 && !claim; attempt++) {
      try { claim = await readClaim(claimId); }
      catch { await sleep(2000); }
    }
    if (
      !claim ||
      (walletAddress &&
        String(claim.author).toLowerCase() !== walletAddress.toLowerCase()) ||
      claim.text !== text ||
      claim.source_url !== url
    ) {
      throw new Error(
        "Claim ID from the submit transaction does not match this wallet's " +
        "submitted claim. Not verifying it."
      );
    }
    return claimId;
  },
  async verifyClaim(id, onTx) {
    if (!LIVE) {
      await sleep(1600); // simulate fetch + LLM judging + consensus
      await demoVerify(id);
      onTx && onTx("verify_claim (simulated consensus)", null);
      return;
    }
    const hash = await liveWrite("verify_claim", [id]);
    onTx && onTx("verify_claim tx", hash);
    await liveWait(hash);
  },
  async getClaim(id) {
    return LIVE ? plain(await liveRead("get_claim", [id])) : demoGetClaim(id);
  },
  async getCredibility(author) {
    return LIVE ? plain(await liveRead("get_credibility", [author])) : demoGetCredibility(author);
  },
  async recentClaims(limit = 5) {
    if (!LIVE) return [...demoStore.values()].slice(-limit).reverse();
    const count = Number(plain(await liveRead("get_claim_count", [])));
    const ids = [];
    for (let i = count - 1; i >= 0 && ids.length < limit; i--) ids.push("claim_" + i);
    const claims = [];
    for (const id of ids) {
      try { claims.push(await api.getClaim(id)); } catch { /* skip unreadable */ }
    }
    return claims;
  },
};

// ── Rendering ────────────────────────────────────────────────────────────
function renderVerdict(claim, cred) {
  $("verdictEmpty").hidden = true;
  $("verdictBody").hidden = false;
  const pill = $("verdictPill");
  pill.textContent = claim.status + (LIVE ? "" : " · demo");
  pill.className = "pill " + claim.status;
  $("verdictId").textContent = claim.id;
  $("verdictClaim").textContent = "“" + claim.text + "”";
  $("verdictEvidence").textContent = claim.evidence ? "“" + claim.evidence + "”" : "";
  $("confidenceBar").style.width = (claim.confidence || 0) + "%";
  $("confidenceVal").textContent = (claim.confidence ?? "–") + "/100";
  $("verdictAuthor").textContent = short(claim.author);
  const src = $("verdictSource");
  src.href = claim.source_url;
  src.textContent = claim.source_url;
  $("verdictCred").textContent = cred
    ? `${cred.credibility_score}/100 (${cred.supported} supported · ${cred.refuted} refuted)`
    : "–";
}

async function renderRecent() {
  const list = $("recentList");
  try {
    const claims = await api.recentClaims(5);
    if (!claims.length) {
      list.innerHTML = '<p class="muted">No claims yet — be the first.</p>';
      return;
    }
    list.innerHTML = "";
    for (const c of claims) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "recent-item";
      btn.innerHTML = `<span class="pill ${c.status}">${c.status}</span>
        <span class="txt"></span>
        <span class="conf">${c.id} · conf ${c.confidence ?? "–"}</span>`;
      btn.querySelector(".txt").textContent = c.text;
      btn.addEventListener("click", async () => {
        renderVerdict(c, await api.getCredibility(c.author).catch(() => null));
        $("verdictCard").scrollIntoView({ behavior: "smooth", block: "center" });
      });
      list.appendChild(btn);
    }
  } catch (err) {
    list.innerHTML = '<p class="muted">Could not load recent claims: ' + escapeHtml(err.message) + "</p>";
  }
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  }[c]));
}

// ── Wallet connect ───────────────────────────────────────────────────────
$("connectBtn").addEventListener("click", async () => {
  const btn = $("connectBtn");
  if (!window.ethereum) {
    btn.textContent = LIVE ? "No wallet found" : "Demo — no wallet needed";
    setTimeout(() => (btn.textContent = "Connect wallet"), 2600);
    return;
  }
  try {
    const accounts = await window.ethereum.request({ method: "eth_requestAccounts" });
    walletAddress = accounts[0];
    client = null; // rebuild client bound to the wallet
    btn.textContent = short(walletAddress);
  } catch {
    btn.textContent = "Connection rejected";
    setTimeout(() => (btn.textContent = "Connect wallet"), 2600);
  }
});

// ── Form handling ────────────────────────────────────────────────────────
$("claimText").addEventListener("input", (e) => {
  $("claimCount").textContent = e.target.value.length;
});
document.querySelectorAll("[data-preset]").forEach((chip) => {
  chip.addEventListener("click", () => {
    const p = PRESETS[chip.dataset.preset];
    $("claimText").value = p.text;
    $("sourceUrl").value = p.url;
    $("claimCount").textContent = p.text.length;
    $("formError").hidden = true;
  });
});

function validate(text, url) {
  // Mirrors the contract's own checks in submit_claim.
  if (text.length < 10 || text.length > 500) return "Claim must be 10–500 characters.";
  if (url.length > 500 || !/^https?:\/\//.test(url)) return "Source must be an http(s) URL up to 500 characters.";
  return null;
}

$("claimForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const text = $("claimText").value.trim();
  const url = $("sourceUrl").value.trim();
  const err = validate(text, url);
  const errEl = $("formError");
  if (err) {
    errEl.textContent = err;
    errEl.hidden = false;
    return;
  }
  errEl.hidden = true;
  if (LIVE && !walletAddress) {
    errEl.textContent = "Connect your wallet first — writes need a signer.";
    errEl.hidden = false;
    return;
  }
  const btn = $("submitBtn");
  btn.disabled = true;
  btn.textContent = LIVE ? "Waiting for consensus…" : "Simulating consensus…";
  resetSteps();
  try {
    setStep("submit", "pending");
    const claimId = await api.submitClaim(text, url, logTx);
    setStep("submit", "done");

    setStep("verify", "pending");
    await sleep(LIVE ? 0 : 400);
    setStep("verify", "confirming");
    await api.verifyClaim(claimId, logTx);
    setStep("verify", "done");

    setStep("verdict", "pending");
    const claim = await api.getClaim(claimId);
    const cred = await api.getCredibility(claim.author).catch(() => null);
    renderVerdict(claim, cred);
    setStep("verdict", "done");
    renderRecent();
  } catch (ex) {
    const active = document.querySelector('#lifecycle li[data-state="pending"], #lifecycle li[data-state="confirming"]');
    if (active) setStep(active.dataset.step, "error");
    errEl.textContent = "Failed: " + (ex && ex.message ? ex.message : String(ex));
    errEl.hidden = false;
  } finally {
    btn.disabled = false;
    btn.textContent = "Submit & verify claim";
  }
});

$("lookupForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const id = $("lookupId").value.trim();
  const out = $("lookupResult");
  if (!id) return;
  out.textContent = "Loading…";
  try {
    const claim = await api.getClaim(id);
    renderVerdict(claim, await api.getCredibility(claim.author).catch(() => null));
    out.textContent = "";
  } catch (ex) {
    out.textContent = "Not found: " + (ex.message || ex);
  }
});

$("credForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const addr = $("credAddr").value.trim();
  const out = $("lookupResult");
  if (!addr) return;
  out.textContent = "Loading…";
  try {
    const cred = await api.getCredibility(addr);
    out.textContent = `Credibility ${cred.credibility_score}/100 — ${cred.supported} supported, ${cred.refuted} refuted, ${cred.total_verified} verified.`;
  } catch (ex) {
    out.textContent = "Failed: " + (ex.message || ex);
  }
});

renderRecent();
