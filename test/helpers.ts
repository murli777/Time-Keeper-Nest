import { INestApplication } from "@nestjs/common";
import { getConnectionToken } from "@nestjs/mongoose";
import { Test } from "@nestjs/testing";
import { Connection } from "mongoose";
import request from "supertest";
import { AppModule } from "../src/app.module.js";
import { configureApp } from "../src/app.setup.js";

export const PASSWORD = "a long test password";

export async function startApp() {
  const moduleRef = await Test.createTestingModule({
    imports: [AppModule],
  }).compile();
  const app = moduleRef.createNestApplication();
  configureApp(app);
  await app.init();

  const db = app.get<Connection>(getConnectionToken());
  // Safety check: never wipe a database that is not the test one.
  if (db.name !== "time_keeper_test") throw new Error(`Wrong DB: ${db.name}`);
  await db.collection("users").deleteMany({});
  await db.collection("tasks").deleteMany({});
  return { app, db };
}

// Returns the "refreshToken=..." part of a response's cookie.
export function getRefreshCookie(res: request.Response): string {
  return res.headers["set-cookie"][0].split(";")[0];
}

export async function signupAndLogin(app: INestApplication, name: string) {
  const email = `${name}@example.com`;
  const server = app.getHttpServer();

  await request(server)
    .post("/api/v1/auth/signup")
    .send({ name, email, password: PASSWORD })
    .expect(201);

  const res = await request(server)
    .post("/api/v1/auth/login")
    .send({ email, password: PASSWORD })
    .expect(201);

  return {
    id: res.body.userId as string,
    email,
    token: res.body.accessToken as string,
    cookie: getRefreshCookie(res),
  };
}
