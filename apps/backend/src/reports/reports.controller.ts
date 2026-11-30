import { Controller, Get, Header, Query } from "@nestjs/common";
import { TenantId } from "../auth/tenant.decorator";
import { ReportsService } from "./reports.service";
import { reportToCsv } from "./report.compute";

@Controller("reports")
export class ReportsController {
  constructor(private reports: ReportsService) {}

  /** ?pipelineId=…&from=ISO&to=ISO (default: last 30 days, all pipelines) */
  @Get("process")
  process(
    @TenantId() tenantId: string,
    @Query("pipelineId") pipelineId?: string,
    @Query("from") from?: string,
    @Query("to") to?: string,
  ) {
    return this.reports.processReport(tenantId, { pipelineId, from, to });
  }

  @Get("process.csv")
  @Header("Content-Type", "text/csv; charset=utf-8")
  @Header("Content-Disposition", 'attachment; filename="process-report.csv"')
  async processCsv(
    @TenantId() tenantId: string,
    @Query("pipelineId") pipelineId?: string,
    @Query("from") from?: string,
    @Query("to") to?: string,
  ) {
    return reportToCsv(
      await this.reports.processReport(tenantId, { pipelineId, from, to }),
    );
  }

  @Get("overdue")
  overdue(@TenantId() tenantId: string) {
    return this.reports.overdue(tenantId);
  }
}
