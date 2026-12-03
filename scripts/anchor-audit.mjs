// Anchor the audit log's chain head on Concordium testnet (RegisterData transaction),
// so the off-chain audit trail has an on-chain, timestamped commitment.
import { loadAccount, sendRegisterData, waitFinalized } from '../lib/concordium.mjs';
import { verifyLog, appendAudit } from '../lib/audit.mjs';

const account = loadAccount();
const v = verifyLog();
console.log('audit verification:', v);
if (!v.ok) throw new Error('Audit chain broken — refusing to anchor');

const dataHex = Buffer.from('neng-audit-head:' + v.head).toString('hex');
const tx = await sendRegisterData({ account, dataHex });
console.log('anchor tx:', tx);
await waitFinalized(tx);
appendAudit('audit.anchored', { tx, head: v.head, records: v.records });
console.log('anchored. explorer: https://testnet.ccdscan.io/transactions/' + tx);
