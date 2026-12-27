import { INestApplication } from "@nestjs/common";
import { Connection } from "mongoose";
import request from "supertest";
import {
  getRefreshCookie,
  PASSWORD,
  signupAndLogin,
  startApp,
} from "./helpers.js";

let app: INestApplication;
let db: Connection;

beforeAll(async () => {
  ({ app, db } = await startApp());
});

afterAll(() => app.close());

function post(path: string) {
  return request(app.getHttpServer()).post(`/api/v1${path}`);
}

it("a deleted user's access token stops working", async () => {
  const user = await signupAndLogin(app, "deleted");
  await db.collection("users").deleteOne({ email: user.email });

  await request(app.getHttpServer())
    .get("/api/v1/tasks")
    .set("Authorization", `Bearer ${user.token}`)
    .expect(401);
});

it("each refresh token works only once", async () => {
  const user = await signupAndLogin(app, "refresher");

  const res = await post("/auth/refresh")
    .set("Cookie", user.cookie)
    .expect(201);
  expect(res.body.accessToken).toBeTypeOf("string");
  const newCookie = getRefreshCookie(res);
  expect(newCookie).not.toBe(user.cookie);

  await post("/auth/refresh").set("Cookie", user.cookie).expect(401);
  await post("/auth/refresh").set("Cookie", newCookie).expect(201);
});

it("the same refresh token sent twice at once works for one request", async () => {
  const user = await signupAndLogin(app, "parallel");
  const responses = await Promise.all([
    post("/auth/refresh").set("Cookie", user.cookie),
    post("/auth/refresh").set("Cookie", user.cookie),
  ]);
  const statuses = responses.map((res) => res.status).sort();
  expect(statuses).toEqual([201, 401]);
});

it("logout needs POST, and ends the session", async () => {
  const user = await signupAndLogin(app, "leaver");

  await request(app.getHttpServer())
    .get("/api/v1/auth/logout")
    .set("Cookie", user.cookie)
    .expect(404);

  await post("/auth/logout").set("Cookie", user.cookie).expect(201);
  await post("/auth/refresh").set("Cookie", user.cookie).expect(401);
});

it("a malformed cookie does not crash logout", async () => {
  const cookie = `refreshToken=${encodeURIComponent('j:{"a":1}')}`;
  await post("/auth/logout").set("Cookie", cookie).expect(201);
});

it("login ignores a password in the URL, and sets a safe cookie", async () => {
  const user = await signupAndLogin(app, "urluser");
  const credentials = { email: user.email, password: PASSWORD };

  await post("/auth/login").query(credentials).expect(401);

  const res = await post("/auth/login").send(credentials).expect(201);
  expect(res.headers["set-cookie"][0]).toContain("HttpOnly");
  expect(res.headers["set-cookie"][0]).toContain("SameSite=Lax");
});

it("passwords need 12 characters and at most 72 bytes", async () => {
  const signup = (password: string) =>
    post("/auth/signup").send({
      name: "someone",
      email: "someone@example.com",
      password,
    });

  await signup("Short@Pass1").expect(400); // 11 characters
  await signup("a".repeat(73)).expect(400);
  await signup("é".repeat(37)).expect(400); // 37 characters, but 74 bytes
  await signup("correct horse battery staple").expect(201);
});

it("helmet is on", async () => {
  const res = await post("/auth/logout");
  expect(res.headers["x-powered-by"]).toBeUndefined();
  expect(res.headers["x-content-type-options"]).toBe("nosniff");
});
