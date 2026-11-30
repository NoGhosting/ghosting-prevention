import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { PrismaService } from "../prisma/prisma.service";
import { IngestionService } from "../ingestion/ingestion.service";

@Injectable()
export class CandidatesService {
  constructor(
    private prisma: PrismaService,
    private ingestion: IngestionService,
  ) {}

  async findAll(tenantId: string, status?: string) {
    return this.prisma.candidate.findMany({
      where: {
        tenantId,
        ...(status && {
          pipelines: { some: { status: status as any } },
        }),
      },
      include: {
        pipelines: {
          where: status ? { status: status as any } : undefined,
          include: {
            pipeline: true,
            stage: true,
            assignedRecruiter: true,
            followUpLogs: { orderBy: { sentAt: "desc" }, take: 5 },
          },
        },
      },
    });
  }

  async findOne(tenantId: string, id: string) {
    const candidate = await this.prisma.candidate.findFirst({
      where: { id, tenantId },
      include: {
        pipelines: {
          include: {
            pipeline: true,
            stage: true,
            assignedRecruiter: true,
            followUpLogs: { orderBy: { sentAt: "desc" } },
          },
        },
      },
    });
    if (!candidate) throw new NotFoundException("Candidate not found");
    return candidate;
  }

  /**
   * Mark that the recruiter contacted the candidate: restarts the response
   * deadline (stage SLA, or `slaDaysOverride` days) and reopens GHOSTED processes.
   */
  async markContacted(
    tenantId: string,
    candidatePipelineId: string,
    slaDaysOverride?: number,
  ) {
    const cp = await this.prisma.candidatePipeline.findFirst({
      where: { id: candidatePipelineId, candidate: { tenantId } },
      select: { id: true, status: true },
    });
    if (!cp) throw new NotFoundException("Candidate pipeline not found");

    const updated = await this.ingestion.recordContact(
      cp.id,
      new Date(),
      slaDaysOverride,
    );
    if (!updated) {
      throw new BadRequestException(`Process is ${cp.status}; nothing to reset`);
    }
    return updated;
  }
}
