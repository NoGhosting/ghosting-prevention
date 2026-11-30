# CSV import

The fastest way to start without an ATS integration. Export candidates from your ATS (most have a "export to CSV/Excel" report) or keep a spreadsheet, and upload it in the dashboard (**Import CSV**) or through the API.

- Example file: [`examples/candidates.csv`](examples/candidates.csv)
- Template: `GET /api/import/csv/template`
- Parser: [`packages/adapters/src/csv/`](../packages/adapters/src/csv/)

## Columns

Header names are case-insensitive; spaces and dashes count as `_` (`Candidate Email` works).

| Column | Required | Description |
|---|---|---|
| `candidate_email` | ✅ | Candidate key within the tenant |
| `candidate_name` | ✅ | |
| `candidate_phone` | | |
| `candidate_id` | | External ID (lets webhooks refer to the candidate by `atsId`) |
| `pipeline` | ✅ | Job / requisition name. Created if it doesn't exist |
| `pipeline_id` | | External pipeline ID. Default: `csv:<slug of name>` |
| `stage` | ✅ | Stage name. Created if it doesn't exist in the pipeline |
| `stage_order` | | Position of the stage (0, 1, 2…). Omit to keep the existing order |
| `recruiter_email` | ✅ | Owner: gets reminders and nudges |
| `recruiter_name` | | |
| `manager_email` | | Recruiter's manager: gets escalations |
| `last_contact_at` | | Last recruiter→candidate contact, `YYYY-MM-DD`, ISO datetime, or `DD.MM.YYYY`. Starts the deadline clock; defaults to the import time for new candidates |
| `status` | | `active` (default), `hired`, `rejected`, `withdrawn`. Closed processes get no notifications |

Delimiter is detected automatically: `,`, `;` (Excel in PL/DE locales) or tab. Files are read as UTF-8 (a BOM is fine).

## How rows are applied

Every import is a **snapshot**: it goes through the same `IngestionService` as ATS adapters.

- **New candidate in a pipeline** → process created at the given stage, deadline = `last_contact_at` + stage SLA.
- **Stage changed** since the last import → stage history entry, the deadline restarts from now.
- **Same stage** → nothing changes; re-importing a file never rewinds `last_contact_at`.
- **Newer `last_contact_at`** → deadline restarts from that date (a `GHOSTED` process becomes active again).
- **`status` hired/rejected/withdrawn** → the process is closed. No Ghosting never reopens closed processes.
- **Invalid rows** (bad email, unknown status, duplicate candidate+pipeline, …) are skipped and reported with their line number. The rest is imported.
- **Missing required columns** → nothing is imported.

## API

```bash
# Preview (nothing is saved)
curl -X POST "http://localhost:3001/api/import/csv?dryRun=true" \
  -H "Authorization: Bearer $NG_API_KEY" \
  -H "Content-Type: text/csv" \
  --data-binary @docs/examples/candidates.csv

# Import
curl -X POST "http://localhost:3001/api/import/csv" \
  -H "Authorization: Bearer $NG_API_KEY" \
  -H "Content-Type: text/csv" \
  --data-binary @docs/examples/candidates.csv
```

The response counts what was (or would be) created and updated and lists row errors:

```json
{
  "dryRun": true,
  "rowCount": 5,
  "candidates": { "created": 5, "updated": 0 },
  "processes": { "created": 5, "updated": 0, "stageChanges": 0, "closed": 0 },
  "pipelines": { "created": 2, "updated": 0 },
  "stages": { "created": 4, "updated": 0 },
  "recruiters": { "created": 3, "updated": 0 },
  "errors": []
}
```

Max file size: 10 MB. For API keys see [webhooks.md](webhooks.md#authentication).
