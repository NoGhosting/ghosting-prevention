import type { CandidateStatus, IngestSource, Prisma } from "@no-ghosting/db";
import type { AtsSyncError, ClosedStatus } from "@no-ghosting/shared";

export type Db = Prisma.TransactionClient;

/** Statuses set by the source system. No Ghosting never reopens these. */
export const TERMINAL: ReadonlySet<CandidateStatus> = new Set([
  "HIRED",
  "REJECTED",
  "WITHDRAWN",
]);

export interface IngestCounts {
  created: number;
  updated: number;
}

export interface IngestionSummary {
  dryRun: boolean;
  recruiters: IngestCounts;
  pipelines: IngestCounts;
  stages: IngestCounts;
  candidates: IngestCounts;
  processes: IngestCounts & { stageChanges: number; closed: number };
  errors: AtsSyncError[];
}

export interface IngestOptions {
  source: IngestSource;
  /** Adapter id or input name stored on new pipelines ("demo", "csv", "api"). */
  origin: string;
  dryRun?: boolean;
}

export interface EventResult {
  index: number;
  eventId?: string;
  type: string;
  status: "applied" | "skipped" | "error";
  message?: string;
  candidatePipelineId?: string;
}

export type PlaceOutcome = "created" | "stageChanged" | "closed" | "updated" | "unchanged";

export interface PlaceInput {
  candidateId: string;
  pipelineId: string;
  stageId: string;
  /** undefined = keep current, null = unassign */
  recruiterId?: string | null;
  lastContactAt?: Date;
  status?: ClosedStatus;
  occurredAt: Date;
  source: IngestSource;
}

/** Expected, user-facing failure of a single event or row. */
export class IngestError extends Error {}

export function emptySummary(dryRun: boolean): IngestionSummary {
  const c = () => ({ created: 0, updated: 0 });
  return {
    dryRun,
    recruiters: c(),
    pipelines: c(),
    stages: c(),
    candidates: c(),
    processes: { ...c(), stageChanges: 0, closed: 0 },
    errors: [],
  };
}

