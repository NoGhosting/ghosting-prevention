import { Module } from "@nestjs/common";
import { WebhooksController } from "./webhooks.controller";
import { IngestionModule } from "../ingestion/ingestion.module";

@Module({
  imports: [IngestionModule],
  controllers: [WebhooksController],
})
export class WebhooksModule {}
