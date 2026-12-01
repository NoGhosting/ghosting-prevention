# Contributing to No Ghosting

Thanks for your interest! The project is in early access, so issues, ideas and feedback from people working with real recruiting pipelines are just as valuable as code.

## Getting started

Follow the [Quick start](README.md#quick-start) to run the stack locally, then:

```bash
npm run build   # build all packages
npm test        # run the test suite
```

## Workflow

1. Open an issue first for anything bigger than a small fix, so we can agree on the approach.
2. Branch off `dev` (not `main`): `feat/short-description`, `fix/short-description`.
3. Keep every commit green: `npm run build && npm test` must pass.
4. Open a pull request against `dev`. CI runs the build and tests automatically.
5. Changing the architecture (data model principles, a new input path, auth, scheduling, a new infrastructure dependency)? Add an [ADR](docs/adr/README.md) in the same PR. New product scope should match the [PRD](docs/PRD.md), or the PR should update it.

## Commit messages

We use [Conventional Commits](https://www.conventionalcommits.org/):

```
feat(adapters): add Greenhouse adapter
fix(follow-ups): count ignored nudges toward maxAttempts
docs(readme): clarify webhook payload
```

Types: `feat`, `fix`, `refactor`, `test`, `docs`, `ci`, `chore`.

## Adding an ATS adapter

Adapters are the most valuable contribution: each one connects No Ghosting to another ATS. Check [ROADMAP.md](ROADMAP.md#2-integrations) for what's planned.

### How adapters fit in

An adapter **only translates data**. It maps one ATS onto two canonical formats from [`packages/shared/src/types.ts`](packages/shared/src/types.ts):

| Format | Meaning | Produced by |
|---|---|---|
| `AtsSyncResult` | Full **snapshot**: pipelines + stages, recruiters (+ `managerEmail`), candidates | `sync()` (pull) |
| `AtsEvent[]` | Individual **changes**: `candidate.upserted`, `stage.changed`, `status.changed`, `recruiter.replied` | `parseWebhook()` (push) |

Everything after that is shared and not your concern: persisting, matching existing records, stage history, deadlines, reminders, escalation and reporting all happen in the backend's `IngestionService` ([`apps/backend/src/ingestion/`](apps/backend/src/ingestion/)). Read [docs/domain-model.md](docs/domain-model.md) to see what your data turns into.

Two reference implementations:
- [`demo-adapter.ts`](packages/adapters/src/demo-adapter.ts): the minimal `sync` adapter
- [`csv/`](packages/adapters/src/csv/): a real mapping from messy input to `AtsSyncResult`, with per-row errors and tests

### The interface

```typescript
export interface AtsAdapter {
  readonly id: string;                 // "recruitee", "taleo", …
  readonly name: string;               // "Recruitee"
  readonly capabilities: { sync?: boolean; webhooks?: boolean; audit?: boolean };

  testConnection(config): Promise<boolean>;
  sync?(config): Promise<AtsSyncResult>;
  parseWebhook?(webhook: { headers; body; rawBody? }, config): Promise<AtsEvent[]>;
  audit?(config): Promise<AuditFinding[]>;   // planned module, see ROADMAP
}
```

Implement only what the ATS supports and declare it in `capabilities`. The backend never calls a method whose capability isn't set.

### Steps

1. Create `packages/adapters/src/<ats-id>/` with `<ats-id>-adapter.ts`, a mapping module, and tests.
2. **`testConnection(config)`**: call a cheap authenticated endpoint and return `true`/`false`. Don't throw on wrong credentials.
3. **`sync(config)`** (if the ATS has a list API):
   - Jobs/requisitions become `pipelines`; their workflow steps become `stages` (`order` = position).
   - Users who own candidates become `recruiters`. Add `managerEmail` if the ATS knows the hierarchy; it's used for escalation.
   - Applications become `candidates` with `pipelineAtsId`, `currentStage` (the stage's `atsId`), `assignedRecruiterAtsId` (or `assignedRecruiterEmail`), and `lastContactAt` if the ATS tracks the last outbound message.
   - Hired / rejected / withdrawn applications: set `status`. No Ghosting stops monitoring them.
   - Problems with single records go into `errors` (`{ entity, atsId, message }`). Don't throw; one bad record must not break the sync.
   - Paginate and respect rate limits.
4. **`parseWebhook(webhook, config)`** (if the ATS sends webhooks):
   - **Verify the signature first** (HMAC with the webhook secret from `config`, using `rawBody`). Throw on a bad signature.
   - Map each payload to zero or more `AtsEvent`s. Return `[]` for event types you don't care about.
   - Set `eventId` (the ATS's delivery id) and `occurredAt` (when the change happened in the ATS, not when it arrived).
   - The backend exposes it at `POST /api/webhooks/<ats-id>`.
5. Export it from [`packages/adapters/src/index.ts`](packages/adapters/src/index.ts) and register it in [`apps/backend/src/adapters/adapters.service.ts`](apps/backend/src/adapters/adapters.service.ts) with `registerAdapter()`.
6. Document it in `docs/adapters/<ats-id>.md`: required credentials and scopes, how to create them in the ATS, field mapping, webhook setup, and known limitations.

### Testing

- **No live API calls in tests or CI.** Record real (anonymized) API responses and webhook payloads as JSON fixtures next to the tests, and test the mapping functions on them.
- Cover at least: a normal snapshot, pagination, a closed application (`status`), a record with missing data (should land in `errors`), webhook signature valid/invalid, and an ignored webhook type.
- `packages/adapters` uses Jest: `npm test -w @no-ghosting/adapters`.
- To try it end-to-end: run the stack, then `POST /api/adapters/sync` with `{ "adapterId": "<id>", "config": {…}, "dryRun": true }` to preview what would be imported.

### Checklist before opening the PR

- [ ] `capabilities` matches the implemented methods
- [ ] Credentials only come from `config`; nothing ATS-specific is hardcoded, nothing secret is logged
- [ ] Per-record problems are reported in `errors`, not thrown
- [ ] Webhook signatures are verified (if `webhooks`)
- [ ] Fixture-based tests, no network access in tests
- [ ] `docs/adapters/<id>.md` written
- [ ] `npm run build && npm test` passes

Never commit real API credentials or unanonymized candidate data.

## Questions

Open an issue, or reach out directly: contact details are in the [README](README.md#-built-by).
