import { computeDeadline, DEFAULT_SLA_DAYS, resolveSlaDays } from "./deadline.utils";

describe("resolveSlaDays", () => {
  it("prefers the stage's explicit slaDays", () => {
    expect(resolveSlaDays({ slaDays: 7 }, [{ delayDays: 2 }])).toBe(7);
  });

  it("allows an explicit SLA of 0 days", () => {
    expect(resolveSlaDays({ slaDays: 0 }, [{ delayDays: 2 }])).toBe(0);
  });

  it("falls back to the shortest active rule delay", () => {
    expect(
      resolveSlaDays({ slaDays: null }, [
        { delayDays: 5 },
        { delayDays: 1, active: false },
        { delayDays: 2 },
      ]),
    ).toBe(2);
  });

  it("falls back to the default when there is nothing configured", () => {
    expect(resolveSlaDays({}, [])).toBe(DEFAULT_SLA_DAYS);
  });
});

describe("computeDeadline", () => {
  const from = new Date("2026-11-27T12:00:00Z");

  it("puts the cursor remindBeforeHours before the deadline", () => {
    expect(computeDeadline({ from, slaDays: 3, remindBeforeHours: 24 })).toEqual({
      responseDueAt: new Date("2026-11-30T12:00:00Z"),
      nextFollowUpAt: new Date("2026-11-29T12:00:00Z"),
    });
  });

  it("never schedules the cursor before `from`", () => {
    expect(
      computeDeadline({ from, slaDays: 1, remindBeforeHours: 48 }).nextFollowUpAt,
    ).toEqual(from);
  });

  it("puts the cursor on the deadline when there is no reminder window", () => {
    const r = computeDeadline({ from, slaDays: 2, remindBeforeHours: 0 });
    expect(r.nextFollowUpAt).toEqual(r.responseDueAt);
  });
});
