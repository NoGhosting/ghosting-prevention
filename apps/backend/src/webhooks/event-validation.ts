import { ATS_EVENT_TYPES, type AtsEvent } from "@no-ghosting/shared";

const CLOSED = ["HIRED", "REJECTED", "WITHDRAWN"];

const isObj = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);
const isStr = (v: unknown): v is string => typeof v === "string" && v.trim() !== "";

function refProblem(v: unknown, field: string, keys: [string, string]): string | null {
  if (!isObj(v) || !(isStr(v[keys[0]]) || isStr(v[keys[1]]))) {
    return `${field} must be { "${keys[0]}": "…" } or { "${keys[1]}": "…" }`;
  }
  return null;
}

/**
 * Shape check for one inbound event. Returns a human-readable problem or null.
 * Kept hand-written (not class-validator) because events are a tagged union.
 */
export function validateEvent(e: unknown): string | null {
  if (!isObj(e)) return "event must be an object";
  if (!ATS_EVENT_TYPES.includes(e.type as AtsEvent["type"])) {
    return `type must be one of: ${ATS_EVENT_TYPES.join(", ")}`;
  }
  if (e.eventId !== undefined && typeof e.eventId !== "string") {
    return "eventId must be a string";
  }
  if (
    e.occurredAt !== undefined &&
    (typeof e.occurredAt !== "string" || Number.isNaN(Date.parse(e.occurredAt)))
  ) {
    return "occurredAt must be an ISO 8601 date string";
  }
  const pipelineProblem =
    e.pipeline === undefined ? null : refProblem(e.pipeline, "pipeline", ["atsId", "name"]);

  switch (e.type) {
    case "candidate.upserted": {
      const c = e.candidate;
      if (!isObj(c) || !isStr(c.email) || !isStr(c.name)) {
        return 'candidate must include "email" and "name"';
      }
      if (e.pipeline === undefined) return "pipeline is required";
      if (pipelineProblem) return pipelineProblem;
      if (!isStr(e.stage)) return "stage is required";
      if (e.recruiter !== undefined && (!isObj(e.recruiter) || !isStr(e.recruiter.email))) {
        return 'recruiter must include "email"';
      }
      return null;
    }
    case "stage.changed":
      return (
        refProblem(e.candidate, "candidate", ["atsId", "email"]) ??
        pipelineProblem ??
        (isStr(e.stage) ? null : "stage is required")
      );
    case "status.changed":
      return (
        refProblem(e.candidate, "candidate", ["atsId", "email"]) ??
        pipelineProblem ??
        (CLOSED.includes(e.status as string)
          ? null
          : `status must be one of: ${CLOSED.join(", ")}`)
      );
    default: // recruiter.replied
      return refProblem(e.candidate, "candidate", ["atsId", "email"]) ?? pipelineProblem;
  }
}
