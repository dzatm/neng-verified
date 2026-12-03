// Create a second testnet account (credential #1 on the same identity) to act as the
// "buyer agent" in the x402 demo, and fund it from the main account.
import { writeFileSync, readFileSync, existsSync } from 'node:fs';
import { mnemonicToSeedSync } from '@scure/bip39';
import * as sdk from '@concordium/web-sdk';
import { client, loadAccount, sendTransferWithMemo, waitFinalized, getBalance } from '../lib/concordium.mjs';

const KEYDIR = process.env.HOME + '/workspace/user/concordium-testnet';
if (existsSync(KEYDIR + '/buyer-account.json')) {
  console.log('buyer account already exists');
  process.exit(0);
}

const seedPhrase = readFileSync(KEYDIR + '/seed-phrase.txt', 'utf8').trim();
const seedAsHex = Buffer.from(mnemonicToSeedSync(seedPhrase)).toString('hex');
const identityObject = JSON.parse(readFileSync(KEYDIR + '/identity-object.json', 'utf8'));

const status = await client.getConsensusStatus();
const cryptoParams = await client.getCryptographicParameters(status.lastFinalizedBlock);
const ips = await (await fetch('https://wallet-proxy.testnet.concordium.com/v1/ip_info')).json();
const ip = ips.find((i) => i.ipInfo.ipIdentity === 0);

const wallet = sdk.ConcordiumHdWallet.fromSeedPhrase(seedPhrase, 'Testnet');
const signingKey = wallet.getAccountSigningKey(0, 0, 1).toString('hex');
const publicKey = wallet.getAccountPublicKey(0, 0, 1).toString('hex');

const expiry = sdk.TransactionExpiry.fromEpochSeconds(Math.floor(Date.now() / 1000) + 3600);
const payload = sdk.createCredentialPayload(
  {
    ipInfo: ip.ipInfo,
    globalContext: cryptoParams,
    arsInfos: ip.arsInfos,
    idObject: identityObject,
    revealedAttributes: [],
    credNumber: 1,
    seedAsHex,
    net: 'Testnet',
    identityIndex: 0,
  },
  expiry
);
const signature = await sdk.signCredentialTransaction(payload, signingKey);
const buyerAddress = sdk.getAccountAddress(payload.unsignedCdi.credId).toString();
console.log('buyer address:', buyerAddress);

const rawPayload = sdk.serializeCredentialDeploymentPayload([signature], payload);
const txHash = await client.sendCredentialDeploymentTransaction(rawPayload, expiry);
console.log('credential tx:', txHash.toString());
await waitFinalized(txHash.toString());

writeFileSync(
  KEYDIR + '/buyer-account.json',
  JSON.stringify({ accountAddress: buyerAddress, publicKey, signingKey }, null, 2),
  { mode: 0o600 }
);

// Fund buyer with 100 CCD from main account
const main = loadAccount();
const fundTx = await sendTransferWithMemo({
  account: main,
  to: buyerAddress,
  microCcd: 100_000_000n,
  memo: 'neng-demo-fund-buyer',
});
console.log('fund tx:', fundTx);
await waitFinalized(fundTx);
console.log('buyer balance (microCCD):', (await getBalance(buyerAddress)).toString());
console.log('DONE');
