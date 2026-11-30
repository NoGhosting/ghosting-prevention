import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { IS_PUBLIC_KEY } from "./public.decorator";
import { REQUIRE_API_KEY } from "./require-api-key.decorator";
import { ApiKeysService } from "../api-keys/api-keys.service";

/**
 * Resolves the tenant for every request:
 * 1. `Authorization: Bearer ng_…`: per-tenant API key (external systems).
 * 2. `x-tenant-id` header: dashboard placeholder. Must be replaced with real
 *    auth (JWT / session) before SaaS launch. Rejected on @RequireApiKey routes.
 */
@Injectable()
export class TenantGuard implements CanActivate {
  constructor(
    private reflector: Reflector,
    private apiKeys: ApiKeysService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const targets = [context.getHandler(), context.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, targets)) {
      return true;
    }

    const req = context.switchToHttp().getRequest();
    const auth = req.headers["authorization"];
    if (typeof auth === "string" && /^Bearer\s+/i.test(auth)) {
      const tenantId = await this.apiKeys.resolve(auth.replace(/^Bearer\s+/i, "").trim());
      if (!tenantId) throw new UnauthorizedException("Invalid or revoked API key");
      req.tenantId = tenantId;
      return true;
    }

    if (this.reflector.getAllAndOverride<boolean>(REQUIRE_API_KEY, targets)) {
      throw new UnauthorizedException(
        "This endpoint requires an API key: Authorization: Bearer ng_…",
      );
    }

    const tenantId = req.headers["x-tenant-id"];
    if (!tenantId || typeof tenantId !== "string") {
      throw new UnauthorizedException("Missing x-tenant-id header");
    }
    req.tenantId = tenantId;
    return true;
  }
}
