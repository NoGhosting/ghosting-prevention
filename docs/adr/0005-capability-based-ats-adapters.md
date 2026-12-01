# ADR-0005: Capability-based ATS adapters

**Status:** Accepted · **Date:** 2026-11-30

## Context

ATSs differ a lot. Some offer a pull API, some push webhooks, some both. Some expose configuration we could audit, most don't. The v0.1 interface required `sync()`, which forced every adapter to implement a full pull even when the ATS works better with webhooks.

## Decision

`AtsAdapter` (`packages/adapters/src/base.ts`) declares **capabilities**, and every method except `testConnection` is optional:

```ts
capabilities: { sync?: boolean; webhooks?: boolean; audit?: boolean }
sync?(config): Promise<AtsSyncResult>
parseWebhook?(webhook: { headers, body, rawBody? }, config): Promise<AtsEvent[]>
audit?(config): Promise<AuditFinding[]>
```

- Adapters only **translate** ATS data into canonical formats. They never write to the database; the backend passes their output to `IngestionService` ([ADR-0004](0004-canonical-model-single-write-path.md)).
- The backend checks the capability before calling a method and returns a clear error otherwise.
- Adapters register via `registerAdapter()`. Built-in: `demo`. The CSV parser is a reference implementation of the snapshot mapping.

## Alternatives considered

- **One mandatory `sync()`**: excludes webhook-first ATSs or forces fake implementations.
- **Separate interfaces per capability**: more type-safe, but a registry and UI that handle several adapter kinds is more work than optional methods plus a flag.
- **Adapters writing to the DB directly**: more flexible, but every adapter would re-implement deadlines and history rules.

## Consequences

- A minimal adapter is small: `testConnection` plus one capability.
- The [audit module](../../ROADMAP.md) can be built on `audit()` without changing other adapters.
- Not done yet (see ROADMAP 2.1): persistent per-tenant adapter config, and raw body access for webhook signature verification (`parseWebhook` currently gets `{}` as config).
