import { daysSince, decideNextAction, renderTemplate } from "./follow-ups.utils";

describe("daysSince", () => {
  const now = new Date("2026-11-27T12:00:00Z");

  it("returns 0 when there was no contact yet", () => {
    expect(daysSince(null, now)).toBe(0);
  });

  it("counts whole elapsed days, rounding down", () => {
    expect(daysSince(new Date("2026-11-24T12:00:00Z"), now)).toBe(3);
    expect(daysSince(new Date("2026-11-24T13:00:00Z"), now)).toBe(2);
  });

  it("never returns a negative number for future dates", () => {
    expect(daysSince(new Date("2026-12-01T00:00:00Z"), now)).toBe(0);
  });
});

describe("renderTemplate", () => {
  const vars = { recruiterName: "Anna", candidateName: "Jan", daysSilent: "5" };

  it("replaces known variables", () => {
    expect(
      renderTemplate(
        "Hi {{recruiterName}}, {{candidateName}} has waited {{daysSilent}} days",
        vars,
      ),
    ).toBe("Hi Anna, Jan has waited 5 days");
  });

  it("renders unknown variables as empty string", () => {
    expect(renderTemplate("Stage: {{stageName}}.", vars)).toBe("Stage: .");
  });

  it("does not leak Object.prototype members", () => {
    expect(renderTemplate("{{constructor}}{{toString}}", vars)).toBe("");
  });
});

describe("decideNextAction", () => {
  const now = new Date("2026-11-27T12:00:00Z");
  const before = new Date("2026-11-28T12:00:00Z");
  const after = new Date("2026-11-26T12:00:00Z");
  const r1 = { id: "r1", maxAttempts: 2, escalate: false };
  const r2 = { id: "r2", maxAttempts: 3, escalate: true };
  const base = {
    now,
    responseDueAt: before,
    reminderSentAt: null,
    escalatedAt: null,
    stageHasSla: true,
    rules: [r1, r2],
    ignoredNudges: 0,
  };

  it("does nothing for stages without SLA or rules", () => {
    expect(decideNextAction({ ...base, stageHasSla: false, rules: [] })).toEqual({
      type: "NONE",
    });
  });

  it("sends one reminder before the deadline", () => {
    expect(decideNextAction(base)).toEqual({ type: "REMINDER" });
  });

  it("waits for the deadline once the reminder is out", () => {
    expect(decideNextAction({ ...base, reminderSentAt: now })).toEqual({
      type: "WAIT",
      until: before,
    });
  });

  it("reminds even on SLA-only stages, but doesn't nudge without rules", () => {
    expect(decideNextAction({ ...base, rules: [] })).toEqual({ type: "REMINDER" });
    expect(decideNextAction({ ...base, rules: [], responseDueAt: after })).toEqual({
      type: "NONE",
    });
  });

  it("nudges after the deadline, picking the rule by attempt index", () => {
    expect(decideNextAction({ ...base, responseDueAt: after })).toEqual({
      type: "NUDGE",
      rule: r1,
      attemptNumber: 1,
    });
    expect(decideNextAction({ ...base, responseDueAt: after, ignoredNudges: 1 })).toEqual({
      type: "NUDGE",
      rule: r2,
      attemptNumber: 2,
    });
  });

  it("treats a missing deadline (pre-SLA rows) as overdue", () => {
    expect(decideNextAction({ ...base, responseDueAt: null }).type).toBe("NUDGE");
  });

  it("escalates once when the last rule's attempts are used up", () => {
    expect(decideNextAction({ ...base, responseDueAt: after, ignoredNudges: 3 })).toEqual({
      type: "ESCALATE",
      rule: r2,
    });
  });

  it("ghosts after the escalation was sent", () => {
    expect(
      decideNextAction({ ...base, responseDueAt: after, ignoredNudges: 3, escalatedAt: now }),
    ).toEqual({ type: "GHOST" });
  });

  it("ghosts directly when the rule doesn't escalate", () => {
    expect(
      decideNextAction({ ...base, rules: [r1], responseDueAt: after, ignoredNudges: 2 }),
    ).toEqual({ type: "GHOST" });
  });
});
