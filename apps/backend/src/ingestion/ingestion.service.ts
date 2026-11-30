import { Injectable, Logger } from "@nestjs/common";
import type { AtsEvent, AtsSyncResult } from "@no-ghosting/shared";
import { PrismaService } from "../prisma/prisma.service";
import {
  findOrCreatePipeline,
  findOrCreateStage,
  findProcess,
  findStage,
  upsertCandidate,
  upsertRecruiter,
} from "./ingestion.lookups";
import { placeCandidate, recordContactWith } from "./ingestion.process";
import {
  emptySummary,
  IngestError,
  type Db,
  type EventResult,
  type IngestionSummary,
  type IngestOptions,
  type PlaceOutcome,
} from "./ingestion.types";

class DryRunRollback extends Error {
  constructor(readonly summary: IngestionSummary) {
    super("dry run");
  }
}

/**
 * The single write path into the domain model. Pull adapters (snapshots),
 * CSV imports (snapshots) and webhooks (events) all end up here, so deadline
 * and history handling is identical for every source.
 */
@Injectable()
export class IngestionService {
  private readonly logger = new Logger(IngestionService.name);

  constructor(private prisma: PrismaService) {}

  // ---------------------------------------------------------------------------
  // Snapshots
  // ---------------------------------------------------------------------------

  /**
   * Upsert a full snapshot inside one transaction. With `dryRun` the
   * transaction is rolled back and only the summary is returned.
   */
  async applySnapshot(
    tenantId: string,
    data: AtsSyncResult,
    opts: IngestOptions,
  ): Promise<IngestionSummary> {
    try {
      return await this.prisma.$transaction(
        async (tx) => {
          const summary = await this.writeSnapshot(tx, tenantId, data, opts);
          if (opts.dryRun) throw new DryRunRollback(summary);
          return summary;
        },
        { maxWait: 10_000, timeout: 120_000 },
      );
    } catch (err) {
      if (err instanceof DryRunRollback) return err.summary;
      throw err;
    }
  }

  private async writeSnapshot(
    tx: Db,
    tenantId: string,
    data: AtsSyncResult,
    opts: IngestOptions,
  ): Promise<IngestionSummary> {
    const summary = emptySummary(!!opts.dryRun);
    summary.errors.push(...data.errors);
    const now = new Date();

    // Recruiters, then their managers (escalation owners)
    const recruiterIdByAtsId = new Map<string, string>();
    const recruiterIdByEmail = new Map<string, string>();
    for (const r of data.recruiters) {
      const id = await upsertRecruiter(tx, tenantId, r, summary);
      if (r.atsId) recruiterIdByAtsId.set(r.atsId, id);
      recruiterIdByEmail.set(r.email.toLowerCase(), id);
    }
    for (const r of data.recruiters) {
      if (!r.managerEmail) continue;
      const recruiterId = recruiterIdByEmail.get(r.email.toLowerCase())!;
      let managerId = recruiterIdByEmail.get(r.managerEmail.toLowerCase());
      if (!managerId) {
        managerId = await upsertRecruiter(
          tx,
          tenantId,
          { email: r.managerEmail },
          summary,
        );
        recruiterIdByEmail.set(r.managerEmail.toLowerCase(), managerId);
      }
      if (managerId !== recruiterId) {
        await tx.recruiter.update({
          where: { id: recruiterId },
          data: { managerId },
        });
      }
    }

    // Pipelines + stages
    const pipelineMap = new Map<
      string,
      { id: string; stageMap: Map<string, string> }
    >();
    for (const pipeline of data.pipelines) {
      // Match by external id, else adopt a same-named pipeline created
      // without one (e.g. by a webhook event).
      let dbPipeline =
        (await tx.pipeline.findFirst({
          where: { tenantId, atsId: pipeline.atsId },
        })) ??
        (await tx.pipeline.findFirst({
          where: {
            tenantId,
            atsId: null,
            name: { equals: pipeline.name, mode: "insensitive" },
          },
        }));
      if (dbPipeline) {
        if (dbPipeline.name !== pipeline.name || dbPipeline.atsId !== pipeline.atsId) {
          dbPipeline = await tx.pipeline.update({
            where: { id: dbPipeline.id },
            data: { name: pipeline.name, atsId: pipeline.atsId },
          });
          summary.pipelines.updated++;
        }
      } else {
        dbPipeline = await tx.pipeline.create({
          data: {
            tenantId,
            name: pipeline.name,
            atsSource: opts.origin,
            atsId: pipeline.atsId,
          },
        });
        summary.pipelines.created++;
      }

      const stageMap = new Map<string, string>();
      for (const stage of pipeline.stages) {
        const existing = await tx.stage.findFirst({
          where: { pipelineId: dbPipeline.id, name: stage.name },
        });
        let stageId: string;
        if (existing) {
          stageId = existing.id;
          if (stage.order !== undefined && existing.order !== stage.order) {
            await tx.stage.update({
              where: { id: existing.id },
              data: { order: stage.order },
            });
            summary.stages.updated++;
          }
        } else {
          const created = await tx.stage.create({
            data: {
              pipelineId: dbPipeline.id,
              name: stage.name,
              order:
                stage.order ??
                (await tx.stage.count({ where: { pipelineId: dbPipeline.id } })),
            },
          });
          stageId = created.id;
          summary.stages.created++;
        }
        stageMap.set(stage.atsId, stageId);
      }
      pipelineMap.set(pipeline.atsId, { id: dbPipeline.id, stageMap });
    }

    // Candidates + their process in a pipeline
    for (const c of data.candidates) {
      const pipelineInfo = c.pipelineAtsId
        ? pipelineMap.get(c.pipelineAtsId)
        : undefined;
      if (c.pipelineAtsId && !pipelineInfo) {
        summary.errors.push({
          entity: "candidate",
          atsId: c.atsId,
          message: `Unknown pipeline "${c.pipelineAtsId}" for ${c.email}`,
        });
        continue;
      }
      const stageId =
        pipelineInfo && c.currentStage
          ? pipelineInfo.stageMap.get(c.currentStage)
          : undefined;
      if (pipelineInfo && !stageId) {
        summary.errors.push({
          entity: "candidate",
          atsId: c.atsId,
          message: `Unknown stage "${c.currentStage ?? ""}" for ${c.email}`,
        });
        continue;
      }

      const candidateId = await upsertCandidate(tx, tenantId, c, summary);
      if (!pipelineInfo || !stageId) continue;

      let recruiterId: string | null | undefined;
      const recruiterRef = c.assignedRecruiterAtsId ?? c.assignedRecruiterEmail;
      if (recruiterRef) {
        recruiterId =
          (c.assignedRecruiterAtsId
            ? recruiterIdByAtsId.get(c.assignedRecruiterAtsId)
            : recruiterIdByEmail.get(recruiterRef.toLowerCase())) ?? null;
        if (!recruiterId) {
          summary.errors.push({
            entity: "candidate",
            atsId: c.atsId,
            message: `Unknown recruiter "${recruiterRef}" for ${c.email}; imported without an owner`,
          });
        }
      }

      const { outcome } = await placeCandidate(tx, {
        candidateId,
        pipelineId: pipelineInfo.id,
        stageId,
        recruiterId,
        lastContactAt: c.lastContactAt ?? c.appliedAt,
        status: c.status,
        occurredAt: now,
        source: opts.source,
      });
      this.count(summary, outcome);
    }

    return summary;
  }

  // ---------------------------------------------------------------------------
  // Events
  // ---------------------------------------------------------------------------

  /** Apply events one by one; one failing event doesn't block the others. */
  async applyEvents(
    tenantId: string,
    events: AtsEvent[],
    opts: Omit<IngestOptions, "dryRun">,
  ): Promise<EventResult[]> {
    const results: EventResult[] = [];
    for (const [index, event] of events.entries()) {
      const base = { index, eventId: event.eventId, type: event.type };
      try {
        const r = await this.prisma.$transaction((tx) =>
          this.applyEvent(tx, tenantId, event, opts),
        );
        results.push({ ...base, ...r });
      } catch (err) {
        if (!(err instanceof IngestError)) {
          this.logger.error(`Event ${index} (${event.type}) failed`, err as Error);
        }
        results.push({
          ...base,
          status: "error",
          message:
            err instanceof IngestError ? err.message : "Internal error",
        });
      }
    }
    return results;
  }

  private async applyEvent(
    tx: Db,
    tenantId: string,
    event: AtsEvent,
    opts: Omit<IngestOptions, "dryRun">,
  ): Promise<Omit<EventResult, "index" | "eventId" | "type">> {
    const occurredAt = event.occurredAt ? new Date(event.occurredAt) : new Date();
    if (Number.isNaN(occurredAt.getTime())) {
      throw new IngestError("occurredAt is not a valid date");
    }

    switch (event.type) {
      case "candidate.upserted": {
        const recruiterId = event.recruiter
          ? await upsertRecruiter(tx, tenantId, event.recruiter)
          : undefined;
        const pipeline = await findOrCreatePipeline(
          tx,
          tenantId,
          event.pipeline,
          opts.origin,
        );
        const stageId = await findOrCreateStage(tx, pipeline.id, event.stage);
        const candidateId = await upsertCandidate(tx, tenantId, event.candidate);
        const placed = await placeCandidate(tx, {
          candidateId,
          pipelineId: pipeline.id,
          stageId,
          recruiterId,
          occurredAt,
          source: opts.source,
        });
        return {
          status: placed.outcome === "unchanged" ? "skipped" : "applied",
          message: placed.reason ?? placed.outcome,
          candidatePipelineId: placed.id,
        };
      }

      case "stage.changed": {
        const cp = await findProcess(tx, tenantId, event.candidate, event.pipeline);
        const stage = await findStage(tx, cp.pipelineId, event.stage);
        const placed = await placeCandidate(tx, {
          candidateId: cp.candidateId,
          pipelineId: cp.pipelineId,
          stageId: stage.id,
          occurredAt,
          source: opts.source,
        });
        return {
          status: placed.outcome === "unchanged" ? "skipped" : "applied",
          message: placed.reason ?? `moved to ${stage.name}`,
          candidatePipelineId: cp.id,
        };
      }

      case "status.changed": {
        const cp = await findProcess(tx, tenantId, event.candidate, event.pipeline);
        const placed = await placeCandidate(tx, {
          candidateId: cp.candidateId,
          pipelineId: cp.pipelineId,
          stageId: cp.currentStageId,
          status: event.status,
          occurredAt,
          source: opts.source,
        });
        return {
          status: placed.outcome === "unchanged" ? "skipped" : "applied",
          message: placed.reason ?? `status ${event.status}`,
          candidatePipelineId: cp.id,
        };
      }

      case "recruiter.replied": {
        const cp = await findProcess(tx, tenantId, event.candidate, event.pipeline);
        const updated = await recordContactWith(tx, cp, occurredAt);
        return updated
          ? { status: "applied", message: "deadline reset", candidatePipelineId: cp.id }
          : { status: "skipped", message: `process is ${cp.status}`, candidatePipelineId: cp.id };
      }

      default: {
        const unknown = event as { type?: unknown };
        throw new IngestError(`Unknown event type "${String(unknown.type)}"`);
      }
    }
  }

  // ---------------------------------------------------------------------------
  // Contact (manual "contacted" button, recruiter-replied webhook)
  // ---------------------------------------------------------------------------

  /**
   * Record that the recruiter contacted the candidate: resets the deadline
   * and reopens GHOSTED processes. The caller is responsible for tenant
   * scoping. Returns null for closed processes.
   */
  async recordContact(
    candidatePipelineId: string,
    at: Date = new Date(),
    slaDaysOverride?: number,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const cp = await tx.candidatePipeline.findUniqueOrThrow({
        where: { id: candidatePipelineId },
      });
      return recordContactWith(tx, cp, at, slaDaysOverride);
    });
  }

  private count(summary: IngestionSummary, outcome: PlaceOutcome) {
    if (outcome === "created") summary.processes.created++;
    else if (outcome === "stageChanged") summary.processes.stageChanges++;
    else if (outcome === "closed") summary.processes.closed++;
    else if (outcome === "updated") summary.processes.updated++;
  }

}
