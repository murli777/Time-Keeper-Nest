import { NestFactory } from "@nestjs/core";
import { AppModule } from "./app.module.js";
import { MongooseExceptionFilter } from "./common/mongoose-validation.filter.js";
import { ValidationPipe } from "@nestjs/common";
import cookieParser from "cookie-parser";

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  app.setGlobalPrefix("api/v1");
  app.use(cookieParser());
  app.useGlobalFilters(new MongooseExceptionFilter());
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
  // app.enableCors({ origin: "http://127.0.0.1:5500", credentials: true });
  await app.listen(process.env.PORT ?? 3000);
}
await bootstrap();
