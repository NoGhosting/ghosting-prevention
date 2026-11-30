import { IngestionService } from "./ingestion.service";

/** Fake prisma whose $transaction runs the callback against itself. */
function makePrisma() {
  const prisma: Record<string, unknown> = {
    recruiter: {
      findFirst: jest.fn().mockResolvedValue(null),
      create: jest.fn().mockResolvedValue({ id: "rec-1" }),
      update: jest.fn(),
    },
    pipeline: {
      findFirst: jest.fn().mockResolvedValue(null),
      create: jest.fn().mockResolvedValue({ id: "pipe-1", name: "Dev" }),
    },
    stage: {
      findFirst: jest.fn().mockResolvedValue(null),
      findMany: jest.fn().mockResolvedValue([{ name: "Applied" }]),
      create: jest.fn().mockResolvedValue({ id: "stage-1" }),
      findUniqueOrThrow: jest.fn().mockResolvedValue({
        slaDays: 3,
        remindBeforeHours: 24,
        followUpRules: [],
      }),
    },
    candidate: {
      findUnique: jest.fn().mockResolvedValue(null),
      create: jest.fn().mockResolvedValue({ id: "cand-1" }),
    },
    candidatePipeline: {
      findUnique: jest.fn().mockResolvedValue(null),
      findMany: jest.fn().mockResolvedValue([]),
      create: jest.fn().mockResolvedValue({ id: "cp-1" }),
      update: jest.fn(),
    },
    stageEvent: { create: jest.fn() },
  };
  prisma.$transaction = jest.fn((fn: (tx: unknown) => unknown) => fn(prisma));
  return prisma as Record<string, Record<string, jest.Mock>> & {
    $transaction: jest.Mock;
  };
}

const snapshot = {
  pipelines: [
    { atsId: "p1", name: "Dev", stages: [{ atsId: "s1", name: "Applied", order: 0 }] },
  ],
  recruiters: [{ atsId: "r1", email: "r@x.com" }],
  candidates: [
    {
      atsId: "c1",
      email: "c@x.com",
      name: "C",
      pipelineAtsId: "p1",
      currentStage: "s1",
      assignedRecruiterAtsId: "r1",
    },
    { atsId: "c2", email: "d@x.com", name: "D", pipelineAtsId: "nope", currentStage: "s1" },
  ],
  errors: [],
};

describe("IngestionService.applySnapshot", () => {
  it("counts what it writes and reports unknown pipelines as row errors", async () => {
    const prisma = makePrisma();
    const service = new IngestionService(prisma as never);

    const summary = await service.applySnapshot("t1", snapshot, {
      source: "CSV",
      origin: "csv",
    });

    expect(summary).toMatchObject({
      dryRun: false,
      recruiters: { created: 1 },
      pipelines: { created: 1 },
      stages: { created: 1 },
      candidates: { created: 1 },
      processes: { created: 1 },
    });
    expect(summary.errors).toEqual([
      expect.objectContaining({ atsId: "c2", message: expect.stringContaining("nope") }),
    ]);
    expect(prisma.pipeline.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ atsSource: "csv", tenantId: "t1" }),
    });
  });

  it("dry run returns the summary but rolls the transaction back", async () => {
    const prisma = makePrisma();
    let rolledBack = false;
    prisma.$transaction.mockImplementation(async (fn: (tx: unknown) => unknown) => {
      try {
        return await fn(prisma);
      } catch (e) {
        rolledBack = true;
        throw e;
      }
    });
    const service = new IngestionService(prisma as never);

    const summary = await service.applySnapshot("t1", snapshot, {
      source: "CSV",
      origin: "csv",
      dryRun: true,
    });

    expect(rolledBack).toBe(true);
    expect(summary).toMatchObject({ dryRun: true, processes: { created: 1 } });
  });
});

describe("IngestionService.applyEvents", () => {
  it("keeps going after a failing event and reports each result", async () => {
    const prisma = makePrisma();
    prisma.candidatePipeline.findMany.mockResolvedValueOnce([]).mockResolvedValueOnce([
      { id: "cp-9", candidateId: "c", pipelineId: "p", currentStageId: "s", status: "ACTIVE" },
    ]);
    prisma.candidatePipeline.update.mockResolvedValue({ id: "cp-9" });
    const service = new IngestionService(prisma as never);

    const results = await service.applyEvents(
      "t1",
      [
        { type: "recruiter.replied", candidate: { email: "missing@x.com" }, eventId: "e1" },
        { type: "recruiter.replied", candidate: { atsId: "c1" }, eventId: "e2" },
      ],
      { source: "WEBHOOK", origin: "api" },
    );

    expect(results).toEqual([
      expect.objectContaining({ eventId: "e1", status: "error", message: "Candidate process not found" }),
      expect.objectContaining({ eventId: "e2", status: "applied", candidatePipelineId: "cp-9" }),
    ]);
  });

  it("rejects unknown stages instead of creating them", async () => {
    const prisma = makePrisma();
    prisma.candidatePipeline.findMany.mockResolvedValue([
      { id: "cp-9", candidateId: "c", pipelineId: "p", currentStageId: "s", status: "ACTIVE" },
    ]);
    const service = new IngestionService(prisma as never);

    const [r] = await service.applyEvents(
      "t1",
      [{ type: "stage.changed", candidate: { atsId: "c1" }, stage: "Onsite" }],
      { source: "WEBHOOK", origin: "api" },
    );

    expect(r).toMatchObject({
      status: "error",
      message: 'Stage "Onsite" not found. Known stages: Applied',
    });
    expect(prisma.stage.create).not.toHaveBeenCalled();
  });

  it("rejects invalid occurredAt", async () => {
    const service = new IngestionService(makePrisma() as never);

    const [r] = await service.applyEvents(
      "t1",
      [{ type: "recruiter.replied", candidate: { atsId: "c1" }, occurredAt: "yesterday" }],
      { source: "WEBHOOK", origin: "api" },
    );

    expect(r).toMatchObject({ status: "error", message: "occurredAt is not a valid date" });
  });
});
