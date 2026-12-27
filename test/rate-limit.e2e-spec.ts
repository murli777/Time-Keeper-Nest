import request from "supertest";
import { startApp } from "./helpers.js";

it("blocks the 11th login and signup within a minute", async () => {
  const { app } = await startApp();
  const send = (path: string) =>
    request(app.getHttpServer())
      .post(`/api/v1/auth/${path}`)
      .send({ email: "nobody@example.com", password: "wrong" });

  for (let i = 0; i < 10; i++) {
    await send("login").expect(401);
    await send("signup").expect(400);
  }
  await send("login").expect(429);
  await send("signup").expect(429);

  await app.close();
});
