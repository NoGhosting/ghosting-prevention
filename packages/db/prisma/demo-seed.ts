/**
 * Data for `npm run demo` (docs/DEMO.md). Wipes the demo database and rebuilds
 * it with dates relative to now, so one follow-up check always produces exactly
 * one reminder, one nudge and one escalation.
 */
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@prisma/client";

const url = process.env.DATABASE_URL ?? "";
if (!URL.canParse(url) || !new URL(url).pathname.endsWith("_demo")) {
  console.error("Refusing to run: this seed deletes data and only accepts a *_demo database.");
  process.exit(1);
}
const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });

const TENANT_ID = "demo-tenant"; // the dashboard's hardcoded tenant
const MS_PER_DAY = 24 * 60 * 60 * 1000;
const now = Date.now();
const daysAgo = (d: number) => new Date(now - d * MS_PER_DAY);

const recruiters = {
  maria: { email: "maria.nowicka@demo.example.com", name: "Maria Nowicka" },
  john: { email: "john.carter@demo.example.com", name: "John Carter" },
};

/** Days between nudges, for every rule. */
const NUDGE_EVERY = 2;

const pipelines = [
  {
    key: "be",
    name: "Backend Engineer",
    stages: [
      { name: "Applied", slaDays: 3 },
      { name: "Phone Screen", slaDays: 5 },
      { name: "Technical Interview", slaDays: 5 },
      { name: "Final Round", slaDays: 3 },
      { name: "Offer", slaDays: 2 },
    ],
  },
  {
    key: "pd",
    name: "Product Designer",
    stages: [
      { name: "Applied", slaDays: 3 },
      { name: "Portfolio Review", slaDays: 4 },
      { name: "Final Round", slaDays: 3 },
    ],
  },
];

interface DemoCandidate {
  name: string;
  email: string;
  pipeline: string;
  recruiter: keyof typeof recruiters;
  /** Days ago the candidate entered each stage so far, first to current. */
  entered: number[];
  /** Days since the recruiter's last contact. */
  contact: number;
  /** Days ago each ignored nudge was delivered. */
  nudges?: number[];
  status?: "HIRED" | "REJECTED" | "GHOSTED";
  /** Days ago the process was closed. */
  closed?: number;
}

const candidates: DemoCandidate[] = [
  // Picked up by the next check:
  // deadline in ~22h -> REMINDER
  { name: "Anna Nowak", email: "anna.nowak@example.com", pipeline: "be", recruiter: "maria", entered: [7, 4.1], contact: 4.1 },
  // deadline passed, no nudge yet -> NUDGE #1
  { name: "Ewa Kamińska", email: "ewa.kaminska@example.com", pipeline: "be", recruiter: "john", entered: [5.2], contact: 5.2 },
  // both nudges ignored -> ESCALATION to the manager
  { name: "Piotr Mazur", email: "piotr.mazur@example.com", pipeline: "be", recruiter: "maria", entered: [24, 21, 16, 9.2], contact: 9.2, nudges: [6.1, 4.1] },

  // Left alone by the next check:
  { name: "Tomasz Wiśniewski", email: "tomasz.wisniewski@example.com", pipeline: "be", recruiter: "john", entered: [9, 6, 1], contact: 1 },
  { name: "Julia Dąbrowska", email: "julia.dabrowska@example.com", pipeline: "be", recruiter: "maria", entered: [0.5], contact: 0.5 },
  { name: "Marek Wójcik", email: "marek.wojcik@example.com", pipeline: "pd", recruiter: "john", entered: [9, 6.5], contact: 6.5, nudges: [1] },
  { name: "Zofia Krawczyk", email: "zofia.krawczyk@example.com", pipeline: "pd", recruiter: "maria", entered: [4, 2], contact: 2 },

  // Finished processes, for the report:
  { name: "Katarzyna Zielińska", email: "katarzyna.zielinska@example.com", pipeline: "be", recruiter: "john", entered: [28, 25, 20], contact: 20, nudges: [15, 13, 11], status: "GHOSTED" },
  { name: "Michał Kowalczyk", email: "michal.kowalczyk@example.com", pipeline: "be", recruiter: "maria", entered: [26, 24, 20, 15, 12], contact: 12, status: "HIRED", closed: 11 },
  { name: "Agnieszka Lewandowska", email: "agnieszka.lewandowska@example.com", pipeline: "be", recruiter: "john", entered: [18, 14, 10], contact: 10, nudges: [4.5], status: "REJECTED", closed: 4 },
  { name: "Adam Zając", email: "adam.zajac@example.com", pipeline: "pd", recruiter: "maria", entered: [22, 20, 17], contact: 17, status: "HIRED", closed: 15 },
];

async function main() {
  // Processes reference stages without a cascade, so they have to go first.
  await prisma.candidatePipeline.deleteMany();
  await prisma.tenant.deleteMany();

  await prisma.tenant.create({
    data: {
      id: TENANT_ID,
      name: "Demo Company",
      slug: "demo",
      escalationEmail: "talent-lead@demo.example.com",
    },
  });
  const manager = await prisma.recruiter.create({
    data: {
      tenantId: TENANT_ID,
      email: "hanna.zielinska@demo.example.com",
      name: "Hanna Zielińska (Head of Talent)",
    },
  });
  const recruiterIds: Record<string, string> = {};
  for (const [key, r] of Object.entries(recruiters)) {
    const created = await prisma.recruiter.create({
      data: { ...r, tenantId: TENANT_ID, managerId: manager.id },
    });
    recruiterIds[key] = created.id;
  }

  for (const p of pipelines) {
    await prisma.pipeline.create({
      data: { id: `demo-${p.key}`, tenantId: TENANT_ID, name: p.name, atsSource: "demo" },
    });
    for (const [order, s] of p.stages.entries()) {
      const id = `demo-${p.key}-${order}`;
      await prisma.stage.create({ data: { id, pipelineId: `demo-${p.key}`, order, ...s } });
      const finalRound = s.name === "Final Round";
      await prisma.followUpRule.create({
        data: {
          id: `${id}-rule`,
          stageId: id,
          delayDays: NUDGE_EVERY,
          channelType: "EMAIL",
          maxAttempts: finalRound ? 2 : 3,
          escalate: true,
          templateSubject: "{{candidateName}} is waiting for your reply ({{daysSilent}} days)",
          templateBody: [
            "Hi {{recruiterName}},",
            "",
            "{{candidateName}} ({{candidateEmail}}) has been waiting {{daysSilent}} days at the {{stageName}} stage of {{pipelineName}}.",
            "The response deadline was {{dueDate}}. This is nudge #{{attemptNumber}}.",
            "",
            "Even a short update keeps the candidate in the process.",
            "",
            "— No Ghosting",
          ].join("\n"),
        },
      });
    }
  }

  for (const c of candidates) {
    const stageIndex = c.entered.length - 1;
    const stageId = (i: number) => `demo-${c.pipeline}-${i}`;
    const { slaDays } = pipelines.find((p) => p.key === c.pipeline)!.stages[stageIndex];
    const nudges = c.nudges ?? [];
    const active = !c.status;
    // Same cursor as the app: 24h before the deadline, then after each nudge.
    const cursor = nudges.length
      ? daysAgo(nudges[nudges.length - 1] - NUDGE_EVERY)
      : daysAgo(c.contact - slaDays + 1);

    await prisma.candidatePipeline.create({
      data: {
        candidate: { create: { tenantId: TENANT_ID, name: c.name, email: c.email } },
        pipeline: { connect: { id: `demo-${c.pipeline}` } },
        stage: { connect: { id: stageId(stageIndex) } },
        assignedRecruiter: { connect: { id: recruiterIds[c.recruiter] } },
        status: c.status ?? "ACTIVE",
        lastContactAt: daysAgo(c.contact),
        stageEnteredAt: daysAgo(c.entered[stageIndex]),
        responseDueAt: active ? daysAgo(c.contact - slaDays) : null,
        nextFollowUpAt: active ? cursor : null,
        stageEvents: {
          create: [
            ...c.entered.map((d, i) => ({
              fromStageId: i ? stageId(i - 1) : null,
              toStageId: stageId(i),
              source: "SYNC" as const,
              occurredAt: daysAgo(d),
            })),
            ...(c.closed !== undefined
              ? [{ status: c.status, source: "SYNC" as const, occurredAt: daysAgo(c.closed) }]
              : []),
          ],
        },
        followUpLogs: {
          create: nudges.map((d, i) => ({
            ruleId: `${stageId(stageIndex)}-rule`,
            kind: "NUDGE" as const,
            channelType: "EMAIL" as const,
            recipientEmail: recruiters[c.recruiter].email,
            attemptNumber: i + 1,
            sentAt: daysAgo(d),
            deliveredAt: daysAgo(d),
          })),
        },
      },
    });
  }

  await prisma.channelConfig.create({
    data: {
      tenantId: TENANT_ID,
      channelType: "EMAIL",
      // Mailpit from docker-compose.demo.yml; accepts any credentials.
      config: {
        host: "127.0.0.1", // not localhost: may resolve to ::1, where Mailpit does not listen
        port: 1025,
        secure: false,
        user: "demo",
        pass: "demo",
        fromName: "No Ghosting",
        fromEmail: "noreply@demo.example.com",
      },
    },
  });
  console.log(`Demo data ready: ${candidates.length} candidates, ${pipelines.length} pipelines.`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
