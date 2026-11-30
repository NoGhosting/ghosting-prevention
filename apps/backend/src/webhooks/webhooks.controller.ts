import {
  BadRequestException,
  Body,
  Controller,
  Headers,
  HttpCode,
  NotFoundException,
  Param,
  Post,
} from "@nestjs/common";
import { IsOptional, IsString } from "class-validator";
import type { AtsEvent } from "@no-ghosting/shared";
import { PrismaService } from "../prisma/prisma.service";
import { TenantId } from "../auth/tenant.decorator";
import { RequireApiKey } from "../auth/require-api-key.decorator";
import { IngestionService } from "../ingestion/ingestion.service";
import type { EventResult } from "../ingestion/ingestion.types";
import { AdaptersService } from "../adapters/adapters.service";
import { validateEvent } from "./event-validation";

/** Max events per request: keeps one call inside a sane time budget. */
export const MAX_EVENTS = 500;

class RecruiterRepliedDto {
  /** Either candidatePipelineId (our DB id) or candidateAtsId (ATS external id) must be provided. */
  @IsOptional()
  @IsString()
  candidatePipelineId?: string;

  @IsOptional()
  @IsString()
  candidateAtsId?: string;
}

/** Inbound changes from external systems. Every route requires an API key. */
@RequireApiKey()
@Controller("webhooks")
export class WebhooksController {
  constructor(
    private prisma: PrismaService,
    private ingestion: IngestionService,
    private adapters: AdaptersService,
  ) {}

  /**
   * Canonical "No Ghosting API" input: `{ "events": AtsEvent[] }`.
   * Each event is validated and applied independently; the response lists
   * the outcome per event (HTTP 200 even when some events fail).
   */
  @Post("events")
  @HttpCode(200)
  async events(@TenantId() tenantId: string, @Body() body: unknown) {
    const events = this.extractEvents(body);
    return this.apply(tenantId, events, "api");
  }

  /** Raw webhook from a specific ATS, translated by its adapter's parseWebhook(). */
  @Post(":adapterId")
  @HttpCode(200)
  async adapterWebhook(
    @TenantId() tenantId: string,
    @Param("adapterId") adapterId: string,
    @Headers() headers: Record<string, string | string[] | undefined>,
    @Body() body: unknown,
  ) {
    const adapter = this.adapters.get(adapterId);
    if (!adapter.capabilities.webhooks || !adapter.parseWebhook) {
      throw new BadRequestException(`Adapter "${adapterId}" does not accept webhooks`);
    }
    const events = await adapter.parseWebhook({ headers, body }, {});
    return this.apply(tenantId, events, adapter.id);
  }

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

  private extractEvents(body: unknown): unknown[] {
    const events =
      typeof body === "object" && body !== null
        ? (body as { events?: unknown }).events
        : undefined;
    if (!Array.isArray(events) || events.length === 0) {
      throw new BadRequestException('Body must be { "events": [ … ] } with at least one event');
    }
    if (events.length > MAX_EVENTS) {
      throw new BadRequestException(`At most ${MAX_EVENTS} events per request`);
    }
    return events;
  }

  /** Validate shapes, apply the valid events, merge results in input order. */
  private async apply(tenantId: string, events: unknown[], origin: string) {
    const results: EventResult[] = [];
    const valid: Array<{ index: number; event: AtsEvent }> = [];
    events.forEach((event, index) => {
      const problem = validateEvent(event);
      if (problem) {
        const e = event as { eventId?: string; type?: string };
        results.push({
          index,
          eventId: typeof e?.eventId === "string" ? e.eventId : undefined,
          type: typeof e?.type === "string" ? e.type : "unknown",
          status: "error",
          message: problem,
        });
      } else {
        valid.push({ index, event: event as AtsEvent });
      }
    });

    const applied = await this.ingestion.applyEvents(
      tenantId,
      valid.map((v) => v.event),
      { source: "WEBHOOK", origin },
    );
    applied.forEach((r, i) => results.push({ ...r, index: valid[i].index }));
    results.sort((a, b) => a.index - b.index);

    const count = (s: EventResult["status"]) => results.filter((r) => r.status === s).length;
    return {
      received: events.length,
      applied: count("applied"),
      skipped: count("skipped"),
      failed: count("error"),
      results,
    };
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
