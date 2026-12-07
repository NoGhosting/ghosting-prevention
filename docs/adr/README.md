# Architecture Decision Records

Short records of significant technical decisions: the context, the decision, the alternatives we rejected, and the consequences. They explain *why* the code looks the way it does.

## Rules

- One decision per file: `NNNN-short-title.md`, numbered in order.
- Records are not rewritten once accepted. To change a decision, add a new ADR that **supersedes** the old one and update the old one's status.
- A pull request that changes architecture (data model principles, a new input path, auth, scheduling, a new infrastructure dependency) adds or supersedes an ADR. See [CONTRIBUTING.md](../../CONTRIBUTING.md).
- Template: [`0000-template.md`](0000-template.md).

Status values: `Proposed` · `Accepted` · `Superseded by ADR-NNNN` · `Deprecated`.

## Index

| # | Decision | Status |
|---|---|---|
| [0001](0001-record-architecture-decisions.md) | Record architecture decisions | Accepted |
| [0002](0002-monorepo-turborepo-npm-workspaces.md) | Monorepo with Turborepo and npm workspaces | Accepted |
| [0003](0003-shared-schema-multi-tenancy.md) | Shared-schema multi-tenancy scoped by `tenantId` | Accepted |
| [0004](0004-canonical-model-single-write-path.md) | Canonical model and a single write path (`IngestionService`) | Accepted |
| [0005](0005-capability-based-ats-adapters.md) | Capability-based ATS adapters | Accepted |
| [0006](0006-response-deadline-separate-from-scheduler-cursor.md) | Response deadline separate from the scheduler cursor | Accepted |
| [0007](0007-cron-scan-with-bullmq-workers.md) | Cron scan with BullMQ workers for notifications | Accepted |
| [0008](0008-per-tenant-api-keys.md) | Per-tenant API keys for external callers | Accepted |
| [0009](0009-csv-import-plain-body-own-parser.md) | CSV import as a plain-text body with an in-house parser | Accepted |
| [0010](0010-ats-owns-structure-policy-overlay.md) | The source owns pipeline structure; No Ghosting owns a policy overlay | Proposed |

Related product decision: [integration diagnosis](../integration-diagnosis.md) (why the MVP starts without an ATS). Product requirements: [PRD.md](../PRD.md).
