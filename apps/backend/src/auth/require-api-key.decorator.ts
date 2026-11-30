import { SetMetadata } from "@nestjs/common";

export const REQUIRE_API_KEY = "requireApiKey";

/**
 * Endpoint called by external systems: only `Authorization: Bearer ng_…`
 * is accepted, never the dashboard's `x-tenant-id` header.
 */
export const RequireApiKey = () => SetMetadata(REQUIRE_API_KEY, true);
