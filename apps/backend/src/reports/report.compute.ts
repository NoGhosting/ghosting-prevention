/**
 * Pure computation of the process report from raw rows, so the metrics can
 * be unit-tested without a database. See docs/process-report.md for the
 * definitions.
 */

const MS_PER_DAY = 24 * 60 * 60 * 1000;

export interface ReportInput {
  now: Date;
  from: Date;
  to: Date;
  pipelines: Array<{
    id: string;
    name: string;
    stages: Array<{ id: string; name: string; order: number; slaDays: number | null }>;
  }>;
  processes: Array<{
    id: string;
    pipelineId: string;
    currentStageId: string;
    status: string;
    responseDueAt: Date | null;
    assignedRecruiterId: string | null;
  }>;
  /** All stage events of the processes above up to `to`, any order. */
  stageEvents: Array<{
    candidatePipelineId: string;
    fromStageId: string | null;
    toStageId: string | null;
    occurredAt: Date;
  }>;
  /** Delivered notifications sent within [from, to]. */
  notifications: Array<{
    candidatePipelineId: string;
    kind: "REMINDER" | "NUDGE" | "ESCALATION";
    sentAt: Date;
  }>;
  recruiters: Array<{ id: string; name: string | null; email: string }>;
}

export interface StageReport {
  id: string;
  name: string;
  order: number;
  slaDays: number | null;
  active: number;
  overdueNow: number;
  ghosted: number;
  /** Stays that ended (candidate moved on or was closed) within the period. */
  completedStays: number;
  medianDaysInStage: number | null;
  avgDaysInStage: number | null;
  /** Share of completed stays during which the recruiter needed no nudge. */
  withinSlaRate: number | null;
}

export interface PipelineReport {
  id: string;
  name: string;
  totals: {
    active: number;
    overdueNow: number;
    ghosted: number;
    hired: number;
    rejected: number;
    withdrawn: number;
    reminders: number;
    nudges: number;
    escalations: number;
  };
  stages: StageReport[];
}

export interface RecruiterReport {
  id: string;
  name: string | null;
  email: string;
  active: number;
  overdueNow: number;
  ghosted: number;
  nudges: number;
  escalations: number;
}

export interface ProcessReport {
  generatedAt: Date;
  from: Date;
  to: Date;
  pipelines: PipelineReport[];
  recruiters: RecruiterReport[];
}

const round1 = (n: number) => Math.round(n * 10) / 10;

function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

export function buildProcessReport(input: ReportInput): ProcessReport {
  const { now, from, to } = input;
  const isOverdue = (p: ReportInput["processes"][number]) =>
    p.status === "ACTIVE" && p.responseDueAt !== null && p.responseDueAt < now;

  // Completed stays: an event leaving stage X, paired with the latest
  // earlier event entering X in the same process.
  const eventsByProcess = new Map<string, ReportInput["stageEvents"]>();
  for (const e of input.stageEvents) {
    const list = eventsByProcess.get(e.candidatePipelineId) ?? [];
    list.push(e);
    eventsByProcess.set(e.candidatePipelineId, list);
  }
  const nudgesByProcess = new Map<string, Date[]>();
  for (const n of input.notifications) {
    if (n.kind !== "NUDGE") continue;
    const list = nudgesByProcess.get(n.candidatePipelineId) ?? [];
    list.push(n.sentAt);
    nudgesByProcess.set(n.candidatePipelineId, list);
  }

  // stageId -> completed stays. A stay starts with an event entering a stage
  // (toStageId) and ends with the next move (fromStageId set) or close
  // (status-only event: no from/to stage).
  const stays = new Map<string, Array<{ days: number; nudged: boolean }>>();
  for (const [cpId, events] of eventsByProcess) {
    events.sort((a, b) => a.occurredAt.getTime() - b.occurredAt.getTime());
    let current: { stageId: string; at: Date } | null = null;
    for (const e of events) {
      const isClose = e.fromStageId === null && e.toStageId === null;
      const isMove = e.fromStageId !== null;
      if (current && (isClose || isMove)) {
        if (e.occurredAt >= from && e.occurredAt <= to) {
          const enteredAt = current.at;
          const nudged = (nudgesByProcess.get(cpId) ?? []).some(
            (t) => t >= enteredAt && t <= e.occurredAt,
          );
          const list = stays.get(current.stageId) ?? [];
          list.push({
            days: (e.occurredAt.getTime() - enteredAt.getTime()) / MS_PER_DAY,
            nudged,
          });
          stays.set(current.stageId, list);
        }
        current = null;
      }
      if (e.toStageId) current = { stageId: e.toStageId, at: e.occurredAt };
    }
  }

  const processPipeline = new Map(input.processes.map((p) => [p.id, p.pipelineId]));
  const processRecruiter = new Map(input.processes.map((p) => [p.id, p.assignedRecruiterId]));

  const pipelines: PipelineReport[] = input.pipelines.map((pl) => {
    const procs = input.processes.filter((p) => p.pipelineId === pl.id);
    const notes = input.notifications.filter(
      (n) => processPipeline.get(n.candidatePipelineId) === pl.id,
    );
    const count = (status: string) => procs.filter((p) => p.status === status).length;

    return {
      id: pl.id,
      name: pl.name,
      totals: {
        active: count("ACTIVE"),
        overdueNow: procs.filter(isOverdue).length,
        ghosted: count("GHOSTED"),
        hired: count("HIRED"),
        rejected: count("REJECTED"),
        withdrawn: count("WITHDRAWN"),
        reminders: notes.filter((n) => n.kind === "REMINDER").length,
        nudges: notes.filter((n) => n.kind === "NUDGE").length,
        escalations: notes.filter((n) => n.kind === "ESCALATION").length,
      },
      stages: [...pl.stages]
        .sort((a, b) => a.order - b.order)
        .map((st) => {
          const atStage = procs.filter((p) => p.currentStageId === st.id);
          const stageStays = stays.get(st.id) ?? [];
          const days = stageStays.map((s) => s.days);
          return {
            id: st.id,
            name: st.name,
            order: st.order,
            slaDays: st.slaDays,
            active: atStage.filter((p) => p.status === "ACTIVE").length,
            overdueNow: atStage.filter(isOverdue).length,
            ghosted: atStage.filter((p) => p.status === "GHOSTED").length,
            completedStays: stageStays.length,
            medianDaysInStage: days.length ? round1(median(days)!) : null,
            avgDaysInStage: days.length
              ? round1(days.reduce((a, b) => a + b, 0) / days.length)
              : null,
            withinSlaRate: stageStays.length
              ? round1((stageStays.filter((s) => !s.nudged).length / stageStays.length) * 100)
              : null,
          };
        }),
    };
  });

  const recruiters: RecruiterReport[] = input.recruiters
    .map((r) => {
      const procs = input.processes.filter((p) => p.assignedRecruiterId === r.id);
      const notes = input.notifications.filter(
        (n) => processRecruiter.get(n.candidatePipelineId) === r.id,
      );
      return {
        id: r.id,
        name: r.name,
        email: r.email,
        active: procs.filter((p) => p.status === "ACTIVE").length,
        overdueNow: procs.filter(isOverdue).length,
        ghosted: procs.filter((p) => p.status === "GHOSTED").length,
        nudges: notes.filter((n) => n.kind === "NUDGE").length,
        escalations: notes.filter((n) => n.kind === "ESCALATION").length,
      };
    })
    .filter((r) => r.active + r.ghosted + r.nudges + r.escalations > 0)
    .sort((a, b) => b.overdueNow - a.overdueNow || b.nudges - a.nudges);

  return { generatedAt: now, from, to, pipelines, recruiters };
}

/** Flatten the report into CSV (one row per stage, then one per recruiter). */
export function reportToCsv(report: ProcessReport): string {
  const esc = (v: unknown) => {
    const s = v === null || v === undefined ? "" : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lines = [
    [
      "section", "pipeline", "stage", "sla_days", "active", "overdue_now", "ghosted",
      "completed_stays", "median_days_in_stage", "avg_days_in_stage", "within_sla_pct",
    ].join(","),
  ];
  for (const p of report.pipelines) {
    for (const s of p.stages) {
      lines.push(
        ["stage", p.name, s.name, s.slaDays, s.active, s.overdueNow, s.ghosted,
          s.completedStays, s.medianDaysInStage, s.avgDaysInStage, s.withinSlaRate]
          .map(esc).join(","),
      );
    }
  }
  lines.push("");
  lines.push(["section", "recruiter", "email", "active", "overdue_now", "ghosted", "nudges", "escalations"].join(","));
  for (const r of report.recruiters) {
    lines.push(
      ["recruiter", r.name, r.email, r.active, r.overdueNow, r.ghosted, r.nudges, r.escalations]
        .map(esc).join(","),
    );
  }
  return lines.join("\n") + "\n";
}
