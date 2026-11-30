import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common";
import { PrismaService } from "../prisma/prisma.service";
import { buildProcessReport, type ProcessReport } from "./report.compute";

const DEFAULT_PERIOD_DAYS = 30;

export interface ReportQuery {
  pipelineId?: string;
  from?: string;
  to?: string;
}

@Injectable()
export class ReportsService {
  constructor(private prisma: PrismaService) {}

  /** Process report for a period (default: last 30 days). */
  async processReport(tenantId: string, q: ReportQuery): Promise<ProcessReport> {
    const now = new Date();
    const to = q.to ? this.parseDate(q.to, "to") : now;
    const from = q.from
      ? this.parseDate(q.from, "from")
      : new Date(to.getTime() - DEFAULT_PERIOD_DAYS * 24 * 60 * 60 * 1000);
    if (from > to) throw new BadRequestException("`from` must be before `to`");

    const pipelines = await this.prisma.pipeline.findMany({
      where: { tenantId, ...(q.pipelineId && { id: q.pipelineId }) },
      select: {
        id: true,
        name: true,
        stages: { select: { id: true, name: true, order: true, slaDays: true } },
      },
      orderBy: { createdAt: "asc" },
    });
    if (q.pipelineId && pipelines.length === 0) {
      throw new NotFoundException("Pipeline not found");
    }
    const pipelineIds = pipelines.map((p) => p.id);
    const inScope = { pipelineId: { in: pipelineIds } };

    const [processes, stageEvents, notifications, recruiters] = await Promise.all([
      this.prisma.candidatePipeline.findMany({
        where: inScope,
        select: {
          id: true,
          pipelineId: true,
          currentStageId: true,
          status: true,
          responseDueAt: true,
          assignedRecruiterId: true,
        },
      }),
      this.prisma.stageEvent.findMany({
        where: { candidatePipeline: inScope, occurredAt: { lte: to } },
        select: {
          candidatePipelineId: true,
          fromStageId: true,
          toStageId: true,
          occurredAt: true,
        },
      }),
      this.prisma.followUpLog.findMany({
        where: {
          candidatePipeline: inScope,
          deliveredAt: { not: null },
          sentAt: { gte: from, lte: to },
        },
        select: { candidatePipelineId: true, kind: true, sentAt: true },
      }),
      this.prisma.recruiter.findMany({
        where: { tenantId },
        select: { id: true, name: true, email: true },
      }),
    ]);

    return buildProcessReport({
      now,
      from,
      to,
      pipelines,
      processes,
      stageEvents,
      notifications,
      recruiters,
    });
  }

  /** Active processes past their response deadline, most overdue first. */
  overdue(tenantId: string, limit = 20) {
    return this.prisma.candidatePipeline.findMany({
      where: {
        status: "ACTIVE",
        responseDueAt: { lt: new Date() },
        pipeline: { tenantId },
      },
      orderBy: { responseDueAt: "asc" },
      take: limit,
      select: {
        id: true,
        responseDueAt: true,
        lastContactAt: true,
        candidate: { select: { id: true, name: true, email: true } },
        pipeline: { select: { id: true, name: true } },
        stage: { select: { id: true, name: true } },
        assignedRecruiter: { select: { id: true, name: true, email: true } },
      },
    });
  }

  private parseDate(v: string, field: string): Date {
    const d = new Date(v);
    if (Number.isNaN(d.getTime())) {
      throw new BadRequestException(`\`${field}\` must be an ISO date`);
    }
    return d;
  }
}
