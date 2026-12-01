import { Injectable, Logger, NotFoundException } from '@nestjs/common'
import { InjectQueue } from '@nestjs/bullmq'
import { Queue } from 'bullmq'
import { PrismaService } from '../prisma/prisma.service'
import { CreateFollowUpRuleDto, UpdateFollowUpRuleDto } from './follow-ups.dto'
import { decideNextAction } from './follow-ups.utils'
import type { FollowUpJobData } from './follow-ups.processor'

/** Sentinel pushed onto nextFollowUpAt when a job is enqueued, so the same
 *  candidate isn't re-enqueued on the next cron tick before the worker runs.
 *  The worker overwrites it with the real next-attempt time (or null) on
 *  completion / failure. */
const REENQUEUE_LOCK_MINUTES = 60

@Injectable()
export class FollowUpsService {
  private readonly logger = new Logger(FollowUpsService.name)

  constructor(
    private prisma: PrismaService,
    @InjectQueue('follow-ups') private followUpQueue: Queue,
  ) {}

  /**
   * Scan processes whose cursor (`nextFollowUpAt`) has come up and decide
   * what to send: a reminder before the deadline, nudges after it, then an
   * escalation, then GHOSTED (see decideNextAction). The cursor is claimed
   * atomically before enqueueing so overlapping cron ticks can't double-send.
   */
  async scheduleOverdueFollowUps(tenantId?: string) {
    const now = new Date()

    const due = await this.prisma.candidatePipeline.findMany({
      where: {
        status: 'ACTIVE',
        nextFollowUpAt: { lte: now },
        ...(tenantId && { pipeline: { tenantId } }),
      },
      include: {
        candidate: true,
        stage: {
          include: {
            followUpRules: {
              where: { active: true },
              orderBy: { delayDays: 'asc' },
            },
          },
        },
      },
    })

    this.logger.log(`Found ${due.length} processes due for a check`)

    let scheduled = 0
    for (const cp of due) {
      // Nudges the recruiter has *ignored*: delivered since the last
      // recruiter→candidate contact. A reply moves lastContactAt forward,
      // which resets the counter. Failed sends and reminders don't count.
      const ignoredNudges = await this.prisma.followUpLog.count({
        where: {
          candidatePipelineId: cp.id,
          kind: 'NUDGE',
          deliveredAt: { not: null },
          ...(cp.lastContactAt && { sentAt: { gte: cp.lastContactAt } }),
        },
      })

      const action = decideNextAction({
        now,
        responseDueAt: cp.responseDueAt,
        reminderSentAt: cp.reminderSentAt,
        escalatedAt: cp.escalatedAt,
        stageHasSla: cp.stage.slaDays != null,
        rules: cp.stage.followUpRules,
        ignoredNudges,
      })

      if (action.type === 'NONE') continue

      if (action.type === 'WAIT') {
        await this.prisma.candidatePipeline.updateMany({
          where: { id: cp.id, nextFollowUpAt: cp.nextFollowUpAt },
          data: { nextFollowUpAt: action.until },
        })
        continue
      }

      if (action.type === 'GHOST') {
        await this.prisma.candidatePipeline.update({
          where: { id: cp.id },
          data: { status: 'GHOSTED', nextFollowUpAt: null },
        })
        this.logger.warn(
          `Candidate ${cp.candidate.name} marked as GHOSTED (max attempts)`,
        )
        continue
      }

      // Push nextFollowUpAt forward BEFORE enqueue. updateMany with a check
      // on the old value so a concurrent cron tick can't grab the same row.
      // The worker overwrites it with the real next time on success.
      const lockUntil = new Date(
        now.getTime() + REENQUEUE_LOCK_MINUTES * 60_000,
      )
      const claim = await this.prisma.candidatePipeline.updateMany({
        where: { id: cp.id, nextFollowUpAt: cp.nextFollowUpAt },
        data: { nextFollowUpAt: lockUntil },
      })
      if (claim.count === 0) continue

      const job: FollowUpJobData =
        action.type === 'REMINDER'
          ? { candidatePipelineId: cp.id, kind: 'REMINDER', attemptNumber: 0 }
          : action.type === 'NUDGE'
            ? {
                candidatePipelineId: cp.id,
                kind: 'NUDGE',
                ruleId: action.rule.id,
                attemptNumber: action.attemptNumber,
              }
            : {
                candidatePipelineId: cp.id,
                kind: 'ESCALATION',
                ruleId: action.rule.id,
                attemptNumber: ignoredNudges,
              }
      await this.followUpQueue.add('send-follow-up', job)
      scheduled++
    }

    return { scheduled }
  }

  /** Get follow-up rules for a stage (scoped to tenant). */
  async getRulesForStage(tenantId: string, stageId: string) {
    await this.assertStageBelongsToTenant(tenantId, stageId)
    return this.prisma.followUpRule.findMany({
      where: { stageId },
      orderBy: { delayDays: 'asc' },
    })
  }

  /** Create a follow-up rule (scoped to tenant). */
  async upsertRule(
    tenantId: string,
    stageId: string,
    data: CreateFollowUpRuleDto,
  ) {
    await this.assertStageBelongsToTenant(tenantId, stageId)
    return this.prisma.followUpRule.create({
      data: { stageId, ...data },
    })
  }

  /** Update a follow-up rule (scoped to tenant). */
  async updateRule(
    tenantId: string,
    ruleId: string,
    data: UpdateFollowUpRuleDto,
  ) {
    const rule = await this.prisma.followUpRule.findFirst({
      where: { id: ruleId, stage: { pipeline: { tenantId } } },
      select: { id: true },
    })
    if (!rule) throw new NotFoundException('Rule not found')
    return this.prisma.followUpRule.update({
      where: { id: ruleId },
      data,
    })
  }

  /** Delete a follow-up rule (scoped to tenant). */
  async deleteRule(tenantId: string, ruleId: string) {
    const rule = await this.prisma.followUpRule.findFirst({
      where: { id: ruleId, stage: { pipeline: { tenantId } } },
      select: { id: true },
    })
    if (!rule) throw new NotFoundException('Rule not found')
    await this.prisma.followUpRule.delete({ where: { id: ruleId } })
    return { deleted: true }
  }

  private async assertStageBelongsToTenant(tenantId: string, stageId: string) {
    const stage = await this.prisma.stage.findFirst({
      where: { id: stageId, pipeline: { tenantId } },
      select: { id: true },
    })
    if (!stage) throw new NotFoundException('Stage not found')
  }
}
