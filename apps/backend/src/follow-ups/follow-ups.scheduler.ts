import { Injectable, Logger } from "@nestjs/common";
import { Cron } from "@nestjs/schedule";
import { FollowUpsService } from "./follow-ups.service";

@Injectable()
export class FollowUpsScheduler {
  private readonly logger = new Logger(FollowUpsScheduler.name);

  constructor(private followUpsService: FollowUpsService) {}

  /**
   * Run every 15 minutes: check for overdue follow-ups and enqueue them.
   * FOLLOW_UP_CRON_ENABLED=false leaves only the manual trigger (demo mode).
   */
  @Cron("*/15 * * * *")
  async handleCron() {
    if (process.env.FOLLOW_UP_CRON_ENABLED === "false") return;
    this.logger.log("Scanning for overdue follow-ups...");
    const result = await this.followUpsService.scheduleOverdueFollowUps();
    this.logger.log(`Scheduled ${result.scheduled} follow-ups`);
  }
}
