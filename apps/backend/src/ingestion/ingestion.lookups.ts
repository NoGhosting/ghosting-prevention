import type { Prisma } from "@no-ghosting/db";
import type { CandidateRef, PipelineRef } from "@no-ghosting/shared";
import { IngestError, TERMINAL, type Db, type IngestionSummary } from "./ingestion.types";

// Tenant-scoped lookups and upserts used by IngestionService. All take a
// transaction client so a snapshot or event is applied atomically.

export async function upsertRecruiter(
  tx: Db,
  tenantId: string,
  r: { atsId?: string; email: string; name?: string },
  summary?: IngestionSummary,
): Promise<string> {
  const or: Prisma.RecruiterWhereInput[] = [{ email: r.email }];
  if (r.atsId) or.unshift({ atsId: r.atsId });
  const existing = await tx.recruiter.findFirst({
    where: { tenantId, OR: or },
  });
  if (existing) {
    const data = {
      ...(existing.email !== r.email && { email: r.email }),
      ...(r.name && r.name !== existing.name && { name: r.name }),
      ...(r.atsId && r.atsId !== existing.atsId && { atsId: r.atsId }),
    };
    if (Object.keys(data).length > 0) {
      await tx.recruiter.update({ where: { id: existing.id }, data });
      if (summary) summary.recruiters.updated++;
    }
    return existing.id;
  }
  const created = await tx.recruiter.create({
    data: { tenantId, email: r.email, name: r.name, atsId: r.atsId },
  });
  if (summary) summary.recruiters.created++;
  return created.id;
}

export async function upsertCandidate(
  tx: Db,
  tenantId: string,
  c: { email: string; name: string; phone?: string; atsId?: string },
  summary?: IngestionSummary,
): Promise<string> {
  const existing = await tx.candidate.findUnique({
    where: { email_tenantId: { email: c.email, tenantId } },
  });
  if (existing) {
    const data = {
      ...(c.name !== existing.name && { name: c.name }),
      ...(c.phone && c.phone !== existing.phone && { phone: c.phone }),
      ...(c.atsId && c.atsId !== existing.atsId && { atsId: c.atsId }),
    };
    if (Object.keys(data).length > 0) {
      await tx.candidate.update({ where: { id: existing.id }, data });
      if (summary) summary.candidates.updated++;
    }
    return existing.id;
  }
  const created = await tx.candidate.create({
    data: {
      tenantId,
      email: c.email,
      name: c.name,
      phone: c.phone,
      atsId: c.atsId,
    },
  });
  if (summary) summary.candidates.created++;
  return created.id;
}

export async function findOrCreatePipeline(
  tx: Db,
  tenantId: string,
  ref: PipelineRef,
  origin: string,
) {
  const existing = await tx.pipeline.findFirst({
    where:
      "atsId" in ref
        ? { tenantId, atsId: ref.atsId }
        : { tenantId, name: { equals: ref.name, mode: "insensitive" } },
  });
  if (existing) return existing;
  if ("atsId" in ref) {
    throw new IngestError(
      `Pipeline with atsId "${ref.atsId}" not found; send { "name": … } to create it`,
    );
  }
  return tx.pipeline.create({
    data: { tenantId, name: ref.name, atsSource: origin },
  });
}

export async function findOrCreateStage(tx: Db, pipelineId: string, name: string) {
  const existing = await tx.stage.findFirst({
    where: { pipelineId, name: { equals: name, mode: "insensitive" } },
  });
  if (existing) return existing.id;
  const order = await tx.stage.count({ where: { pipelineId } });
  const created = await tx.stage.create({
    data: { pipelineId, name, order },
  });
  return created.id;
}

/** Stage lookup for status changes: never auto-creates (typos would add stages). */
export async function findStage(tx: Db, pipelineId: string, name: string) {
  const stage = await tx.stage.findFirst({
    where: { pipelineId, name: { equals: name, mode: "insensitive" } },
  });
  if (stage) return stage;
  const known = await tx.stage.findMany({
    where: { pipelineId },
    orderBy: { order: "asc" },
    select: { name: true },
  });
  throw new IngestError(
    `Stage "${name}" not found. Known stages: ${known.map((s) => s.name).join(", ")}`,
  );
}

/** Resolve a candidate's process; requires `pipeline` when it's ambiguous. */
export async function findProcess(
  tx: Db,
  tenantId: string,
  candidate: CandidateRef,
  pipeline?: PipelineRef,
) {
  const candidateWhere: Prisma.CandidateWhereInput =
    "atsId" in candidate
      ? { tenantId, atsId: candidate.atsId }
      : { tenantId, email: candidate.email };
  const pipelineWhere: Prisma.PipelineWhereInput | undefined = pipeline
    ? "atsId" in pipeline
      ? { atsId: pipeline.atsId }
      : { name: { equals: pipeline.name, mode: "insensitive" } }
    : undefined;

  const processes = await tx.candidatePipeline.findMany({
    where: {
      candidate: candidateWhere,
      ...(pipelineWhere && { pipeline: pipelineWhere }),
    },
  });
  if (processes.length === 0) {
    throw new IngestError("Candidate process not found");
  }
  if (processes.length === 1) return processes[0];
  const open = processes.filter((p) => !TERMINAL.has(p.status));
  if (open.length === 1) return open[0];
  throw new IngestError(
    "Candidate is in several pipelines; add `pipeline` to the event",
  );
}
