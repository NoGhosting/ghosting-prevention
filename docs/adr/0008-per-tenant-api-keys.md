# ADR-0008: Per-tenant API keys for external callers

**Status:** Accepted · **Date:** 2026-11-30

## Context

Webhook endpoints are called by other systems (ATS webhooks, Zapier / Make flows, scripts). In v0.1 they trusted the `x-tenant-id` header, so anyone who knew or guessed a tenant id could write into that tenant. Real user authentication for the dashboard is a separate, bigger piece of work (see the [PRD](../PRD.md)).

## Decision

- Tenants create named **API keys** (`POST /api/api-keys`, dashboard **Settings → API keys**).
  - Format: `ng_` + 24 random bytes in base64url.
  - Only the **sha256 hash** and an 8-character prefix are stored. The plaintext is shown once.
  - Keys can be revoked; `lastUsedAt` is tracked.
- `TenantGuard` accepts `Authorization: Bearer ng_…` on every route and resolves the tenant from the key.
- Routes marked `@RequireApiKey()` (all `/api/webhooks/*`) **reject** `x-tenant-id`. External callers must use a key.

## Alternatives considered

- **Shared secret per tenant in config**: no rotation without downtime, no per-integration revocation.
- **OAuth2 client credentials**: the right long-term direction for enterprise integrations, but needs an auth server we don't have yet.
- **Hashing keys with bcrypt / argon2**: built for low-entropy passwords. Keys have 192 bits of randomness, so fast sha256 is safe and allows a unique-index lookup.

## Consequences

- **Breaking change** for v0.1 webhook users: they must send an API key.
- The dashboard still uses the `x-tenant-id` placeholder until real authentication lands. Don't expose the app to the internet (README warning, `SECURITY.md`).
- ATS-specific webhook **signature verification** is still needed on top of keys for adapters whose ATS signs payloads.
