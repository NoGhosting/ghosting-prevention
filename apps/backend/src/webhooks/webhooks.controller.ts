import { Body, Controller, NotFoundException, Post } from "@nestjs/common";
import { IsOptional, IsString } from "class-validator";
import { PrismaService } from "../prisma/prisma.service";
import { TenantId } from "../auth/tenant.decorator";
import { IngestionService } from "../ingestion/ingestion.service";

class RecruiterRepliedDto {
  /** Either candidatePipelineId (our DB id) or candidateAtsId (ATS external id) must be provided. */
  @IsOptional()
  @IsString()
  candidatePipelineId?: string;

  @IsOptional()
  @IsString()
  candidateAtsId?: string;
}

@Controller("webhooks")
export class WebhooksController {
  constructor(
    private prisma: PrismaService,
    private ingestion: IngestionService,
  ) {}

  /**
   * Legacy endpoint (v0.1): the recruiter has replied to the candidate.
   * Resets the response deadline. Prefer `POST /webhooks/events` with a
   * `recruiter.replied` event.
   */
  @Post("ats/recruiter-replied")
  async recruiterReplied(
    @TenantId() tenantId: string,
    @Body() body: RecruiterRepliedDto,
  ) {
    const cp = await this.findCandidatePipeline(tenantId, body);
    if (!cp) throw new NotFoundException("Candidate pipeline not found");

    const updated = await this.ingestion.recordContact(cp.id);
    return updated ?? { id: cp.id, status: cp.status, skipped: true };
  }

  private async findCandidatePipeline(
    tenantId: string,
    body: RecruiterRepliedDto,
  ) {
    if (body.candidatePipelineId) {
      return this.prisma.candidatePipeline.findFirst({
        where: {
          id: body.candidatePipelineId,
          candidate: { tenantId },
        },
      });
    }
    if (body.candidateAtsId) {
      return this.prisma.candidatePipeline.findFirst({
        where: {
          candidate: { tenantId, atsId: body.candidateAtsId },
        },
      });
    }
    return null;
  }
}
