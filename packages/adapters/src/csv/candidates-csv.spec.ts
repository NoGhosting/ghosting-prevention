import { csvTemplate, parseCandidatesCsv, slugify } from "./candidates-csv";
import { parseCsv } from "./parse-csv";

const HEADER =
  "candidate_email,candidate_name,pipeline,stage,stage_order,recruiter_email,recruiter_name,manager_email,last_contact_at,status";

describe("parseCsv", () => {
  it("handles quotes, escaped quotes, embedded newlines, CRLF and BOM", () => {
    const text = '﻿a,b\r\n"x, y","say ""hi""\nthere"\r\n';
    expect(parseCsv(text)).toEqual([
      ["a", "b"],
      ["x, y", 'say "hi"\nthere'],
    ]);
  });

  it("auto-detects semicolon-delimited Excel exports", () => {
    expect(parseCsv("a;b\n1;2,5\n")).toEqual([
      ["a", "b"],
      ["1", "2,5"],
    ]);
  });

  it("drops blank lines, including Excel's delimiter-only rows", () => {
    expect(parseCsv("a,b\n\n1,2\n,\n")).toEqual([
      ["a", "b"],
      ["1", "2"],
    ]);
  });
});

describe("parseCandidatesCsv", () => {
  it("builds pipelines, stages, recruiters with managers, and candidates", () => {
    const r = parseCandidatesCsv(
      [
        HEADER,
        "Jan@Example.com,Jan Kowalski,Backend Engineer,Phone Screen,1,maria@x.com,Maria,boss@x.com,2026-11-20,",
        "anna@example.com,Anna Nowak,Backend Engineer,Applied,0,maria@x.com,,,20.11.2026,active",
        "ola@example.com,Ola,Backend Engineer,Phone Screen,,john@x.com,John,,,hired",
      ].join("\n"),
    );

    expect(r.errors).toEqual([]);
    expect(r.rowCount).toBe(3);
    expect(r.pipelines).toEqual([
      {
        atsId: "csv:backend-engineer",
        name: "Backend Engineer",
        stages: [
          { atsId: "phone-screen", name: "Phone Screen", order: 1 },
          { atsId: "applied", name: "Applied", order: 0 },
        ],
      },
    ]);
    expect(r.recruiters).toEqual([
      { email: "maria@x.com", name: "Maria", managerEmail: "boss@x.com" },
      { email: "john@x.com", name: "John" },
    ]);
    expect(r.candidates[0]).toMatchObject({
      email: "jan@example.com",
      currentStage: "phone-screen",
      assignedRecruiterEmail: "maria@x.com",
      lastContactAt: new Date("2026-11-20T00:00:00Z"),
      status: undefined,
    });
    expect(r.candidates[1].lastContactAt).toEqual(new Date("2026-11-20T00:00:00Z"));
    expect(r.candidates[2].status).toBe("HIRED");
  });

  it("accepts header variants (case, spaces, dashes)", () => {
    const r = parseCandidatesCsv(
      "Candidate Email;Candidate-Name;Pipeline;Stage;Recruiter Email\na@x.com;A;P;S;r@x.com\n",
    );
    expect(r.errors).toEqual([]);
    expect(r.candidates).toHaveLength(1);
  });

  it("reports missing required columns and imports nothing", () => {
    const r = parseCandidatesCsv("candidate_email,candidate_name\na@x.com,A\n");
    expect(r.candidates).toEqual([]);
    expect(r.errors).toEqual([
      {
        entity: "csv",
        message: "Missing required column(s): pipeline, stage, recruiter_email",
      },
    ]);
  });

  it("skips invalid rows with their line number and keeps the rest", () => {
    const r = parseCandidatesCsv(
      [
        HEADER,
        "not-an-email,,P,S,,r@x.com,,,yesterday,maybe",
        "ok@x.com,Ok,P,S,,r@x.com,,,,",
        "ok@x.com,Ok again,P,T,,r@x.com,,,,",
      ].join("\n"),
    );

    expect(r.candidates.map((c) => c.email)).toEqual(["ok@x.com"]);
    expect(r.errors).toHaveLength(2);
    expect(r.errors[0]).toMatchObject({ atsId: "line 2" });
    expect(r.errors[0].message).toContain('invalid candidate_email "not-an-email"');
    expect(r.errors[0].message).toContain("candidate_name is empty");
    expect(r.errors[0].message).toContain('unreadable last_contact_at "yesterday"');
    expect(r.errors[0].message).toContain('unknown status "maybe"');
    expect(r.errors[1]).toEqual({
      entity: "row",
      atsId: "line 4",
      message: "duplicate of line 3 (same candidate and pipeline)",
    });
  });

  it("reports an empty file", () => {
    expect(parseCandidatesCsv("").errors).toEqual([
      { entity: "csv", message: "File is empty" },
    ]);
  });

  it("parses its own template without errors", () => {
    const r = parseCandidatesCsv(csvTemplate());
    expect(r.errors).toEqual([]);
    expect(r.candidates).toHaveLength(1);
  });
});

describe("slugify", () => {
  it("folds Polish characters", () => {
    expect(slugify("Rozmowa z Łukaszem – etap 2")).toBe("rozmowa-z-lukaszem-etap-2");
  });
});
