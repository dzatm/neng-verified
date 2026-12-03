// Create a fresh Concordium TESTNET identity + account, then request faucet CCD.
// Keys are stored ONLY in ~/workspace/user/concordium-testnet/ (mode 600).
// Identity attributes are fictional test data for the Concordium testnet test IDP.
import { writeFileSync, mkdirSync, existsSync, readFileSync } from 'node:fs';
import { generateMnemonic, mnemonicToSeedSync } from '@scure/bip39';
import { wordlist } from '@scure/bip39/wordlists/english.js';
import * as sdk from '@concordium/web-sdk';

const KEYDIR = process.env.HOME + '/workspace/user/concordium-testnet';
mkdirSync(KEYDIR, { recursive: true, mode: 0o700 });

const client = new sdk.ConcordiumGRPCWebClient('https://grpc.testnet.concordium.com', 20000);
const status = await client.getConsensusStatus();
const cryptoParams = await client.getCryptographicParameters(status.lastFinalizedBlock);
console.log('connected to testnet node');

const ips = await (await fetch('https://wallet-proxy.testnet.concordium.com/v1/ip_info')).json();
const ip = ips.find((i) => i.ipInfo.ipIdentity === 0);
console.log('IP:', ip.ipInfo.ipDescription.name);

const seedPhrase = existsSync(KEYDIR + '/seed-phrase.txt')
  ? readFileSync(KEYDIR + '/seed-phrase.txt', 'utf8').trim()
  : generateMnemonic(wordlist, 256);
const seedAsHex = Buffer.from(mnemonicToSeedSync(seedPhrase)).toString('hex');

let identityObject = existsSync(KEYDIR + '/identity-object.json')
  ? JSON.parse(readFileSync(KEYDIR + '/identity-object.json', 'utf8'))
  : null;

if (!identityObject) {
const identityRequest = sdk.createIdentityRequest({
  seed: seedAsHex,
  net: 'Testnet',
  identityIndex: 0,
  ipInfo: ip.ipInfo,
  globalContext: cryptoParams,
  arsInfos: ip.arsInfos,
  arThreshold: 1,
});
console.log('identity request created');

// Step 1: issuance start -> redirect to verifier
const redirectUri = 'https://example.com/callback';
const state = encodeURIComponent(JSON.stringify({ idObjectRequest: identityRequest }));
let res = await fetch(
  `${ip.metadata.issuanceStart}?state=${state}&redirect_uri=${encodeURIComponent(redirectUri)}`,
  { redirect: 'manual' }
);
const verifierUrl = res.headers.get('location');
console.log('verifier redirect:', res.status, verifierUrl?.slice(0, 100));

// Step 2: fetch verifier form, extract hidden fields
const page = await fetch(verifierUrl);
const html = await page.text();
const hidden = {};
for (const m of html.matchAll(/<input[^>]*type="hidden"[^>]*>/g)) {
  const name = m[0].match(/name="([^"]+)"/)?.[1];
  const value = m[0].match(/value="([^"]*)"/)?.[1];
  if (name) hidden[name] = value;
}
console.log('hidden fields:', Object.keys(hidden).join(', '));

// Step 3: submit fictional test attributes
const form = new URLSearchParams({
  ...hidden,
  firstName: 'Neng',
  lastName: 'Verified',
  sex: '2',
  dob: '2000-01-15',
  countryOfResidence: 'DK',
  nationality: 'DK',
  idDocType: '1',
  idDocNo: 'TEST-DOC-123456',
  idDocIssuer: 'DK',
  idDocIssuedAt: '2024-01-15',
  idDocExpiresAt: '2031-01-15',
  nationalIdNo: 'TEST-N-123456',
  taxIdNo: 'TEST-T-123456',
  expiry: '2031-01',
});
const submitUrl = new URL('/api/submit', verifierUrl).toString();
res = await fetch(submitUrl, {
  method: 'POST',
  headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
  body: form.toString(),
  redirect: 'manual',
});
console.log('submit status:', res.status, 'location:', res.headers.get('location'));
let body = await res.text();
if (res.status === 200) console.log('submit body:', body.slice(0, 400));

// Step 4: follow redirects until we reach redirect_uri (carries the token)
let url = res.headers.get('location');
let tokenUrl = null;
for (let hop = 0; hop < 6 && url; hop++) {
  if (url.startsWith(redirectUri)) {
    tokenUrl = url;
    console.log('reached redirect_uri:', url);
    break;
  }
  res = await fetch(url, { redirect: 'manual' });
  body = await res.text();
  console.log(`hop ${hop}:`, res.status, 'location:', res.headers.get('location')?.slice(0, 160));
  if (res.status === 200) {
    console.log('body:', body.slice(0, 400));
    break;
  }
  url = res.headers.get('location');
}

// Step 5: retrieve identity object using the token from redirect_uri
if (tokenUrl) {
  const u = new URL(tokenUrl);
  const fragment = new URLSearchParams(u.hash.replace(/^#/, ''));
  console.log('redirect params:', [...u.searchParams.keys()].join(', '), '| fragment:', [...fragment.keys()].join(', '));
  const token = u.searchParams.get('token') ?? u.searchParams.get('code');
  const candidates = [
    fragment.get('code_uri'),
    token ? `${ip.metadata.issuanceStart}/${token}` : null,
    token ? `https://id-service.testnet.concordium.com/api/v1/identity/${token}` : null,
    u.searchParams.get('identityObject'),
  ].filter(Boolean);
  for (const c of candidates) {
    console.log('fetching identity from:', c.slice(0, 120));
    const r = await fetch(c);
    const t = await r.text();
    console.log('  status', r.status, 'body:', t.slice(0, 300));
    try {
      const parsed = JSON.parse(t);
      const obj =
        parsed.token?.identityObject?.value ??
        parsed.token?.identityObject ??
        parsed.value ??
        parsed;
      if (obj?.attributeList) {
        identityObject = obj;
        break;
      }
    } catch {}
  }
}

if (!identityObject?.attributeList) {
  console.error('FAILED to obtain identity object');
  process.exit(1);
}

writeFileSync(KEYDIR + '/seed-phrase.txt', seedPhrase + '\n', { mode: 0o600 });
writeFileSync(KEYDIR + '/identity-object.json', JSON.stringify(identityObject, null, 2), { mode: 0o600 });
console.log('identity object obtained + saved');
} // end if (!identityObject) — issuance flow

// Step 6: deploy credential (create account)
const wallet = sdk.ConcordiumHdWallet.fromSeedPhrase(seedPhrase, 'Testnet');
const signingKey = wallet.getAccountSigningKey(0, 0, 0).toString('hex');
const publicKey = wallet.getAccountPublicKey(0, 0, 0).toString('hex');

const expiry = sdk.TransactionExpiry.fromEpochSeconds(Math.floor(Date.now() / 1000) + 3600);
const payload = sdk.createCredentialPayload(
  {
    ipInfo: ip.ipInfo,
    globalContext: cryptoParams,
    arsInfos: ip.arsInfos,
    idObject: identityObject,
    revealedAttributes: [],
    credNumber: 0,
    seedAsHex,
    net: 'Testnet',
    identityIndex: 0,
  },
  expiry
);

const signature = await sdk.signCredentialTransaction(payload, signingKey);
const accountAddress = sdk.getAccountAddress(payload.unsignedCdi.credId).toString();
console.log('account address:', accountAddress);

const rawPayload = sdk.serializeCredentialDeploymentPayload([signature], payload);
const txHash = await client.sendCredentialDeploymentTransaction(rawPayload, expiry);
console.log('credential deployment sent, tx hash:', txHash.toString());

writeFileSync(
  KEYDIR + '/account.json',
  JSON.stringify({ accountAddress, publicKey, signingKey, credId: payload.unsignedCdi.credId }, null, 2),
  { mode: 0o600 }
);

// Step 7: wait for account on chain, then faucet
for (let i = 0; i < 30; i++) {
  await new Promise((r) => setTimeout(r, 5000));
  try {
    const s2 = await client.getConsensusStatus();
    const info = await client.getAccountInfo(
      sdk.AccountAddress.fromBase58(accountAddress),
      s2.lastFinalizedBlock
    );
    if (info) {
      console.log('account on chain, balance (microCCD):', info.accountAmount.microCcdAmount.toString());
      break;
    }
  } catch (e) {
    if (i % 6 === 0) console.log('waiting for account…', e.message?.slice(0, 80));
  }
}

const faucet = await fetch(
  `https://wallet-proxy.testnet.concordium.com/v0/testnetGTUDrop/${accountAddress}`,
  { method: 'PUT' }
);
console.log('faucet status:', faucet.status, (await faucet.text()).slice(0, 200));

await new Promise((r) => setTimeout(r, 8000));
const s3 = await client.getConsensusStatus();
const info = await client.getAccountInfo(sdk.AccountAddress.fromBase58(accountAddress), s3.lastFinalizedBlock);
console.log('final balance (microCCD):', info.accountAmount.microCcdAmount.toString(), '=', Number(info.accountAmount.microCcdAmount) / 1e6, 'CCD');
console.log('DONE. Keys in', KEYDIR);
