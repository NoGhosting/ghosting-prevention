import { BadRequestException } from "@nestjs/common";
import { ImportController } from "./import.controller";

function setup() {
  const ingestion = {
    applySnapshot: jest.fn().mockImplementation((_t, _d, opts) =>
      Promise.resolve({ dryRun: !!opts.dryRun, errors: [] }),
    ),
  };
  return { controller: new ImportController(ingestion as never), ingestion };
}

const CSV =
  "candidate_email,candidate_name,pipeline,stage,recruiter_email\na@x.com,A,Dev,Applied,r@x.com\n";

describe("ImportController.importCsv", () => {
  it("parses the CSV and ingests it as a CSV snapshot", async () => {
    const { controller, ingestion } = setup();

    const r = await controller.importCsv("t1", CSV, "true");

    expect(ingestion.applySnapshot).toHaveBeenCalledWith(
      "t1",
      expect.objectContaining({ candidates: [expect.objectContaining({ email: "a@x.com" })] }),
      { source: "CSV", origin: "csv", dryRun: true },
    );
    expect(r).toMatchObject({ dryRun: true, rowCount: 1 });
  });

  it("saves by default", async () => {
    const { controller, ingestion } = setup();
    await controller.importCsv("t1", CSV);
    expect(ingestion.applySnapshot.mock.calls[0][2].dryRun).toBe(false);
  });

  it("does not touch the database when required columns are missing", async () => {
    const { controller, ingestion } = setup();

    const r = await controller.importCsv("t1", "email,name\na@x.com,A\n");

    expect(ingestion.applySnapshot).not.toHaveBeenCalled();
    expect(r.errors[0].message).toMatch(/Missing required column/);
  });

  it("rejects non-text bodies", async () => {
    const { controller } = setup();
    await expect(controller.importCsv("t1", { a: 1 })).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });
});
