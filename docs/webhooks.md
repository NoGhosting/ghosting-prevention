# Webhooks & REST API

Push changes from any system (an ATS webhook, a Zapier / Make / Power Automate flow, a cron script) into No Ghosting. This is the "API adapter": anything that can send an HTTP request can keep No Ghosting in sync without a dedicated ATS integration.

## Authentication

All `/api/webhooks/*` endpoints require a per-tenant **API key**:

```
Authorization: Bearer ng_…
```

- Create and revoke keys in the dashboard (**Settings → API keys**) or via `POST /api/api-keys {"name": "Zapier"}`. The key is shown once; only its hash is stored.
- `npm run db:seed` prints a key for the demo tenant.
- The dashboard's `x-tenant-id` header is **not** accepted on webhook routes. API keys also work on every other endpoint (e.g. `POST /api/import/csv`).

## `POST /api/webhooks/events`

Body: `{ "events": [ … ] }` with 1–500 events. Each event is validated and applied independently, in order.

### Event types

Common optional fields: `eventId` (echoed back in the response), `occurredAt` (ISO 8601, defaults to now).

References:
- `candidate`: `{ "atsId": "…" }` or `{ "email": "…" }`
- `pipeline`: `{ "atsId": "…" }` or `{ "name": "…" }`. Optional unless the candidate is in several open pipelines.

| `type` | Fields | Effect |
|---|---|---|
| `candidate.upserted` | `candidate {email, name, phone?, atsId?}`, `pipeline`, `stage`, `recruiter? {email, name?, atsId?}` | Creates/updates the candidate and places them at the stage. Pipeline (by name) and stage are created if missing. |
| `stage.changed` | `candidate`, `pipeline?`, `stage` (name, case-insensitive) | Moves the candidate, records history, **restarts the response deadline**. Unknown stages are rejected (no auto-create, so typos don't add stages). |
| `status.changed` | `candidate`, `pipeline?`, `status`: `HIRED` \| `REJECTED` \| `WITHDRAWN` | Closes the process; no more notifications. |
| `recruiter.replied` | `candidate`, `pipeline?` | Recruiter contacted the candidate: **restarts the response deadline**, reopens `GHOSTED`. |

Closed processes (`HIRED`, `REJECTED`, `WITHDRAWN`) are never reopened; events for them are reported as `skipped`.

### Example

```bash
curl -X POST http://localhost:3001/api/webhooks/events \
  -H "Authorization: Bearer $NG_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{
    "events": [
      {
        "eventId": "evt-1",
        "type": "candidate.upserted",
        "candidate": { "email": "jan.kowalski@example.com", "name": "Jan Kowalski" },
        "pipeline": { "name": "Backend Engineer" },
        "stage": "Applied",
        "recruiter": { "email": "maria@example.com", "name": "Maria" }
      },
      {
        "eventId": "evt-2",
        "type": "stage.changed",
        "candidate": { "email": "jan.kowalski@example.com" },
        "stage": "Phone Screen",
        "occurredAt": "2026-11-30T09:00:00Z"
      }
    ]
  }'
```

### Response

Always HTTP 200 when the body is well-formed; check each result:

```json
{
  "received": 2,
  "applied": 2,
  "skipped": 0,
  "failed": 0,
  "results": [
    { "index": 0, "eventId": "evt-1", "type": "candidate.upserted", "status": "applied", "message": "created", "candidatePipelineId": "cm…" },
    { "index": 1, "eventId": "evt-2", "type": "stage.changed", "status": "applied", "message": "moved to Phone Screen", "candidatePipelineId": "cm…" }
  ]
}
```

`status` is `applied`, `skipped` (nothing to change, e.g. already at that stage) or `error` (with `message`, e.g. `Stage "Onsite" not found. Known stages: Applied, Phone Screen`).

HTTP 400 for a malformed body (no `events` array, more than 500 events); HTTP 401 for a missing or revoked key.

## `POST /api/webhooks/:adapterId`

Raw webhook from a specific ATS. The adapter's `parseWebhook()` verifies and translates the payload into the events above. Only adapters with the `webhooks` capability accept it. See [CONTRIBUTING.md](../CONTRIBUTING.md#adding-an-ats-adapter).

## Legacy: `POST /api/webhooks/ats/recruiter-replied`

v0.1 endpoint, kept for compatibility: `{ "candidatePipelineId": "…" }` or `{ "candidateAtsId": "…" }`. Equivalent to a `recruiter.replied` event. Now also requires an API key.
