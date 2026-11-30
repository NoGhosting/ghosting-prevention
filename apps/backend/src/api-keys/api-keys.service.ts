import { Injectable, NotFoundException } from "@nestjs/common";
import { createHash, randomBytes } from "node:crypto";
import { PrismaService } from "../prisma/prisma.service";

export const API_KEY_PREFIX = "ng_";

export function hashApiKey(key: string): string {
  return createHash("sha256").update(key).digest("hex");
}

/**
 * Per-tenant API keys for external systems (webhooks, scripted CSV imports).
 * Only a sha256 hash is stored. The plaintext key is returned once on creation.
 */
@Injectable()
export class ApiKeysService {
  constructor(private prisma: PrismaService) {}

  async create(tenantId: string, name: string) {
    const key = `${API_KEY_PREFIX}${randomBytes(24).toString("base64url")}`;
    const created = await this.prisma.apiKey.create({
      data: {
        tenantId,
        name,
        prefix: key.slice(0, 8),
        hashedKey: hashApiKey(key),
      },
    });
    return { id: created.id, name, prefix: created.prefix, key };
  }

  list(tenantId: string) {
    return this.prisma.apiKey.findMany({
      where: { tenantId },
      select: {
        id: true,
        name: true,
        prefix: true,
        createdAt: true,
        lastUsedAt: true,
        revokedAt: true,
      },
      orderBy: { createdAt: "desc" },
    });
  }

  async revoke(tenantId: string, id: string) {
    const { count } = await this.prisma.apiKey.updateMany({
      where: { id, tenantId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    if (count === 0) throw new NotFoundException("API key not found");
    return { revoked: true };
  }

  /** Tenant id for a valid, non-revoked key, else null. */
  async resolve(key: string): Promise<string | null> {
    if (!key.startsWith(API_KEY_PREFIX)) return null;
    const found = await this.prisma.apiKey.findUnique({
      where: { hashedKey: hashApiKey(key) },
      select: { id: true, tenantId: true, revokedAt: true },
    });
    if (!found || found.revokedAt) return null;
    // Best effort; never block the request on this write.
    this.prisma.apiKey
      .update({ where: { id: found.id }, data: { lastUsedAt: new Date() } })
      .catch(() => undefined);
    return found.tenantId;
  }
}
