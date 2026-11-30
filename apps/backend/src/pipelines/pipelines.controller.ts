import { Body, Controller, Get, Param, Patch } from "@nestjs/common";
import { IsInt, IsOptional, Max, Min, ValidateIf } from "class-validator";
import { PipelinesService } from "./pipelines.service";
import { TenantId } from "../auth/tenant.decorator";

class UpdateStageSlaDto {
  /** Response deadline in days; null = fall back to the shortest rule delay. */
  @IsOptional()
  @ValidateIf((_o, v) => v !== null)
  @IsInt()
  @Min(0)
  @Max(365)
  slaDays?: number | null;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(24 * 30)
  remindBeforeHours?: number;
}

@Controller("pipelines")
export class PipelinesController {
  constructor(private pipelinesService: PipelinesService) {}

  @Get()
  findAll(@TenantId() tenantId: string) {
    return this.pipelinesService.findAll(tenantId);
  }

  @Get("stats")
  getStats(@TenantId() tenantId: string) {
    return this.pipelinesService.getStats(tenantId);
  }

  @Get(":id")
  findOne(@TenantId() tenantId: string, @Param("id") id: string) {
    return this.pipelinesService.findOne(tenantId, id);
  }

  @Patch("stages/:stageId")
  updateStage(
    @TenantId() tenantId: string,
    @Param("stageId") stageId: string,
    @Body() body: UpdateStageSlaDto,
  ) {
    return this.pipelinesService.updateStageSla(tenantId, stageId, body);
  }
}
