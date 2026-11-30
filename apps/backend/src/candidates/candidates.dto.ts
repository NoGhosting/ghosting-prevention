import { IsInt, IsOptional, Max, Min } from "class-validator";

export class MarkContactedDto {
  /** Overrides the stage SLA for this deadline. Omit to use the stage's SLA. */
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(365)
  delayDays?: number;
}
