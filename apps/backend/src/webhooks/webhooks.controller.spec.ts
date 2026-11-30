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
  };
  return {
    controller: new WebhooksController(prisma as never, ingestion as never),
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
