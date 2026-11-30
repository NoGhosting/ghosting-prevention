// TODO: replace hardcoded tenant with auth context once real auth lands.
const TENANT_ID = "demo-tenant";

export async function api<T = unknown>(
  path: string,
  init: RequestInit = {},
): Promise<T> {
  const res = await fetch(`/api${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      "x-tenant-id": TENANT_ID,
      ...(init.headers ?? {}),
    },
  });
  if (!res.ok) {
    const text = await res.text().catch(() => res.statusText);
    throw new Error(`${res.status} ${text}`);
  }
  return res.json() as Promise<T>;
}

export interface IngestCounts {
  created: number;
  updated: number;
}

export interface ImportSummary {
  dryRun: boolean;
  rowCount?: number;
  recruiters: IngestCounts;
  pipelines: IngestCounts;
  stages: IngestCounts;
  candidates: IngestCounts;
  processes: IngestCounts & { stageChanges: number; closed: number };
  errors: Array<{ entity: string; atsId?: string; message: string }>;
}

/** POST a CSV file's text to the import endpoint. */
export function importCsv(csv: string, dryRun: boolean) {
  return api<ImportSummary>(`/import/csv?dryRun=${dryRun}`, {
    method: "POST",
    headers: { "Content-Type": "text/csv" },
    body: csv,
  });
}
