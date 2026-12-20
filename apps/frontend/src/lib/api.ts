// TODO: replace hardcoded tenant with auth context once real auth lands.
const TENANT_ID = "demo-tenant";

function authHeaders(): Record<string, string> {
  return { "x-tenant-id": TENANT_ID };
}

/** Download an authenticated text endpoint (e.g. a CSV export) as a file. */
export async function downloadFile(path: string, filename: string) {
  const res = await fetch(`/api${path}`, { headers: authHeaders() });
  if (!res.ok) throw new Error(`${res.status} ${await res.text()}`);
  const url = URL.createObjectURL(await res.blob());
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export async function api<T = unknown>(
  path: string,
  init: RequestInit = {},
): Promise<T> {
  const res = await fetch(`/api${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...authHeaders(),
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

/** Scan for due follow-ups now instead of waiting for the cron. */
export function runFollowUpCheck() {
  return api<{ scheduled: number }>("/follow-ups/trigger", { method: "POST", body: "{}" });
}

/** The recruiter got back to the candidate: restarts the response deadline. */
export function markContacted(candidatePipelineId: string) {
  return api(`/candidates/${candidatePipelineId}/contacted`, { method: "POST", body: "{}" });
}

/** POST a CSV file's text to the import endpoint. */
export function importCsv(csv: string, dryRun: boolean) {
  return api<ImportSummary>(`/import/csv?dryRun=${dryRun}`, {
    method: "POST",
    headers: { "Content-Type": "text/csv" },
    body: csv,
  });
}
