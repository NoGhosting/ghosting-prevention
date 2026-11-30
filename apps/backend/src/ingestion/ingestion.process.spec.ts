import { placeCandidate, recordContactWith } from "./ingestion.process";

const NOW = new Date("2026-11-27T12:00:00Z");
const LAST = new Date("2026-11-20T12:00:00Z");

function makeTx(existing: Record<string, unknown> | null) {
  return {
    candidatePipeline: {
      findUnique: jest.fn().mockResolvedValue(existing),
      create: jest.fn().mockImplementation(({ data }) =>
        Promise.resolve({ id: "cp-new", ...data }),
      ),
      update: jest.fn().mockImplementation(({ data }) => Promise.resolve(data)),
    },
    stage: {
      // SLA 3 days, reminder 24h before
      findUniqueOrThrow: jest.fn().mockResolvedValue({
        id: "stage-x",
        slaDays: 3,
        remindBeforeHours: 24,
        followUpRules: [],
      }),
    },
    stageEvent: { create: jest.fn().mockResolvedValue({}) },
  };
}

const base = {
  candidateId: "cand-1",
  pipelineId: "pipe-1",
  stageId: "stage-1",
  occurredAt: NOW,
  source: "CSV" as const,
};

const existingActive = {
  id: "cp-1",
  currentStageId: "stage-1",
  assignedRecruiterId: "rec-1",
  lastContactAt: LAST,
  status: "ACTIVE",
};

describe("placeCandidate", () => {
  it("creates a process with a deadline and a first StageEvent", async () => {
    const tx = makeTx(null);

    const r = await placeCandidate(tx as never, {
      ...base,
      recruiterId: "rec-1",
      lastContactAt: LAST,
    });

    expect(r.outcome).toBe("created");
    expect(tx.candidatePipeline.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        currentStageId: "stage-1",
        assignedRecruiterId: "rec-1",
        status: "ACTIVE",
        lastContactAt: LAST,
        responseDueAt: new Date("2026-11-23T12:00:00Z"),
        nextFollowUpAt: new Date("2026-11-22T12:00:00Z"),
      }),
    });
    expect(tx.stageEvent.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ toStageId: "stage-1", source: "CSV" }),
    });
  });

  it("creates closed processes without scheduling anything", async () => {
    const tx = makeTx(null);

    await placeCandidate(tx as never, { ...base, status: "HIRED" });

    expect(tx.candidatePipeline.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ status: "HIRED", nextFollowUpAt: null }),
    });
  });

  it("on a stage move records history and restarts the clock", async () => {
    const tx = makeTx(existingActive);

    const r = await placeCandidate(tx as never, { ...base, stageId: "stage-2" });

    expect(r.outcome).toBe("stageChanged");
    expect(tx.stageEvent.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        fromStageId: "stage-1",
        toStageId: "stage-2",
      }),
    });
    expect(tx.candidatePipeline.update).toHaveBeenCalledWith({
      where: { id: "cp-1" },
      data: expect.objectContaining({
        currentStageId: "stage-2",
        stageEnteredAt: NOW,
        lastContactAt: NOW,
        responseDueAt: new Date("2026-11-30T12:00:00Z"),
        reminderSentAt: null,
        escalatedAt: null,
      }),
    });
  });

  it("re-import of the same stage does not touch lastContactAt", async () => {
    const tx = makeTx(existingActive);

    const r = await placeCandidate(tx as never, base);

    expect(r).toMatchObject({ outcome: "unchanged", reason: "already up to date" });
    expect(tx.candidatePipeline.update).not.toHaveBeenCalled();
    expect(tx.stageEvent.create).not.toHaveBeenCalled();
  });

  it("a newer lastContactAt restarts the clock and reopens GHOSTED", async () => {
    const tx = makeTx({ ...existingActive, status: "GHOSTED" });

    const r = await placeCandidate(tx as never, { ...base, lastContactAt: NOW });

    expect(r.outcome).toBe("updated");
    expect(tx.candidatePipeline.update).toHaveBeenCalledWith({
      where: { id: "cp-1" },
      data: expect.objectContaining({ status: "ACTIVE", lastContactAt: NOW }),
    });
  });

  it("closing stops notifications and records the status", async () => {
    const tx = makeTx(existingActive);

    const r = await placeCandidate(tx as never, { ...base, status: "REJECTED" });

    expect(r.outcome).toBe("closed");
    expect(tx.candidatePipeline.update).toHaveBeenCalledWith({
      where: { id: "cp-1" },
      data: { status: "REJECTED", nextFollowUpAt: null },
    });
    expect(tx.stageEvent.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ status: "REJECTED", toStageId: null }),
    });
  });

  it("never reopens a process the source closed", async () => {
    const tx = makeTx({ ...existingActive, status: "HIRED" });

    const r = await placeCandidate(tx as never, { ...base, stageId: "stage-2" });

    expect(r).toMatchObject({ outcome: "unchanged", reason: "process is HIRED" });
    expect(tx.candidatePipeline.update).not.toHaveBeenCalled();
  });

  it("still updates the owner of a closed process", async () => {
    const tx = makeTx({ ...existingActive, status: "HIRED" });

    await placeCandidate(tx as never, { ...base, recruiterId: "rec-2" });

    expect(tx.candidatePipeline.update).toHaveBeenCalledWith({
      where: { id: "cp-1" },
      data: { assignedRecruiterId: "rec-2" },
    });
  });
});

describe("recordContactWith", () => {
  it("uses the SLA override when given", async () => {
    const tx = makeTx(null);

    await recordContactWith(
      tx as never,
      { id: "cp-1", currentStageId: "stage-1", status: "ACTIVE" },
      NOW,
      10,
    );

    expect(tx.candidatePipeline.update).toHaveBeenCalledWith({
      where: { id: "cp-1" },
      data: expect.objectContaining({
        responseDueAt: new Date("2026-12-07T12:00:00Z"),
        status: "ACTIVE",
      }),
    });
  });

  it("returns null for closed processes", async () => {
    const tx = makeTx(null);

    expect(
      await recordContactWith(
        tx as never,
        { id: "cp-1", currentStageId: "s", status: "WITHDRAWN" },
        NOW,
      ),
    ).toBeNull();
  });
});
