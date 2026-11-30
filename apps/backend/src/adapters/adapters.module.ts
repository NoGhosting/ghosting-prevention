import { Module } from "@nestjs/common";
import { AdaptersController } from "./adapters.controller";
import { AdaptersService } from "./adapters.service";
import { IngestionModule } from "../ingestion/ingestion.module";

@Module({
  imports: [IngestionModule],
  controllers: [AdaptersController],
  providers: [AdaptersService],
  exports: [AdaptersService],
})
export class AdaptersModule {}
