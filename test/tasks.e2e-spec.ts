import { INestApplication } from "@nestjs/common";
import request from "supertest";
import { signupAndLogin, startApp } from "./helpers.js";

type Person = { id: string; token: string };
type Method = "get" | "post" | "patch" | "delete";

const newTask = {
  title: "Private task",
  description: "some details",
  client: "ACME",
  category: "Other",
  startTime: "2026-01-01T10:00:00Z",
  endTime: "2026-01-01T11:00:00Z",
};

let app: INestApplication;
let userA: Person, userB: Person;
let taskId: string;

// Sends a request as the given person.
function call(method: Method, path: string, who: Person) {
  return request(app.getHttpServer())
    [method](`/api/v1${path}`)
    .set("Authorization", `Bearer ${who.token}`);
}

beforeAll(async () => {
  ({ app } = await startApp());
  userA = await signupAndLogin(app, "userA");
  userB = await signupAndLogin(app, "userB");
  const res = await call("post", "/tasks", userA).send(newTask).expect(201);
  taskId = res.body.id;
});

afterAll(() => app.close());

it("tasks need a login", async () => {
  await request(app.getHttpServer()).get("/api/v1/tasks").expect(401);
});

it("GET /tasks returns only your own tasks", async () => {
  const mine = await call("get", "/tasks", userA).expect(200);
  expect(mine.body).toHaveLength(1);

  await call("get", "/tasks", userB).expect(404); // B has no tasks yet

  await call("post", "/tasks", userB)
    .send({ ...newTask, title: "B's task" })
    .expect(201);
  const theirs = await call("get", "/tasks", userB).expect(200);
  expect(theirs.body.map((task: any) => task.title)).toEqual(["B's task"]);
});

it("another user's task cannot be read, edited or deleted", async () => {
  const path = `/tasks/${taskId}`;
  await call("get", path, userB).expect(404);
  await call("patch", path, userB).send({ title: "hacked" }).expect(404);
  await call("delete", path, userB).expect(404);
});

it("updates are checked like new tasks", async () => {
  const patch = (body: object) =>
    call("patch", `/tasks/${taskId}`, userA).send(body);

  await patch({ endTime: "2020-01-01T00:00:00Z" }).expect(400);
  await patch({ startTime: "2030-01-01T00:00:00Z" }).expect(400);
  await patch({ status: null }).expect(400);

  const res = await patch({ title: "Renamed" }).expect(200);
  expect(res.body.title).toBe("Renamed");
  expect(res.body.description).toBe(newTask.description); // unchanged
  await patch({ status: "completed" }).expect(200);
});

it("status can be left out, but not null, when creating", async () => {
  const res = await call("post", "/tasks", userA).send(newTask).expect(201);
  expect(res.body.status).toBe("pending");

  await call("post", "/tasks", userA)
    .send({ ...newTask, status: null })
    .expect(400);
});

it("a bad ID gives a simple message", async () => {
  const res = await call("get", "/tasks/abc", userA).expect(400);
  expect(res.body.message).toEqual(["Invalid value for id"]);
});
