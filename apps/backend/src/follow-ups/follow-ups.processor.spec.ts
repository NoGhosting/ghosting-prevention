jest.mock("@no-ghosting/channels", () => ({
  emailChannel: { send: jest.fn() },
  smsChannel: { send: jest.fn() },
}));

import { emailChannel } from "@no-ghosting/channels";
import { FollowUpsProcessor } from "./follow-ups.processor";

const send = emailChannel.send as jest.Mock;
const DUE = new Date("2026-11-30T12:00:00Z");

function makeCp(overrides: Record<string, unknown> = {}) {
  return {
    id: "cp-1",
    status: "ACTIVE",
    lastContactAt: new Date("2026-11-20T12:00:00Z"),
    responseDueAt: DUE,
    reminderSentAt: null,
    escalatedAt: null,
    candidate: { name: "Jan", email: "jan@x.com" },
    pipeline: {
      tenantId: "t1",
      name: "Dev",
      tenant: { name: "Demo", escalationEmail: "fallback@x.com" },
    },
    stage: { name: "Phone Screen" },
    assignedRecruiter: {
      email: "rec@x.com",
      name: "Maria",
      slackId: null,
      manager: { email: "boss@x.com", name: "Hanna", slackId: null },
    },
    ...overrides,
  };
}

function setup(cp: unknown, rule: unknown = null) {
  const prisma = {
    candidatePipeline: {
      findUnique: jest.fn().mockResolvedValue(cp),
      update: jest.fn().mockResolvedValue({}),
    },
    followUpRule: { findUnique: jest.fn().mockResolvedValue(rule) },
    channelConfig: { findUnique: jest.fn().mockResolvedValue({ config: {} }) },
    followUpLog: { create: jest.fn().mockResolvedValue({}) },
  };
  return { processor: new FollowUpsProcessor(prisma as never), prisma };
}

const job = (data: Record<string, unknown>) =>
  ({ data: { candidatePipelineId: "cp-1", attemptNumber: 0, ...data } }) as never;

describe("FollowUpsProcessor", () => {
  beforeEach(() => {
    jest.useFakeTimers().setSystemTime(new Date("2026-11-29T12:00:00Z"));
    send.mockReset().mockResolvedValue({ success: true });
  });
  afterEach(() => jest.useRealTimers());

  it("sends a reminder to the recruiter and parks the cursor on the deadline", async () => {
    const { processor, prisma } = setup(makeCp());

    await processor.process(job({ kind: "REMINDER" }));

    const message = send.mock.calls[0][0];
    expect(message.to.email).toBe("rec@x.com");
    expect(message.subject).toBe("Reminder: get back to Jan by 2026-11-30");
    expect(prisma.followUpLog.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ kind: "REMINDER", recipientEmail: "rec@x.com" }),
    });
    expect(prisma.candidatePipeline.update).toHaveBeenCalledWith({
      where: { id: "cp-1" },
      data: { reminderSentAt: new Date("2026-11-29T12:00:00Z"), nextFollowUpAt: DUE },
    });
  });

  it("skips a stale reminder", async () => {
    const { processor } = setup(makeCp({ reminderSentAt: new Date() }));
    await processor.process(job({ kind: "REMINDER" }));
    expect(send).not.toHaveBeenCalled();
  });

  it("escalates to the recruiter's manager and flags GHOSTED", async () => {
    const { processor, prisma } = setup(makeCp());

    await processor.process(job({ kind: "ESCALATION", ruleId: "r1", attemptNumber: 3 }));

    const message = send.mock.calls[0][0];
    expect(message.to.email).toBe("boss@x.com");
    expect(message.body).toContain("Hi Hanna");
    expect(message.body).toContain("Maria hasn't contacted Jan");
    expect(prisma.candidatePipeline.update).toHaveBeenCalledWith({
      where: { id: "cp-1" },
      data: expect.objectContaining({ status: "GHOSTED", nextFollowUpAt: null }),
    });
  });

  it("falls back to the tenant escalation email", async () => {
    const cp = makeCp();
    (cp.assignedRecruiter as { manager: unknown }).manager = null;
    const { processor } = setup(cp);

    await processor.process(job({ kind: "ESCALATION" }));

    expect(send.mock.calls[0][0].to.email).toBe("fallback@x.com");
  });

  it("logs once and moves on when there is nobody to escalate to", async () => {
    const cp = makeCp({
      pipeline: { tenantId: "t1", name: "Dev", tenant: { name: "D", escalationEmail: null } },
    });
    (cp.assignedRecruiter as { manager: unknown }).manager = null;
    const { processor, prisma } = setup(cp);

    await processor.process(job({ kind: "ESCALATION" }));

    expect(send).not.toHaveBeenCalled();
    expect(prisma.followUpLog.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        kind: "ESCALATION",
        failureReason: expect.stringContaining("No escalation recipient"),
      }),
    });
    expect(prisma.candidatePipeline.update).toHaveBeenCalledWith({
      where: { id: "cp-1" },
      data: expect.objectContaining({ status: "GHOSTED" }),
    });
  });

  it("nudges with the rule template and schedules the next nudge", async () => {
    const rule = {
      id: "r1",
      active: true,
      delayDays: 2,
      channelType: "EMAIL",
      templateSubject: "{{candidateName}} waits {{daysSilent}}d",
      templateBody: "Hi {{recruiterName}}",
    };
    const { processor, prisma } = setup(makeCp(), rule);

    await processor.process(job({ ruleId: "r1", attemptNumber: 1 })); // legacy job: no kind

    expect(send.mock.calls[0][0]).toMatchObject({ subject: "Jan waits 9d", body: "Hi Maria" });
    expect(prisma.candidatePipeline.update).toHaveBeenCalledWith({
      where: { id: "cp-1" },
      data: { nextFollowUpAt: new Date("2026-12-01T12:00:00Z") },
    });
  });

  it("keeps the claim lock (retry later) when delivery fails", async () => {
    send.mockResolvedValue({ success: false, error: "SMTP down" });
    const { processor, prisma } = setup(makeCp());

    await processor.process(job({ kind: "REMINDER" }));

    expect(prisma.followUpLog.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ failureReason: "SMTP down" }),
    });
    expect(prisma.candidatePipeline.update).not.toHaveBeenCalled();
  });
});
