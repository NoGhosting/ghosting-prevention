import { Body, Controller, Delete, Get, Param, Post } from "@nestjs/common";
import { IsString, Length } from "class-validator";
import { TenantId } from "../auth/tenant.decorator";
import { ApiKeysService } from "./api-keys.service";

class CreateApiKeyDto {
  @IsString()
  @Length(1, 100)
  name!: string;
}

@Controller("api-keys")
export class ApiKeysController {
  constructor(private apiKeys: ApiKeysService) {}

  @Get()
  list(@TenantId() tenantId: string) {
    return this.apiKeys.list(tenantId);
  }

  /** The response contains the plaintext key; it is never shown again. */
  @Post()
  create(@TenantId() tenantId: string, @Body() body: CreateApiKeyDto) {
    return this.apiKeys.create(tenantId, body.name);
  }

  @Delete(":id")
  revoke(@TenantId() tenantId: string, @Param("id") id: string) {
    return this.apiKeys.revoke(tenantId, id);
  }
}
