import { NotFoundException } from "@nestjs/common";
import { WebhooksController } from "./webhooks.controller";

function setup(opts: { cp?: unknown; updated?: unknown }) {
  const prisma = {
    candidatePipeline: {
      findFirst: jest.fn().mockResolvedValue(opts.cp ?? null),
    },
  };
  const ingestion = {
    recordContact: jest
      .fn()
      .mockResolvedValue("updated" in opts ? opts.updated : { id: "cp-1" }),
    applyEvents: jest.fn().mockImplementation((_t, events: unknown[]) =>
      Promise.resolve(
        events.map((_e, index) => ({ index, type: "x", status: "applied" })),
      ),
    ),
  };
  const adapters = {
    get: jest.fn().mockReturnValue({ id: "demo", capabilities: { sync: true } }),
  };
  return {
    controller: new WebhooksController(
      prisma as never,
      ingestion as never,
      adapters as never,
    ),
    prisma,
    ingestion,
  };
}

describe("WebhooksController.recruiterReplied", () => {
  it("resets the deadline through the ingestion service", async () => {
    const { controller, ingestion } = setup({
      cp: { id: "cp-1", status: "ACTIVE" },
      updated: { id: "cp-1", lastContactAt: new Date() },
    });

    const result = await controller.recruiterReplied("tenant-a", {
      candidatePipelineId: "cp-1",
    });

    expect(ingestion.recordContact).toHaveBeenCalledWith("cp-1");
    expect(result).toMatchObject({ id: "cp-1" });
  });

  it("reports closed processes as skipped", async () => {
    const { controller } = setup({
      cp: { id: "cp-1", status: "HIRED" },
      updated: null,
    });

    expect(
      await controller.recruiterReplied("tenant-a", { candidatePipelineId: "cp-1" }),
    ).toEqual({ id: "cp-1", status: "HIRED", skipped: true });
  });

  it("looks candidates up within the caller's tenant only", async () => {
    const { controller, prisma } = setup({ cp: { id: "cp-1" } });

    await controller.recruiterReplied("tenant-a", { candidateAtsId: "ats-42" });

    expect(prisma.candidatePipeline.findFirst).toHaveBeenCalledWith({
      where: { candidate: { tenantId: "tenant-a", atsId: "ats-42" } },
    });
  });

  it("throws 404 when the candidate is not found", async () => {
    const { controller } = setup({});

    await expect(
      controller.recruiterReplied("tenant-a", { candidatePipelineId: "nope" }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it("throws 404 when neither id is provided", async () => {
    const { controller, prisma } = setup({ cp: { id: "cp-1" } });

    await expect(controller.recruiterReplied("tenant-a", {})).rejects.toBeInstanceOf(
      NotFoundException,
    );
    expect(prisma.candidatePipeline.findFirst).not.toHaveBeenCalled();
  });
});

describe("WebhooksController.events", () => {
  it("applies valid events and reports invalid ones in input order", async () => {
    const { controller, ingestion } = setup({});

    const r = await controller.events("tenant-a", {
      events: [
        { type: "stage.changed", candidate: { email: "a@x.com" } }, // no stage
        { type: "recruiter.replied", candidate: { atsId: "c1" }, eventId: "e2" },
      ],
    });

    expect(ingestion.applyEvents).toHaveBeenCalledWith(
      "tenant-a",
      [{ type: "recruiter.replied", candidate: { atsId: "c1" }, eventId: "e2" }],
      { source: "WEBHOOK", origin: "api" },
    );
    expect(r).toMatchObject({ received: 2, applied: 1, failed: 1 });
    expect(r.results.map((x) => [x.index, x.status])).toEqual([
      [0, "error"],
      [1, "applied"],
    ]);
    expect(r.results[0].message).toBe("stage is required");
  });

  it("rejects a body without events", async () => {
    const { controller } = setup({});
    await expect(controller.events("tenant-a", { events: [] })).rejects.toThrow(
      /at least one event/,
    );
  });

  it("refuses webhooks for adapters without the capability", async () => {
    const { controller } = setup({});
    await expect(
      controller.adapterWebhook("tenant-a", "demo", {}, {}),
    ).rejects.toThrow(/does not accept webhooks/);
  });
});
