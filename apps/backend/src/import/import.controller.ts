import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  Post,
  Query,
} from "@nestjs/common";
import { csvTemplate, parseCandidatesCsv } from "@no-ghosting/adapters";
import { Public } from "../auth/public.decorator";
import { TenantId } from "../auth/tenant.decorator";
import { IngestionService } from "../ingestion/ingestion.service";
import { emptySummary } from "../ingestion/ingestion.types";

@Controller("import")
export class ImportController {
  constructor(private ingestion: IngestionService) {}

  /**
   * Import candidates from a CSV export (body = raw CSV, Content-Type: text/csv).
   * `?dryRun=true` validates and previews the changes without saving.
   */
  @Post("csv")
  @HttpCode(200)
  async importCsv(
    @TenantId() tenantId: string,
    @Body() body: unknown,
    @Query("dryRun") dryRunParam?: string,
  ) {
    if (typeof body !== "string" || body.trim() === "") {
      throw new BadRequestException(
        "Send the CSV file as the request body with Content-Type: text/csv",
      );
    }
    const dryRun = dryRunParam === "true" || dryRunParam === "1";
    const parsed = parseCandidatesCsv(body);

    // File-level problems (missing columns, empty file): nothing to import.
    if (parsed.errors.some((e) => e.entity === "csv")) {
      return {
        ...emptySummary(dryRun),
        rowCount: parsed.rowCount,
        errors: parsed.errors,
      };
    }

    const summary = await this.ingestion.applySnapshot(tenantId, parsed, {
      source: "CSV",
      origin: "csv",
      dryRun,
    });
    return { ...summary, rowCount: parsed.rowCount };
  }

  /** Header row plus one example row. No tenant data, so it's public. */
  @Public()
  @Get("csv/template")
  @Header("Content-Type", "text/csv; charset=utf-8")
  @Header("Content-Disposition", 'attachment; filename="no-ghosting-candidates.csv"')
  template() {
    return csvTemplate();
  }
}
