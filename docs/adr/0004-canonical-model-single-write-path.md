# ADR-0004: Canonical model and a single write path (`IngestionService`)

**Status:** Accepted · **Date:** 2026-11-30

## Context

In v0.1 the upsert logic (recruiters, pipelines, stages, candidates) lived inside `AdaptersService.sync()`. New sources (CSV import, webhook events) would each have needed their own copy, and deadlines, stage history and status rules would drift between them. The [integration diagnosis](../integration-diagnosis.md) concluded that the product has to work before any ATS integration exists.

## Decision

1. **One canonical model** ([domain-model.md](../domain-model.md)): candidate, process (`CandidatePipeline`), stage with SLA, response deadline, owner and escalation owner, stage history (`StageEvent`).
2. **Two canonical input formats** in `packages/shared`:
   - `AtsSyncResult`: a **snapshot** (pull sync, CSV import)
   - `AtsEvent`: a **delta** (`candidate.upserted`, `stage.changed`, `status.changed`, `recruiter.replied`)
3. **One write path**: `IngestionService` (`apps/backend/src/ingestion/`) with `applySnapshot` and `applyEvents`. Every source (adapter sync, CSV, webhooks, the dashboard's "contacted" button) goes through it.

Rules enforced there, so every source gets them:

- A snapshot is applied in one transaction. Dry run = the same transaction rolled back, so the preview is exactly what a real import would do.
- Events are applied one at a time, each in its own transaction, and results are reported per event.
- A stage change writes a `StageEvent` and restarts the response deadline.
- Terminal statuses (`HIRED`, `REJECTED`, `WITHDRAWN`) are never reopened.
- Problems with single records become errors in the summary; they don't fail the whole import.

## Alternatives considered

- **Per-source write logic**: fastest to build, guaranteed to drift.
- **Only events, snapshots converted to events**: one format, but a snapshot can't express "this is the full state". Validation and dry-run per file become harder.
- **Event sourcing (store events, project state)**: full audit trail, but much more complexity than an MVP needs. `StageEvent` covers the history we report on.

## Consequences

- Deadlines, history and reports work identically for CSV, webhooks and adapters.
- Adapter authors only map data ([ADR-0005](0005-capability-based-ats-adapters.md)).
- `IngestionService` is the most critical code in the backend. Its behaviour is covered by specs and must stay that way.
- Large snapshots run in a single transaction (timeout 120 s). Very large imports may need batching later.
