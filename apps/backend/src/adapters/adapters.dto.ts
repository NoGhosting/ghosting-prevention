import { IsBoolean, IsObject, IsOptional, IsString } from "class-validator";

export class TestConnectionDto {
  @IsString()
  adapterId!: string;

  @IsObject()
  config!: Record<string, unknown>;
}

export class SyncDto {
  @IsString()
  adapterId!: string;

  @IsObject()
  config!: Record<string, unknown>;

  /** Preview: run the import in a rolled-back transaction. */
  @IsOptional()
  @IsBoolean()
  dryRun?: boolean;
}
