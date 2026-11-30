import { UnauthorizedException } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { TenantGuard } from "./tenant.guard";
import { IS_PUBLIC_KEY } from "./public.decorator";
import { REQUIRE_API_KEY } from "./require-api-key.decorator";

function setup(opts: {
  headers: Record<string, string>;
  meta?: Record<string, boolean>;
  resolved?: string | null;
}) {
  const reflector = {
    getAllAndOverride: jest.fn((key: string) => opts.meta?.[key] ?? false),
  } as unknown as Reflector;
  const apiKeys = { resolve: jest.fn().mockResolvedValue(opts.resolved ?? null) };
  const req: Record<string, unknown> = { headers: opts.headers };
  const ctx = {
    getHandler: () => null,
    getClass: () => null,
    switchToHttp: () => ({ getRequest: () => req }),
  };
  const guard = new TenantGuard(reflector, apiKeys as never);
  return { run: () => guard.canActivate(ctx as never), req, apiKeys };
}

describe("TenantGuard", () => {
  it("lets public routes through", async () => {
    const { run } = setup({ headers: {}, meta: { [IS_PUBLIC_KEY]: true } });
    await expect(run()).resolves.toBe(true);
  });

  it("resolves the tenant from a valid API key", async () => {
    const { run, req, apiKeys } = setup({
      headers: { authorization: "Bearer ng_abc", "x-tenant-id": "spoofed" },
      resolved: "tenant-a",
    });
    await expect(run()).resolves.toBe(true);
    expect(apiKeys.resolve).toHaveBeenCalledWith("ng_abc");
    expect(req.tenantId).toBe("tenant-a");
  });

  it("rejects an invalid or revoked API key, even with x-tenant-id", async () => {
    const { run } = setup({
      headers: { authorization: "Bearer ng_nope", "x-tenant-id": "tenant-a" },
      resolved: null,
    });
    await expect(run()).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it("refuses x-tenant-id on routes that require an API key", async () => {
    const { run } = setup({
      headers: { "x-tenant-id": "tenant-a" },
      meta: { [REQUIRE_API_KEY]: true },
    });
    await expect(run()).rejects.toThrow(/requires an API key/);
  });

  it("falls back to x-tenant-id for dashboard routes", async () => {
    const { run, req } = setup({ headers: { "x-tenant-id": "tenant-a" } });
    await expect(run()).resolves.toBe(true);
    expect(req.tenantId).toBe("tenant-a");
  });

  it("rejects requests without credentials", async () => {
    const { run } = setup({ headers: {} });
    await expect(run()).rejects.toThrow(/Missing x-tenant-id/);
  });
});
