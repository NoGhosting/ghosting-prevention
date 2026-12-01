# ADR-0009: CSV import as a plain-text body with an in-house parser

**Status:** Accepted · **Date:** 2026-11-30

## Context

CSV import is the main way a pilot starts ([integration diagnosis](../integration-diagnosis.md)). Exports come from different ATSs and from Excel. Polish Excel uses `;` as the separator, files may have quoted fields with newlines, and dates may be `DD.MM.YYYY`. Users need to see what an import will do before it changes anything.

## Decision

- `POST /api/import/csv?dryRun=true|false` takes the file as the **request body** (`Content-Type: text/csv` or `text/plain`, up to 10 MB). A Fastify content-type parser is registered in `main.ts`.
- `packages/adapters/src/csv/` has a **dependency-free RFC 4180 parser**:
  - auto-detects `,` `;` or tab as the separator;
  - maps rows onto an `AtsSyncResult` snapshot that goes through `IngestionService` ([ADR-0004](0004-canonical-model-single-write-path.md)).
- Pipelines get stable ids `csv:<slug>`, so re-importing the same file is idempotent.
- Row problems are reported with line numbers and don't stop the import. Missing required columns fail the whole file.
- `GET /api/import/csv/template` serves the header and an example row. The format is documented in [csv-import.md](../csv-import.md).

## Alternatives considered

- **`multipart/form-data` upload**: the browser default, but it needs a multipart plugin and is clumsier to script (`curl --data-binary @file.csv` is simpler).
- **`csv-parse` or `papaparse`**: mature libraries, but one more dependency in the adapters package for a small, well-tested piece of code (delimiter detection is the only extra).
- **Excel (`.xlsx`) import**: convenient for users, but heavy dependencies. Exporting to CSV is a small step.

## Consequences

- Scripted imports are one `curl` line with an API key.
- We own the parser's edge cases. They're covered by specs (quotes, multiline fields, BOM, separators).
- The 10 MB limit (~tens of thousands of rows) is enough for pilots. Larger files would need streaming and batched transactions.
