import { Processor, WorkerHost } from "@nestjs/bullmq";
import { Logger } from "@nestjs/common";
import { Job } from "bullmq";
import type { NotificationKind, Prisma } from "@no-ghosting/db";
import { emailChannel, smsChannel } from "@no-ghosting/channels";
import type { FollowUpMessage } from "@no-ghosting/shared";
import { PrismaService } from "../prisma/prisma.service";
import { daysSince, renderTemplate } from "./follow-ups.utils";
import { DEFAULT_TEMPLATES, formatDate } from "./templates";

export interface FollowUpJobData {
  candidatePipelineId: string;
  /** Missing on jobs queued before v0.2: treated as NUDGE. */
  kind?: NotificationKind;
  ruleId?: string;
  attemptNumber: number;
}

const MS_PER_DAY = 24 * 60 * 60 * 1000;

@Processor("follow-ups")
export class FollowUpsProcessor extends WorkerHost {
  private readonly logger = new Logger(FollowUpsProcessor.name);

  constructor(private prisma: PrismaService) {
    super();
  }

  async process(job: Job<FollowUpJobData>) {
    const { candidatePipelineId, ruleId, attemptNumber } = job.data;
    const kind: NotificationKind = job.data.kind ?? "NUDGE";
    const now = new Date();

    const cp = await this.prisma.candidatePipeline.findUnique({
      where: { id: candidatePipelineId },
      include: {
        candidate: true,
        pipeline: { include: { tenant: true } },
        stage: true,
        assignedRecruiter: { include: { manager: true } },
      },
    });
    if (!cp || cp.status !== "ACTIVE") return;
    // Stale jobs: already handled for the current deadline.
    if (kind === "REMINDER" && cp.reminderSentAt) return;
    if (kind === "ESCALATION" && cp.escalatedAt) return;

    const rule = ruleId
      ? await this.prisma.followUpRule.findUnique({ where: { id: ruleId } })
      : null;
    if (kind === "NUDGE" && (!rule || !rule.active)) return;

    // What to write once this notification is done (sent, or impossible to send).
    const advance: Prisma.CandidatePipelineUpdateInput =
      kind === "REMINDER"
        ? { reminderSentAt: now, nextFollowUpAt: cp.responseDueAt ?? now }
        : kind === "NUDGE"
          ? { nextFollowUpAt: new Date(now.getTime() + rule!.delayDays * MS_PER_DAY) }
          : { escalatedAt: now, status: "GHOSTED", nextFollowUpAt: null };

    const recruiter = cp.assignedRecruiter;
    const recipient =
      kind === "ESCALATION"
        ? (recruiter?.manager ??
          (cp.pipeline.tenant.escalationEmail
            ? { email: cp.pipeline.tenant.escalationEmail, name: null, slackId: null }
            : null))
        : recruiter;
    const channelType = kind === "NUDGE" ? rule!.channelType : "EMAIL";
    const logBase = { candidatePipelineId, ruleId: rule?.id, kind, channelType, attemptNumber };

    if (!recipient) {
      const reason =
        kind === "ESCALATION"
          ? "No escalation recipient (recruiter manager or tenant escalationEmail)"
          : "No assigned recruiter";
      this.logger.warn(`${kind} for ${cp.candidate.name} skipped: ${reason}`);
      // Permanent problem: log once and move on instead of retrying every hour.
      await this.prisma.followUpLog.create({
        data: { ...logBase, failedAt: now, failureReason: reason },
      });
      await this.prisma.candidatePipeline.update({
        where: { id: candidatePipelineId },
        data: advance,
      });
      return;
    }

    const channelConfig = await this.prisma.channelConfig.findUnique({
      where: {
        tenantId_channelType: {
          tenantId: cp.pipeline.tenantId,
          channelType,
        },
      },
    });
    if (!channelConfig) {
      // Retried when the claim lock expires, once the channel is configured.
      this.logger.error(
        `No ${channelType} channel configured for tenant ${cp.pipeline.tenant.name}`,
      );
      return;
    }

    const daysSilent = daysSince(cp.lastContactAt, now);
    const vars = {
      recruiterName: recruiter?.name ?? recruiter?.email ?? "the recruiter",
      managerName: recipient.name ?? recipient.email,
      candidateName: cp.candidate.name,
      candidateEmail: cp.candidate.email,
      pipelineName: cp.pipeline.name,
      stageName: cp.stage.name,
      daysSilent: String(daysSilent),
      attemptNumber: String(attemptNumber),
      dueDate: formatDate(cp.responseDueAt),
    };
    const template =
      kind === "NUDGE"
        ? { subject: rule!.templateSubject, body: rule!.templateBody }
        : DEFAULT_TEMPLATES[kind];

    const message: FollowUpMessage = {
      to: { email: recipient.email, slackId: recipient.slackId ?? undefined },
      subject: template.subject ? renderTemplate(template.subject, vars) : undefined,
      body: renderTemplate(template.body, vars),
      recruiterName: recipient.name ?? undefined,
      candidateName: cp.candidate.name,
      candidateEmail: cp.candidate.email,
      pipelineName: cp.pipeline.name,
      stageName: cp.stage.name,
      daysSilent,
      attemptNumber,
    };

    const channel = channelType === "EMAIL" ? emailChannel : smsChannel;
    const result = await channel.send(
      message,
      channelConfig.config as Record<string, unknown>,
    );

    await this.prisma.followUpLog.create({
      data: {
        ...logBase,
        recipientEmail: recipient.email,
        deliveredAt: result.success ? now : undefined,
        failedAt: result.success ? undefined : now,
        failureReason: result.error,
      },
    });

    // On failure the claim lock stays, so the scan retries after it expires.
    if (result.success) {
      await this.prisma.candidatePipeline.update({
        where: { id: candidatePipelineId },
        data: advance,
      });
    }

    this.logger.log(
      `${kind} ${result.success ? "sent" : "failed"} to ${recipient.email} re ${cp.candidate.name} (attempt ${attemptNumber})`,
    );
  }
}
