import { validateEvent } from "./event-validation";

describe("validateEvent", () => {
  it.each([
    [{ type: "recruiter.replied", candidate: { atsId: "c1" } }],
    [{ type: "stage.changed", candidate: { email: "a@x.com" }, stage: "Offer", pipeline: { name: "Dev" } }],
    [{ type: "status.changed", candidate: { atsId: "c1" }, status: "HIRED", occurredAt: "2026-11-27T10:00:00Z" }],
    [
      {
        type: "candidate.upserted",
        candidate: { email: "a@x.com", name: "A" },
        pipeline: { name: "Dev" },
        stage: "Applied",
        recruiter: { email: "r@x.com" },
      },
    ],
  ])("accepts %j", (event) => {
    expect(validateEvent(event)).toBeNull();
  });

  it.each([
    ["not an object", "event must be an object"],
    [{ type: "candidate.deleted" }, "type must be one of"],
    [{ type: "recruiter.replied", candidate: {} }, 'candidate must be { "atsId"'],
    [{ type: "recruiter.replied", candidate: { atsId: "c" }, occurredAt: "soon" }, "occurredAt"],
    [{ type: "recruiter.replied", candidate: { atsId: "c" }, pipeline: "Dev" }, "pipeline must be"],
    [{ type: "status.changed", candidate: { atsId: "c" }, status: "GHOSTED" }, "status must be one of"],
    [{ type: "candidate.upserted", candidate: { email: "a@x.com" }, pipeline: { name: "D" }, stage: "S" }, "candidate must include"],
    [{ type: "candidate.upserted", candidate: { email: "a@x.com", name: "A" }, stage: "S" }, "pipeline is required"],
  ])("rejects %j", (event, message) => {
    expect(validateEvent(event)).toContain(message);
  });
});
