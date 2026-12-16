// Deploy Veritas to GenLayer Studionet with a throwaway test account.
// Usage: node deploy/deploy-studionet.mjs
// The account is generated fresh on every run and holds 0 GEN — on
// Studio v0.123+ the fee shortfall is credited by the network, so a
// zero-balance account can still deploy. Never use a funded or
// mainnet key here. The private key is printed nowhere and is
// discarded when the process exits.
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  createAccount,
  createClient,
  DEFAULT_FEES_DISTRIBUTION,
  generatePrivateKey,
} from "genlayer-js";
import { TransactionStatus } from "genlayer-js/types";
import { studionet } from "genlayer-js/chains";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const contractPath = path.resolve(__dirname, "..", "contracts", "veritas.py");

const privateKey = generatePrivateKey();
const account = createAccount(privateKey);
console.log(`Deployer (throwaway test account): ${account.address}`);

const client = createClient({ chain: studionet, account });
const code = new Uint8Array(readFileSync(contractPath));

// Zero feeValue reverts on studionet (FeeValueMustBeNonZero) — estimate.
const est = await client.estimateTransactionFees();
const txHash = await client.deployContract({
  code,
  args: [],
  fees: { distribution: est.distribution, feeValue: est.feeValue },
  // Skip eth_estimateGas: the VM egress proxy closes the connection
  // during the (slow) deploy simulation. 200k gas is the SDK default.
  gas: 200000n,
});
console.log(`Deploy tx hash: ${txHash}`);

const receipt = await client.waitForTransactionReceipt({
  hash: txHash,
  status: TransactionStatus.ACCEPTED,
  retries: 240,
  interval: 5000,
});
console.log(`Receipt status: ${receipt.statusName ?? receipt.status}`);
const address =
  receipt?.txDataDecoded?.contractAddress ?? receipt?.data?.contract_address;
console.log(`Contract deployed at address: ${address}`);
console.log(JSON.stringify(receipt, null, 2).slice(0, 2000));
