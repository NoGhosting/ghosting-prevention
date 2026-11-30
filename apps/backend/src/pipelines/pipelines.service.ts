import { Injectable, NotFoundException } from "@nestjs/common";
import { PrismaService } from "../prisma/prisma.service";

@Injectable()
export class PipelinesService {
  constructor(private prisma: PrismaService) {}

  async findAll(tenantId: string) {
    return this.prisma.pipeline.findMany({
      where: { tenantId },
      include: { stages: { orderBy: { order: "asc" } } },
    });
  }

  async findOne(tenantId: string, id: string) {
    const pipeline = await this.prisma.pipeline.findFirst({
      where: { id, tenantId },
      include: {
        stages: {
          orderBy: { order: "asc" },
          include: { followUpRules: true },
        },
      },
    });
    if (!pipeline) throw new NotFoundException("Pipeline not found");
    return pipeline;
  }

  /**
   * Set a stage's response SLA. Applies to deadlines computed from now on
   * (next contact / stage change); existing deadlines are not rewritten.
   */
  async updateStageSla(
    tenantId: string,
    stageId: string,
    data: { slaDays?: number | null; remindBeforeHours?: number },
  ) {
    const stage = await this.prisma.stage.findFirst({
      where: { id: stageId, pipeline: { tenantId } },
      select: { id: true },
    });
    if (!stage) throw new NotFoundException("Stage not found");
    return this.prisma.stage.update({
      where: { id: stageId },
      data: {
        ...(data.slaDays !== undefined && { slaDays: data.slaDays }),
        ...(data.remindBeforeHours !== undefined && {
          remindBeforeHours: data.remindBeforeHours,
        }),
      },
    });
  }

  async getStats(tenantId: string) {
    const [total, active, ghosted] = await Promise.all([
      this.prisma.candidatePipeline.count({
        where: { pipeline: { tenantId } },
      }),
      this.prisma.candidatePipeline.count({
        where: { pipeline: { tenantId }, status: "ACTIVE" },
      }),
      this.prisma.candidatePipeline.count({
        where: { pipeline: { tenantId }, status: "GHOSTED" },
      }),
    ]);

    return {
      total,
      active,
      ghosted,
      responseRate: total > 0 ? ((total - ghosted) / total) * 100 : 100,
    };
  }
}
