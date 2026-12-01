# ADR-0003: Shared-schema multi-tenancy scoped by `tenantId`

**Status:** Accepted (recorded retroactively) · **Date:** 2026-12-01

## Context

No Ghosting must run both **self-hosted** (one company) and as **SaaS** (many companies). Candidate data is personal data; one company must never see another's.

## Decision

All companies share one database schema. `Tenant` is the root entity; every tenant-owned record is reachable from a `tenantId` (directly, or through its pipeline). Every query is scoped by the tenant resolved from the request:

- dashboard: `x-tenant-id` header (placeholder until real auth, see [PRD](../PRD.md) and [ROADMAP](../../ROADMAP.md))
- external callers: the tenant of the API key ([ADR-0008](0008-per-tenant-api-keys.md))

Services verify ownership before writes, e.g. `assertStageBelongsToTenant` in `follow-ups.service.ts`.

## Alternatives considered

- **Schema or database per tenant**: strong isolation, but migrations and connection management multiply with every customer. Overkill at this stage.
- **Single-tenant only**: simpler, but would need a rewrite for SaaS.
- **PostgreSQL row-level security**: a stronger guarantee; may be added later as defence in depth. Today it complicates Prisma usage.

## Consequences

- Self-hosted installs are just one tenant.
- Isolation depends on discipline in every query. Missing a `tenantId` filter is a cross-tenant data leak, so tests and reviews must check scoping, and `SECURITY.md` lists cross-tenant access as in scope.
- Revisit (RLS or per-tenant databases) if an enterprise customer requires physical isolation.
