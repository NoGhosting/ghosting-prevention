import { Module } from "@nestjs/common";
import { WebhooksController } from "./webhooks.controller";
import { IngestionModule } from "../ingestion/ingestion.module";
import { AdaptersModule } from "../adapters/adapters.module";

@Module({
  imports: [IngestionModule, AdaptersModule],
  controllers: [WebhooksController],
})
export class WebhooksModule {}
