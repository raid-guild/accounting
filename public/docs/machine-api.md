# RaidGuild Accounting Machine API

The RaidGuild Accounting Machine API provides paid, member-authorized access to
published accounting reports and complete active Hat Steward snapshots.

Discover the current endpoints, payment configuration, delegation registry, and
EIP-712 types at `/.well-known/agents.json`.

## Access flow

Every request requires:

1. An x402 payment accepted by the endpoint.
2. An EIP-712 request signed by the delegated agent.
3. A current onchain delegation from a RaidGuild member to that agent.
4. Current RaidGuild DAO shares held by the delegating wallet.
5. A unique, unexpired request nonce.

Nonces must contain 1-128 ASCII letters, numbers, dots, underscores, colons, or
hyphens.

The x402 wrapper verifies payment before invoking the endpoint and settles it
only after the endpoint returns a successful response. Authentication,
authorization, replay, rate-limit, and source-availability errors do not settle
payment.

## Shared payment configuration

All paid accounting endpoints use the same x402 network, facilitator, payee,
timeout, and `X402_ACCOUNTING_ENDPOINT_PRICE`.

## Published reports

`POST /api/machine/reports/quarters/{quarterId}`

Published-report requests use the `AccountingDataRequest` EIP-712 type
advertised in the agent capability manifest. The request body contains `auth`
and a supported `reportSlice`.

Only published, export-ready quarters are available.

## Active Hat Steward snapshot

`POST /api/machine/hat-stewards`

The endpoint returns all active member-visible Hat Steward data as one
versioned snapshot. It excludes archived mappings, admin notes, internal
database identifiers, mapping audit timestamps, and other admin-only fields.
The exact `hat-stewards-v1` response contract is published as
[`/docs/hat-stewards-v1.schema.json`](/docs/hat-stewards-v1.schema.json) and
linked from the capability manifest.

The request body contains only the authorization payload:

```json
{
  "auth": {
    "agent": "0x...",
    "delegator": "0x...",
    "nonce": "unique-client-generated-value",
    "expiresAt": 1785264000,
    "signature": "0x..."
  }
}
```

The signed `RaidGuildDataRequest` message uses these fixed values:

```json
{
  "method": "POST",
  "resource": "/api/machine/hat-stewards",
  "capabilityId": "raidguild.accounting.hat-stewards",
  "schemaVersion": "hat-stewards-v1"
}
```

The full signed message also contains `agent`, `delegator`, `nonce`,
`expiresAt`, and the delegation registry chain ID. Authorizations must expire
within five minutes.

### Successful snapshot

A successful `200` response contains:

- `schemaVersion` and `generatedAt`
- every active Hat, its mapped Safe, authorities, and responsibilities
- active Superfluid streams
- exact claimable balances and lifetime earnings
- projected quarterly funding grouped by token
- runway grouped by token
- source provenance
- the authorized agent and delegating member

Token quantities are decimal strings accompanied by their raw integer amount,
token address, symbol, and decimals.

### Completeness guarantee

The Hat Steward endpoint is complete-or-no-charge. If any required database,
Hats Protocol, IPFS, Hats module-authority, or Superfluid source cannot produce
the complete snapshot, the endpoint returns `503` with `Retry-After: 60`.

```json
{
  "error": {
    "code": "HAT_STEWARD_SNAPSHOT_UNAVAILABLE",
    "message": "A complete Hat Steward snapshot could not be produced.",
    "retryable": true,
    "unavailableSources": ["hatRoleDetails"]
  }
}
```

Because the response is unsuccessful, x402 payment is not settled.

## x402 payment handshake

An initial request without payment returns `402 Payment Required` and a
`Payment-Required` response header containing the x402 requirements. The client
selects an advertised requirement, creates the signed payment payload, and
retries the same request with the resulting `Payment-Signature` header. The
facilitator verifies the payment before the handler runs, and settlement occurs
only after a successful response.

## Common errors

- `402`: payment is required; use the `Payment-Required` header and retry
- `400`: malformed request or authorization expiry outside the allowed window
- `401`: invalid, expired, or unauthorized agent signature
- `403`: delegator is not a current RaidGuild member
- `409`: request nonce has already been used
- `429`: capability rate limit reached
- `503`: a complete Hat Steward snapshot is temporarily unavailable
