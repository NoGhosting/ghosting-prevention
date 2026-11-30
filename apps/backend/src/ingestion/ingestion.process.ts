import type { CandidateStatus, Prisma } from "@no-ghosting/db";
import { computeDeadline, resolveSlaDays } from "../follow-ups/deadline.utils";
import {
  TERMINAL,
  type Db,
  type PlaceInput,
  type PlaceOutcome,
} from "./ingestion.types";

// Process (CandidatePipeline) state transitions: placement, stage moves,
// closing, and the response-deadline clock. Every write records history.

/**
 * Put a candidate at a stage of a pipeline (create the process, move it,
 * close it, or refresh contact info), writing StageEvents and resetting the
 * deadline where needed.
 */
export async function placeCandidate(
  tx: Db,
  input: PlaceInput,
): Promise<{ id: string; outcome: PlaceOutcome; reason?: string }> {
  const existing = await tx.candidatePipeline.findUnique({
    where: {
      candidateId_pipelineId: {
        candidateId: input.candidateId,
        pipelineId: input.pipelineId,
      },
    },
  });

  if (!existing) {
    const status: CandidateStatus = input.status ?? "ACTIVE";
    const from = input.lastContactAt ?? input.occurredAt;
    const clock =
      status === "ACTIVE"
        ? await clockReset(tx, input.stageId, from)
        : { lastContactAt: from, nextFollowUpAt: null };
    const created = await tx.candidatePipeline.create({
      data: {
        candidateId: input.candidateId,
        pipelineId: input.pipelineId,
        currentStageId: input.stageId,
        assignedRecruiterId: input.recruiterId ?? null,
        stageEnteredAt: input.occurredAt,
        status,
        ...clock,
      },
    });
    await tx.stageEvent.create({
      data: {
        candidatePipelineId: created.id,
        toStageId: input.stageId,
        status,
        source: input.source,
        occurredAt: input.occurredAt,
      },
    });
    return { id: created.id, outcome: "created" };
  }

  const data: Prisma.CandidatePipelineUncheckedUpdateInput = {};
  let outcome: PlaceOutcome = "unchanged";
  let reason: string | undefined;

  if (
    input.recruiterId !== undefined &&
    input.recruiterId !== existing.assignedRecruiterId
  ) {
    data.assignedRecruiterId = input.recruiterId;
    outcome = "updated";
  }

  const stageMoved = input.stageId !== existing.currentStageId;

  if (TERMINAL.has(existing.status)) {
    reason = `process is ${existing.status}`;
  } else if (input.status && input.status !== existing.status) {
    Object.assign(data, {
      status: input.status,
      nextFollowUpAt: null,
      ...(stageMoved && {
        currentStageId: input.stageId,
        stageEnteredAt: input.occurredAt,
      }),
    });
    await tx.stageEvent.create({
      data: {
        candidatePipelineId: existing.id,
        fromStageId: stageMoved ? existing.currentStageId : null,
        toStageId: stageMoved ? input.stageId : null,
        status: input.status,
        source: input.source,
        occurredAt: input.occurredAt,
      },
    });
    outcome = "closed";
  } else if (stageMoved) {
    // Moving a candidate counts as contact: the clock restarts at the new stage.
    Object.assign(data, {
      currentStageId: input.stageId,
      stageEnteredAt: input.occurredAt,
      status: "ACTIVE",
      ...(await clockReset(tx, input.stageId, input.occurredAt)),
    });
    await tx.stageEvent.create({
      data: {
        candidatePipelineId: existing.id,
        fromStageId: existing.currentStageId,
        toStageId: input.stageId,
        source: input.source,
        occurredAt: input.occurredAt,
      },
    });
    outcome = "stageChanged";
  } else if (
    input.lastContactAt &&
    (!existing.lastContactAt || input.lastContactAt > existing.lastContactAt)
  ) {
    Object.assign(data, {
      status: "ACTIVE",
      ...(await clockReset(tx, existing.currentStageId, input.lastContactAt)),
    });
    outcome = "updated";
  } else if (outcome === "unchanged") {
    reason = "already up to date";
  }

  if (Object.keys(data).length > 0) {
    await tx.candidatePipeline.update({ where: { id: existing.id }, data });
  }
  return { id: existing.id, outcome, reason };
}

/** Fields that restart the response-deadline clock at `from`. */
export async function clockReset(
  tx: Db,
  stageId: string,
  from: Date,
  slaDaysOverride?: number,
) {
  const stage = await tx.stage.findUniqueOrThrow({
    where: { id: stageId },
    include: { followUpRules: { where: { active: true } } },
  });
  const slaDays = slaDaysOverride ?? resolveSlaDays(stage, stage.followUpRules);
  return {
    lastContactAt: from,
    ...computeDeadline({
      from,
      slaDays,
      remindBeforeHours: stage.remindBeforeHours,
    }),
    reminderSentAt: null,
    escalatedAt: null,
  };
}

export async function recordContactWith(
  tx: Db,
  cp: { id: string; currentStageId: string; status: CandidateStatus },
  at: Date,
  slaDaysOverride?: number,
) {
  if (TERMINAL.has(cp.status)) return null;
  return tx.candidatePipeline.update({
    where: { id: cp.id },
    data: {
      ...(await clockReset(tx, cp.currentStageId, at, slaDaysOverride)),
      status: "ACTIVE",
    },
  });
}

