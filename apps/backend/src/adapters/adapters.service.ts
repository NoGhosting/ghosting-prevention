import { BadRequestException, Injectable, Logger, NotFoundException } from "@nestjs/common";
import {
  listAdapters,
  getAdapter,
  registerAdapter,
  demoAdapter,
} from "@no-ghosting/adapters";
import { IngestionService } from "../ingestion/ingestion.service";

@Injectable()
export class AdaptersService {
  private readonly logger = new Logger(AdaptersService.name);

  constructor(private ingestion: IngestionService) {
    if (!getAdapter(demoAdapter.id)) registerAdapter(demoAdapter);
  }

  listAvailable() {
    return listAdapters().map((a) => ({
      id: a.id,
      name: a.name,
      capabilities: a.capabilities,
    }));
  }

  get(adapterId: string) {
    const adapter = getAdapter(adapterId);
    if (!adapter) throw new NotFoundException(`Adapter "${adapterId}" not found`);
    return adapter;
  }

  async testConnection(adapterId: string, config: Record<string, unknown>) {
    return this.get(adapterId).testConnection(config);
  }

  /** Pull a snapshot from the ATS and hand it to the shared ingestion path. */
  async sync(
    adapterId: string,
    tenantId: string,
    config: Record<string, unknown>,
    dryRun = false,
  ) {
    const adapter = this.get(adapterId);
    if (!adapter.capabilities.sync || !adapter.sync) {
      throw new BadRequestException(`Adapter "${adapterId}" does not support sync`);
    }

    const result = await adapter.sync(config);
    this.logger.log(
      `Pulled ${result.pipelines.length} pipelines, ${result.recruiters.length} recruiters, ${result.candidates.length} candidates from ${adapter.name}`,
    );

    return this.ingestion.applySnapshot(tenantId, result, {
      source: "SYNC",
      origin: adapter.id,
      dryRun,
    });
  }
}
