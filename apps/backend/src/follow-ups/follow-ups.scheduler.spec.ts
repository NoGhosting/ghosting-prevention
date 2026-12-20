import { FollowUpsScheduler } from "./follow-ups.scheduler";
import type { FollowUpsService } from "./follow-ups.service";

describe("FollowUpsScheduler", () => {
  const original = process.env.FOLLOW_UP_CRON_ENABLED;
  const scan = jest.fn().mockResolvedValue({ scheduled: 0 });
  const scheduler = new FollowUpsScheduler({
    scheduleOverdueFollowUps: scan,
  } as unknown as FollowUpsService);

  beforeEach(() => scan.mockClear());
  afterEach(() => {
    if (original === undefined) delete process.env.FOLLOW_UP_CRON_ENABLED;
    else process.env.FOLLOW_UP_CRON_ENABLED = original;
  });

  it("scans by default", async () => {
    delete process.env.FOLLOW_UP_CRON_ENABLED;
    await scheduler.handleCron();
    expect(scan).toHaveBeenCalledTimes(1);
  });

  it("skips the scan when FOLLOW_UP_CRON_ENABLED=false", async () => {
    process.env.FOLLOW_UP_CRON_ENABLED = "false";
    await scheduler.handleCron();
    expect(scan).not.toHaveBeenCalled();
  });
});
