// Append-only, hash-chained audit log for agent actions.
// Each record commits to the previous record's hash, so any tampering breaks the chain.
// Designed to support EU AI Act Article 12 record keeping: who did what, when, with what
// inputs/outputs, in a tamper-evident sequence. The chain head can be anchored on-chain
// with a Concordium RegisterData transaction (see scripts/anchor-audit.mjs).
import { createHash } from 'node:crypto';
import { appendFileSync, readFileSync, existsSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

export const AUDIT_PATH = new URL('../data/audit-log.jsonl', import.meta.url).pathname;

function hashRecord(prevHash, record) {
  return createHash('sha256').update(prevHash + JSON.stringify(record)).digest('hex');
}

export function readLog(path = AUDIT_PATH) {
  if (!existsSync(path)) return [];
  return readFileSync(path, 'utf8')
    .split('\n')
    .filter(Boolean)
    .map((l) => JSON.parse(l));
}

export function appendAudit(action, details, path = AUDIT_PATH) {
  mkdirSync(dirname(path), { recursive: true });
  const log = readLog(path);
  const prevHash = log.length ? log[log.length - 1].hash : 'GENESIS';
  const record = {
    seq: log.length,
    ts: new Date().toISOString(),
    action,
    details,
    prevHash,
  };
  record.hash = hashRecord(prevHash, record);
  appendFileSync(path, JSON.stringify(record) + '\n');
  return record;
}

export function verifyLog(path = AUDIT_PATH) {
  const log = readLog(path);
  let prevHash = 'GENESIS';
  for (const [i, record] of log.entries()) {
    if (record.prevHash !== prevHash) return { ok: false, at: i, reason: 'prevHash mismatch' };
    const { hash, ...rest } = record;
    if (hashRecord(prevHash, rest) !== hash) return { ok: false, at: i, reason: 'hash mismatch' };
    prevHash = hash;
  }
  return { ok: true, records: log.length, head: prevHash };
}
