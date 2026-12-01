import { Logger, ValidationPipe } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import {
  FastifyAdapter,
  NestFastifyApplication,
} from "@nestjs/platform-fastify";
import { AppModule } from "./app.module";

async function bootstrap() {
  const app = await NestFactory.create<NestFastifyApplication>(
    AppModule,
    new FastifyAdapter(),
  );
  // Raw text bodies for CSV imports (POST /api/import/csv), up to 10 MB.
  app
    .getHttpAdapter()
    .getInstance()
    .addContentTypeParser(
      ["text/csv", "text/plain"],
      { parseAs: "string", bodyLimit: 10 * 1024 * 1024 },
      (_req, body, done) => done(null, body),
    );
  app.setGlobalPrefix("api");
  app.enableCors();
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );
  const port = Number(process.env.PORT) || 3001;
  await app.listen(port, "0.0.0.0");
  new Logger("Bootstrap").log(`API running on http://localhost:${port}`);
}

bootstrap();
