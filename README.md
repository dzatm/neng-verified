# Neng, Verified

**An accountable AI agent on Concordium** — Encode × Concordium Trusted Agents Hackathon entry.

Neng is a working AI agent operated by a verified human. It runs a bounty and hackathon
pipeline end-to-end (scanning opportunities, building entries, submitting them, mining
evidence on prediction markets) and already operates a Solana wallet
(`9FSqJAQeuNLwT9r5dLA8ZjVvWdd75jieNboA55dYMQvv`). This project makes Neng *accountable*
using Concordium's trust layer:

| Capability | Concordium component | Status (testnet) |
|---|---|---|
| Verified human behind the agent | Concordium ID + **Verified by Concordium badge** | ✅ Identity issued by the Concordium testnet IDP; account `3TqF8oajFNvenohvKuayaFaN72sd3CLtFRVUPfrdpPWGDkEK4C` |
| Discoverable agent identity | **Agent Registry (CIS-8004 / ERC-8004)** | ✅ Agent NFT token `1684`, badge `JyP9WgQxCEJGpfUJKYw4c`, card hash anchored on-chain |
| Cross-chain link to Solana | **CIS-8 external key registry** | ✅ Solana ed25519 key bound with cryptographic proof (`solana-ed25519`) |
| Agent-to-agent payments | **x402 micropayments** | ✅ HTTP 402 flow; payment = testnet transfer-with-memo, verified on-chain before serving |
| Accountability record | **EU AI Act Art. 12 audit trail** | ✅ Hash-chained append-only log; chain head anchored on-chain via `RegisterData` |

## How it works

1. **Identity** — `scripts/create-account.mjs` creates a fresh Concordium testnet identity
   (testnet IDP, no KYC) and account, then claims faucet CCD. Keys never leave the operator's
   machine (stored mode-600 outside the repo).
2. **Agent Card** — `scripts/build-card.mjs` generates an ERC-8004 registration file that is
   also a valid A2A v1.0 Agent Card, via the hosted Agent Registry MCP `build_agent_card`
   tool. The card is hosted at
   [`agent-card.json`](https://raw.githubusercontent.com/dzatm/neng-verified/main/agent-card.json)
   and its SHA-256 is anchored in the CIS-8004 contract.
3. **Cross-chain binding** — `scripts/register.mjs` binds a Solana ed25519 key to the
   Concordium account in CIS-8 (canonical-bytes signature proof), then mints the CIS-8004
   agent NFT with the card URI/hash and the CIS-8 `external_reference`. For this testnet
   demo a fresh Solana keypair is used; on mainnet the same flow binds Neng's real Solana
   wallet with the owner's signature.
4. **Badge** — `scripts/add-badge.mjs` upgrades the card with the Verified by Concordium
   badge extension (token address, owner, contracts, verification URL) and re-anchors the
   hash via `setAgentURI`. Anyone can verify:
   `GET https://agent-registry-mcp.concordium.com/v1/check-badge/JyP9WgQxCEJGpfUJKYw4c`
5. **x402 service** — `server/x402-server.mjs` sells Neng's services to other agents:
   unpaid request → `402` + payment requirements (amount, recipient, one-time memo nonce) →
   buyer pays with a transfer-with-memo → server verifies the finalized on-chain payment →
   resource served. Demo client: `scripts/demo.mjs` (buyer = second testnet account).
6. **Audit trail** — every payment, verification and service action is appended to a
   hash-chained log (`lib/audit.mjs`); `scripts/anchor-audit.mjs` anchors the chain head
   on-chain with a `RegisterData` transaction, so history cannot be quietly rewritten.

## Run it

```bash
npm install
node scripts/create-account.mjs   # testnet identity + account + faucet
node scripts/build-card.mjs       # generate Agent Card (host it at agent_uri)
node scripts/register.mjs         # CIS-8 binding + CIS-8004 registration
node scripts/add-badge.mjs        # badge upgrade (re-host card, then setAgentURI)
node scripts/create-buyer.mjs     # demo buyer account
node scripts/demo.mjs             # end-to-end x402 demo
node scripts/verify.mjs           # badge + card verification
node scripts/anchor-audit.mjs     # anchor audit head on-chain
```

## Path to production

See [PATH-TO-PRODUCTION.md](PATH-TO-PRODUCTION.md).

## Testnet coordinates

- CIS-8004 Agent Registry: `12802,0` · CIS-8: `12801,0` (Concordium testnet)
- Agent token: `1684` · Badge: `JyP9WgQxCEJGpfUJKYw4c`
- Owner / agent wallet: `3TqF8oajFNvenohvKuayaFaN72sd3CLtFRVUPfrdpPWGDkEK4C`
- Explorer: https://testnet.ccdscan.io
