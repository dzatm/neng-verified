// Concordium testnet helpers: node client, contract updates, transfers, finalization waits.
import { readFileSync } from 'node:fs';
import * as sdk from '@concordium/web-sdk';

export const client = new sdk.ConcordiumGRPCWebClient('https://grpc.testnet.concordium.com', 20000);

export function loadAccount() {
  return JSON.parse(
    readFileSync(process.env.HOME + '/workspace/user/concordium-testnet/account.json', 'utf8')
  );
}

export async function nextNonce(address) {
  const { nonce } = await client.getNextAccountNonce(sdk.AccountAddress.fromBase58(address));
  return nonce;
}

export async function sendContractUpdate({ account, contractIndex, receiveName, parameterHex, energy }) {
  const signer = sdk.buildBasicAccountSigner(account.signingKey);
  const nonce = await nextNonce(account.accountAddress);
  const tx = sdk.Transaction.updateContract(
    {
      amount: sdk.CcdAmount.fromMicroCcd(0n),
      address: sdk.ContractAddress.create(BigInt(contractIndex), 0n),
      receiveName: sdk.ReceiveName.fromString(receiveName),
      message: sdk.Parameter.fromHexString(parameterHex),
    },
    sdk.Energy.create(BigInt(energy))
  ).addMetadata({
    sender: sdk.AccountAddress.fromBase58(account.accountAddress),
    nonce,
    expiry: sdk.TransactionExpiry.futureMinutes(10),
  });
  const finalized = await sdk.Transaction.signAndFinalize(tx.build(), signer);
  const hash = await client.sendTransaction(finalized);
  return hash.toString();
}

export async function sendTransferWithMemo({ account, to, microCcd, memo }) {
  const signer = sdk.buildBasicAccountSigner(account.signingKey);
  const nonce = await nextNonce(account.accountAddress);
  const tx = sdk.Transaction.transfer({
    amount: sdk.CcdAmount.fromMicroCcd(BigInt(microCcd)),
    toAddress: sdk.AccountAddress.fromBase58(to),
    memo: new sdk.DataBlob(new TextEncoder().encode(memo).buffer),
  }).addMetadata({
    sender: sdk.AccountAddress.fromBase58(account.accountAddress),
    nonce,
    expiry: sdk.TransactionExpiry.futureMinutes(10),
  });
  const finalized = await sdk.Transaction.signAndFinalize(tx.build(), signer);
  const hash = await client.sendTransaction(finalized);
  return hash.toString();
}

export async function sendRegisterData({ account, dataHex }) {
  const signer = sdk.buildBasicAccountSigner(account.signingKey);
  const nonce = await nextNonce(account.accountAddress);
  const bytes = Uint8Array.from(Buffer.from(dataHex, 'hex'));
  const tx = sdk.Transaction.registerData({
    data: new sdk.DataBlob(bytes.buffer),
  }).addMetadata({
    sender: sdk.AccountAddress.fromBase58(account.accountAddress),
    nonce,
    expiry: sdk.TransactionExpiry.futureMinutes(10),
  });
  const finalized = await sdk.Transaction.signAndFinalize(tx.build(), signer);
  const hash = await client.sendTransaction(finalized);
  return hash.toString();
}

export async function waitFinalized(txHash, timeoutMs = 180000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const status = await client.getBlockItemStatus(sdk.TransactionHash.fromHexString(txHash));
    if (status?.status === 'finalized') return status;
    await new Promise((r) => setTimeout(r, 4000));
  }
  throw new Error('Transaction not finalized in time: ' + txHash);
}

export async function getBalance(address) {
  const s = await client.getConsensusStatus();
  const info = await client.getAccountInfo(sdk.AccountAddress.fromBase58(address), s.lastFinalizedBlock);
  return info.accountAmount.microCcdAmount;
}
