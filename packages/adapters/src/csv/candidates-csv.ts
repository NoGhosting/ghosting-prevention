import type {
  AtsCandidate,
  AtsPipeline,
  AtsRecruiterWithManager,
  AtsSyncError,
  AtsSyncResult,
  ClosedStatus,
} from "@no-ghosting/shared";
import { parseCsv } from "./parse-csv";

/** Columns of the candidate import file. `*` in docs = required. */
export const CSV_COLUMNS = [
  "candidate_email",
  "candidate_name",
  "candidate_phone",
  "candidate_id",
  "pipeline",
  "pipeline_id",
  "stage",
  "stage_order",
  "recruiter_email",
  "recruiter_name",
  "manager_email",
  "last_contact_at",
  "status",
] as const;

export const REQUIRED_CSV_COLUMNS = [
  "candidate_email",
  "candidate_name",
  "pipeline",
  "stage",
  "recruiter_email",
] as const;

type Column = (typeof CSV_COLUMNS)[number];

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const CLOSED: Record<string, ClosedStatus> = {
  hired: "HIRED",
  rejected: "REJECTED",
  withdrawn: "WITHDRAWN",
};

export interface CsvImportResult extends AtsSyncResult {
  /** Data rows read (header excluded). */
  rowCount: number;
}

/** A downloadable template: header plus one example row. */
export function csvTemplate(): string {
  const example: Record<Column, string> = {
    candidate_email: "jan.kowalski@example.com",
    candidate_name: "Jan Kowalski",
    candidate_phone: "+48600100200",
    candidate_id: "",
    pipeline: "Backend Engineer",
    pipeline_id: "",
    stage: "Phone Screen",
    stage_order: "1",
    recruiter_email: "maria@example.com",
    recruiter_name: "Maria Recruiter",
    manager_email: "head.of.talent@example.com",
    last_contact_at: "2026-11-20",
    status: "",
  };
  return `${CSV_COLUMNS.join(",")}\n${CSV_COLUMNS.map((c) => example[c]).join(",")}\n`;
}

/**
 * Turn a candidate CSV export into a snapshot. Never throws on bad data:
 * problems are reported in `errors` with their 1-based line number, and the
 * offending row is skipped.
 */
export function parseCandidatesCsv(text: string): CsvImportResult {
  const errors: AtsSyncError[] = [];
  const rows = parseCsv(text);
  const empty = { pipelines: [], recruiters: [], candidates: [], errors, rowCount: 0 };
  if (rows.length === 0) {
    errors.push({ entity: "csv", message: "File is empty" });
    return empty;
  }

  const header = rows[0].map(normalizeHeader);
  const missing = REQUIRED_CSV_COLUMNS.filter((c) => !header.includes(c));
  if (missing.length > 0) {
    errors.push({
      entity: "csv",
      message: `Missing required column(s): ${missing.join(", ")}`,
    });
    return { ...empty, rowCount: rows.length - 1 };
  }
  const idx = (c: Column) => header.indexOf(c);

  const pipelines = new Map<string, AtsPipeline>();
  const recruiters = new Map<string, AtsRecruiterWithManager>();
  const candidates: AtsCandidate[] = [];
  const seen = new Map<string, number>(); // email|pipeline -> line

  rows.slice(1).forEach((cells, i) => {
    const line = i + 2;
    const get = (c: Column) => {
      const j = idx(c);
      return j >= 0 ? (cells[j] ?? "").trim() : "";
    };
    const fail = (message: string) =>
      errors.push({ entity: "row", atsId: `line ${line}`, message });

    const email = get("candidate_email").toLowerCase();
    const name = get("candidate_name");
    const pipelineName = get("pipeline");
    const stageName = get("stage");
    const recruiterEmail = get("recruiter_email").toLowerCase();

    const problems: string[] = [];
    if (!EMAIL_RE.test(email)) problems.push(`invalid candidate_email "${email}"`);
    if (!name) problems.push("candidate_name is empty");
    if (!pipelineName) problems.push("pipeline is empty");
    if (!stageName) problems.push("stage is empty");
    if (!EMAIL_RE.test(recruiterEmail)) {
      problems.push(`invalid recruiter_email "${recruiterEmail}"`);
    }

    const managerEmail = get("manager_email").toLowerCase();
    if (managerEmail && !EMAIL_RE.test(managerEmail)) {
      problems.push(`invalid manager_email "${managerEmail}"`);
    }

    const rawDate = get("last_contact_at");
    const lastContactAt = rawDate ? parseDate(rawDate) : undefined;
    if (rawDate && !lastContactAt) {
      problems.push(`unreadable last_contact_at "${rawDate}" (use YYYY-MM-DD or DD.MM.YYYY)`);
    }

    const rawStatus = get("status").toLowerCase();
    const status = CLOSED[rawStatus];
    if (rawStatus && rawStatus !== "active" && !status) {
      problems.push(`unknown status "${rawStatus}" (active, hired, rejected, withdrawn)`);
    }

    const rawOrder = get("stage_order");
    const order = rawOrder ? Number(rawOrder) : undefined;
    if (rawOrder && !Number.isInteger(order)) {
      problems.push(`stage_order "${rawOrder}" is not a whole number`);
    }

    if (problems.length > 0) {
      fail(problems.join("; "));
      return;
    }

    const pipelineId = get("pipeline_id") || `csv:${slugify(pipelineName)}`;
    const dupKey = `${email}|${pipelineId}`;
    if (seen.has(dupKey)) {
      fail(`duplicate of line ${seen.get(dupKey)} (same candidate and pipeline)`);
      return;
    }
    seen.set(dupKey, line);

    // Pipeline + stage (stage ids are slugs, unique within the pipeline)
    let pipeline = pipelines.get(pipelineId);
    if (!pipeline) {
      pipeline = { atsId: pipelineId, name: pipelineName, stages: [] };
      pipelines.set(pipelineId, pipeline);
    }
    const stageId = slugify(stageName);
    const stage = pipeline.stages.find((s) => s.atsId === stageId);
    if (!stage) {
      pipeline.stages.push({ atsId: stageId, name: stageName, order });
    } else if (stage.order === undefined && order !== undefined) {
      stage.order = order;
    }

    // Recruiter (+ manager)
    const recruiter = recruiters.get(recruiterEmail) ?? { email: recruiterEmail };
    const recruiterName = get("recruiter_name");
    if (recruiterName) recruiter.name = recruiterName;
    if (managerEmail) recruiter.managerEmail = managerEmail;
    recruiters.set(recruiterEmail, recruiter);

    candidates.push({
      atsId: get("candidate_id") || undefined,
      email,
      name,
      phone: get("candidate_phone") || undefined,
      pipelineAtsId: pipelineId,
      currentStage: stageId,
      assignedRecruiterEmail: recruiterEmail,
      lastContactAt,
      status,
    });
  });

  return {
    pipelines: [...pipelines.values()],
    recruiters: [...recruiters.values()],
    candidates,
    errors,
    rowCount: rows.length - 1,
  };
}

function normalizeHeader(h: string): string {
  return h.trim().toLowerCase().replace(/[\s-]+/g, "_");
}

export function slugify(s: string): string {
  return s
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/ł/g, "l")
    .replace(/Ł/g, "L")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/** Accepts ISO dates/datetimes and DD.MM.YYYY (common in PL exports). */
function parseDate(raw: string): Date | undefined {
  const pl = /^(\d{1,2})\.(\d{1,2})\.(\d{4})$/.exec(raw);
  const d = pl
    ? new Date(Date.UTC(Number(pl[3]), Number(pl[2]) - 1, Number(pl[1])))
    : /^\d{4}-\d{2}-\d{2}/.test(raw)
      ? new Date(raw.length === 10 ? `${raw}T00:00:00Z` : raw)
      : undefined;
  return d && !Number.isNaN(d.getTime()) ? d : undefined;
}
