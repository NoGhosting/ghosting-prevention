import { buildProcessReport, reportToCsv, type ReportInput } from "./report.compute";

const d = (s: string) => new Date(`2026-11-${s}T00:00:00Z`);

function input(): ReportInput {
  return {
    now: d("27"),
    from: d("01"),
    to: d("27"),
    pipelines: [
      {
        id: "p1",
        name: "Dev",
        stages: [
          { id: "s2", name: "Interview", order: 1, slaDays: 5 },
          { id: "s1", name: "Applied", order: 0, slaDays: 3 },
        ],
      },
    ],
    processes: [
      // overdue at Interview
      { id: "a", pipelineId: "p1", currentStageId: "s2", status: "ACTIVE", responseDueAt: d("20"), assignedRecruiterId: "r1" },
      // on time at Applied
      { id: "b", pipelineId: "p1", currentStageId: "s1", status: "ACTIVE", responseDueAt: d("29"), assignedRecruiterId: "r1" },
      // hired from Interview
      { id: "c", pipelineId: "p1", currentStageId: "s2", status: "HIRED", responseDueAt: null, assignedRecruiterId: "r2" },
      { id: "g", pipelineId: "p1", currentStageId: "s1", status: "GHOSTED", responseDueAt: d("10"), assignedRecruiterId: "r2" },
    ],
    stageEvents: [
      { candidatePipelineId: "a", fromStageId: null, toStageId: "s1", occurredAt: d("02") },
      { candidatePipelineId: "a", fromStageId: "s1", toStageId: "s2", occurredAt: d("06") }, // 4 days, nudged
      { candidatePipelineId: "c", fromStageId: "s1", toStageId: "s2", occurredAt: d("12") }, // unpaired exit (entered before history)
      { candidatePipelineId: "c", fromStageId: null, toStageId: "s1", occurredAt: d("10") }, // out of order on purpose
      { candidatePipelineId: "c", fromStageId: null, toStageId: null, occurredAt: d("20") }, // closed at s2 after 8 days
    ],
    notifications: [
      { candidatePipelineId: "a", kind: "NUDGE", sentAt: d("05") },
      { candidatePipelineId: "a", kind: "REMINDER", sentAt: d("04") },
      { candidatePipelineId: "g", kind: "ESCALATION", sentAt: d("15") },
    ],
    recruiters: [
      { id: "r1", name: "Maria", email: "m@x.com" },
      { id: "r2", name: "John", email: "j@x.com" },
      { id: "r3", name: "Idle", email: "i@x.com" },
    ],
  };
}

describe("buildProcessReport", () => {
  const report = buildProcessReport(input());
  const [pipeline] = report.pipelines;
  const applied = pipeline.stages[0];
  const interview = pipeline.stages[1];

  it("orders stages by pipeline order", () => {
    expect(pipeline.stages.map((s) => s.name)).toEqual(["Applied", "Interview"]);
  });

  it("totals statuses and notifications per pipeline", () => {
    expect(pipeline.totals).toEqual({
      active: 2,
      overdueNow: 1,
      ghosted: 1,
      hired: 1,
      rejected: 0,
      withdrawn: 0,
      reminders: 1,
      nudges: 1,
      escalations: 1,
    });
  });

  it("computes time in stage from paired enter/exit events", () => {
    // Applied: a stayed 4d (nudged), c stayed 2d (no nudge)
    expect(applied).toMatchObject({
      completedStays: 2,
      medianDaysInStage: 3,
      avgDaysInStage: 3,
      withinSlaRate: 50,
      active: 1,
      ghosted: 1,
      overdueNow: 0,
    });
    // Interview: c closed after 8 days; a is still there and overdue
    expect(interview).toMatchObject({
      completedStays: 1,
      medianDaysInStage: 8,
      withinSlaRate: 100,
      overdueNow: 1,
    });
  });

  it("ignores stays that ended outside the period", () => {
    const r = buildProcessReport({ ...input(), from: d("15") });
    expect(r.pipelines[0].stages[0].completedStays).toBe(0);
    expect(r.pipelines[0].stages[0].medianDaysInStage).toBeNull();
  });

  it("ranks recruiters by overdue work and hides idle ones", () => {
    expect(report.recruiters).toEqual([
      { id: "r1", name: "Maria", email: "m@x.com", active: 2, overdueNow: 1, ghosted: 0, nudges: 1, escalations: 0 },
      { id: "r2", name: "John", email: "j@x.com", active: 0, overdueNow: 0, ghosted: 1, nudges: 0, escalations: 1 },
    ]);
  });
});

describe("reportToCsv", () => {
  it("writes a stage section and a recruiter section, escaping values", () => {
    const r = buildProcessReport(input());
    r.pipelines[0].name = 'Dev, "Q1"';
    const csv = reportToCsv(r);
    expect(csv).toContain('stage,"Dev, ""Q1""",Applied,3,1,0,1,2,3,3,50');
    expect(csv).toContain("recruiter,Maria,m@x.com,2,1,0,1,0");
  });
});
