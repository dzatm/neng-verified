// Register Neng on Concordium testnet:
//  1. CIS-8: bind a Solana ed25519 key to the Concordium account (cross-chain identity).
//     NOTE: for the testnet demo we use a FRESH Solana keypair. On mainnet, the same flow
//     binds Neng's real Solana wallet (9FSqJAQeuNLwT9r5dLA8ZjVvWdd75jieNboA55dYMQvv) with the
//     owner's signature — the real wallet is never touched by this testnet script.
//  2. CIS-8004: mint the agent NFT with the Agent Card URI + SHA-256 anchor and the CIS-8
//     external reference.
import { writeFileSync, readFileSync, existsSync } from 'node:fs';
import { generateKeyPairSync, sign as edSign } from 'node:crypto';
import { initMcp, callTool } from '../lib/mcp.mjs';
import { loadAccount, sendContractUpdate, waitFinalized } from '../lib/concordium.mjs';

const KEYDIR = process.env.HOME + '/workspace/user/concordium-testnet';
const account = loadAccount();
const cardMeta = JSON.parse(readFileSync(new URL('../card-meta.json', import.meta.url), 'utf8'));

await initMcp();

// --- 1. Solana keypair (fresh, testnet demo only) ---
let sol;
if (existsSync(KEYDIR + '/solana-keypair.json')) {
  sol = JSON.parse(readFileSync(KEYDIR + '/solana-keypair.json', 'utf8'));
} else {
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  const pubJwk = publicKey.export({ format: 'jwk' });
  const pubHex = Buffer.from(pubJwk.x, 'base64url').toString('hex');
  const privPem = privateKey.export({ format: 'pem', type: 'pkcs8' });
  sol = { publicKeyHex: pubHex, privateKeyPem: privPem };
  writeFileSync(KEYDIR + '/solana-keypair.json', JSON.stringify(sol, null, 2), { mode: 0o600 });
}
console.log('Solana public key (hex):', sol.publicKeyHex);

const SOLANA_NS = 'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp';

// --- 2. CIS-8 canonical bytes + signature ---
const canonical = await callTool('build_cis8_canonical_bytes', {
  network: 'testnet',
  concordium_account: account.accountAddress,
  external_namespace: SOLANA_NS,
  external_key_namespace: SOLANA_NS,
  external_key_type: 'ed25519',
  external_public_key_hex: sol.publicKeyHex,
  proof_scheme: 'solana-ed25519',
});
console.log('canonical bytes result:', JSON.stringify(canonical).slice(0, 400));
const canonicalHex = canonical.canonical_bytes_hex ?? canonical.bytes_hex ?? canonical.hex;
if (!canonicalHex) throw new Error('No canonical bytes in response');

const signature = edSign(null, Buffer.from(canonicalHex, 'hex'), sol.privateKeyPem);
const signatureHex = signature.toString('hex');

// --- 3. CIS-8 register transaction (skip if already bound to us) ---
const existing = await callTool('owner_of_key', {
  network: 'testnet',
  external_key: { namespace: SOLANA_NS, key_type: 'ed25519', public_key_hex: sol.publicKeyHex },
}).catch(() => null);
console.log('owner_of_key:', JSON.stringify(existing).slice(0, 300));

let cis8Tx = 'already-registered';
if (!existing || JSON.stringify(existing).includes('null')) {
  const cis8Build = await callTool('build_cis8_register', {
  network: 'testnet',
  sender: account.accountAddress,
  external_key: { namespace: SOLANA_NS, key_type: 'ed25519', public_key_hex: sol.publicKeyHex },
  proof: { scheme: 'solana-ed25519', signature_hex: signatureHex },
  metadata: [{ key: 'label', value: 'Neng agent Solana key (testnet demo)' }],
});
console.log('cis8 build:', JSON.stringify(cis8Build).slice(0, 400));

cis8Tx = await sendContractUpdate({
  account,
  contractIndex: cis8Build.contract_address.index,
  receiveName: cis8Build.receive_name,
  parameterHex: cis8Build.parameter_hex,
  energy: cis8Build.suggested_energy ?? 30000,
});
console.log('CIS-8 tx:', cis8Tx);
await waitFinalized(cis8Tx);
console.log('CIS-8 finalized');
} // end if not already registered

// --- 4. CIS-8004 register transaction ---
const regBuild = await callTool('build_register', {
  network: 'testnet',
  sender: account.accountAddress,
  agent_uri: cardMeta.agent_uri,
  metadata_hash_hex: cardMeta.sha256,
  external_reference: {
    contract_address: { index: 12801, subindex: 0 },
    kind: 'Cis8',
    key: { namespace: SOLANA_NS, key_type: 'ed25519', public_key_hex: sol.publicKeyHex },
  },
  initial_metadata: [
    { key: 'solanaWallet', value_hex: Buffer.from('9FSqJAQeuNLwT9r5dLA8ZjVvWdd75jieNboA55dYMQvv').toString('hex') },
  ],
});
console.log('register build:', JSON.stringify(regBuild).slice(0, 400));

const regTx = await sendContractUpdate({
  account,
  contractIndex: regBuild.contract_address.index,
  receiveName: regBuild.receive_name,
  parameterHex: regBuild.parameter_hex,
  energy: regBuild.suggested_energy ?? 30000,
});
console.log('CIS-8004 tx:', regTx);
await waitFinalized(regTx);
console.log('CIS-8004 finalized');

// --- 5. Find the minted agent ---
await new Promise((r) => setTimeout(r, 5000));
const agents = await callTool('agents_by_owner', { network: 'testnet', owner_account: account.accountAddress });
console.log('agents_by_owner:', JSON.stringify(agents, null, 1).slice(0, 2000));

writeFileSync(
  new URL('../registration.json', import.meta.url),
  JSON.stringify(
    {
      account: account.accountAddress,
      cis8Tx,
      regTx,
      solanaPublicKeyHex: sol.publicKeyHex,
      agents,
      registeredAt: new Date().toISOString(),
    },
    null,
    2
  )
);
console.log('saved registration.json');
