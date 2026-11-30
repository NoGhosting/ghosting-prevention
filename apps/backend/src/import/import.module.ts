import { Module } from "@nestjs/common";
import { ImportController } from "./import.controller";
import { IngestionModule } from "../ingestion/ingestion.module";

@Module({
  imports: [IngestionModule],
  controllers: [ImportController],
})
export class ImportModule {}
