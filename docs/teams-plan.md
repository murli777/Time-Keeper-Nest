# Plan: teams, rate limiting and other hardening

**Update:** the fixes from [security-report.md](security-report.md) are now in the code.
They cover steps 7 and 8, and the part of step 3 that loads the user on every request.
Those steps stay here as an explanation. Tests (step 1) are postponed, and step 2 is
skipped on purpose: `GET /tasks` returns everyone's tasks until step 5. Continue with the
rest of step 3.

The code below was tried in a throwaway copy of the project (commit `031984d`)
against a real MongoDB 8. It compiled, and the tests in step 6 passed. When the
team filters were removed on purpose, those tests failed, so they do detect leaks.

## 1. Decisions this plan is based on

| Topic | Decision |
|---|---|
| Hosting | Local only for now, one instance. No production host chosen. |
| Task ownership | Every task belongs to exactly one team, chosen when it is created. |
| Viewing | Members see all tasks in their teams. The admin sees all tasks. |
| Editing and deleting | Only the task's creator, and only while still in that team. |
| Existing data | None. The database gets purged during development. |
| Signup | Open. A new user sees no team data until the admin adds them to a team. |
| First admin | Made by hand in the database, never through signup. |
| Leaving a team | Access ends immediately. The tasks stay with the team. |
| Teammate details | Name and email only, never their other teams. |

**Example.** User 1 is in teams 2 and 3, and user 5 is only in team 3. User 1
creates 4 tasks in team 2 and 7 in team 3. User 5 sees exactly the 7 tasks from
team 3. Step 6 turns this example into a test.

## 2. How it will work

### The data

- `User` gets `role` (`"user"` or `"admin"`) and `teamIds` (a list of team IDs).
- `Team` is a new collection with a unique `name`.
- `Task` gets a required `teamId`.

**Why keep `teamIds` on the user, not in a separate membership collection?** Each
person will be in only a few teams. With the list on the user, one read tells us
everything we need to check access. A separate collection is useful when a
membership has its own data, such as "team lead" or "joined on". You can move to
that later if you need it.

### How isolation is enforced on every query

The rule: **the team filter is part of the database query itself.** We never load
a task first and check it afterwards, because that check is easy to forget.

1. **Fresh user on every request.** The access token proves *who* the user is. We
   then load their current `role` and `teamIds` from MongoDB. If we stored teams in
   the token, a removed member would keep access until the token expired.
2. **Two filters, in one place.** `TasksService` gets two small functions:
   - `readableBy(user)`: tasks this user may **see**
   - `editableBy(user)`: tasks this user may **change**

   Every find, update and delete uses one of them. Creating a task checks that the
   user belongs to the chosen team.
3. **The user is a required argument.** Every `TasksService` method takes `user`
   first, so TypeScript complains if you forget it.
4. **Only `TasksService` uses the task model.** If other code needs tasks, it calls
   the service. That leaves one file to check.
5. **Tests** prove that all of this works, and keep proving it as you change things.

MongoDB won't enforce this for you. A new query without a filter would leak data,
so when you add a query, ask: "which of the two filters does this use?"

| Request | Filter or check |
|---|---|
| `GET /tasks`, `GET /tasks?teamId=...` | `readableBy` |
| `GET /tasks/:id` | `readableBy` |
| `GET /tasks/me` | `editableBy` (your own tasks, in your current teams) |
| `PATCH /tasks/:id`, `DELETE /tasks/:id` | `editableBy` |
| `POST /tasks` | `teamId` must be in your `teamIds` |
| `GET /teams` | your teams (admin: all) |
| `GET /teams/:teamId/members` | your teams (admin: any) |
| `GET /users` and all team changes | admin only |

**Why 404 and not 403 for another team's task?** 403 means "this exists, but you
can't have it", which already reveals something. 404 reveals nothing.

### Migrating existing users and tasks

No migration is needed, because you're starting with an empty database:

1. Stop the app.
2. Drop the development database.
3. Start the app again.

**Restart the app after every purge.** Mongoose creates indexes when the app starts.
Dropping the database deletes them too, including the one that keeps emails unique.
I tested this: after a purge without a restart, the same email could sign up twice.

If you ever have real data when making a change like this, the safe order is:

1. Back up the database.
2. Add `teamId` as an **optional** field.
3. Create the teams and add the users to them.
4. Set `teamId` on each old task. Where the owner is in several teams, a person must
   decide. Don't guess, because a wrong guess shows the task to the wrong team.
5. Check that no task is missing a `teamId`, then make the field required.

## 3. Steps

Do them in order. Finish and test each one, then commit it before starting the next.

- [ ] Step 1: Test setup (postponed; `src/app.setup.ts` already exists)
- [ ] Step 2: Close the `GET /tasks` leak (skipped; step 5 closes it)
- [ ] Step 3: Roles, and a fresh user on every request (the fresh user is done)
- [ ] Step 4: Teams and members
- [ ] Step 5: Team-safe tasks
- [ ] Step 6: Isolation tests
- [x] Step 7: Rate limiting
- [x] Step 8: Small hardening fixes

### Step 1: Test setup

**Why:** the only test today fails. It expects "Hello World!", but `AppController`
isn't registered in `AppModule`, so the route returns 404.

1. Move the app settings out of `main.ts` into a function. The tests can then use the
   same settings as the real app. Without this, tests run without your
   `ValidationPipe` and don't match reality.

```ts
// src/app.setup.ts
import { INestApplication, ValidationPipe } from "@nestjs/common";
import cookieParser from "cookie-parser";
import { MongooseExceptionFilter } from "./common/mongoose-validation.filter.js";

export function configureApp(app: INestApplication) {
  app.setGlobalPrefix("api/v1");
  app.use(cookieParser());
  app.useGlobalFilters(new MongooseExceptionFilter());
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
}
```

   In `main.ts`, call `configureApp(app)` after `NestFactory.create(AppModule)` and
   remove the lines you moved.

2. Give tests their own database. Add this to the `test` block in
   `vitest.config.e2e.ts`:

```ts
fileParallelism: false, // test files share one database, so run them one by one
env: { MONGODB_URI: "mongodb://127.0.0.1:27017/time_keeper_test" },
```

   The token settings still come from your `.env`.

3. Add a helper file:

```ts
// test/helpers.ts
import { INestApplication } from "@nestjs/common";
import { getConnectionToken } from "@nestjs/mongoose";
import { Test } from "@nestjs/testing";
import { Connection } from "mongoose";
import request from "supertest";
import { AppModule } from "../src/app.module.js";
import { configureApp } from "../src/app.setup.js";

const PASSWORD = "a long test password";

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
  await db.collection("teams").deleteMany({});
  return { app, db };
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
    token: res.body.accessToken as string,
  };
}
```

   The helper uses `deleteMany`, not a database drop, so the indexes survive.

4. Replace the "Hello World" test with one that logs in, and one that checks
   `GET /api/v1/tasks` returns 401 without a token.

**Done when:** `npm run test:e2e` passes. This runs the `test:e2e` script from
`package.json`. `e2e` means "end to end": real HTTP requests through the whole app.

### Step 2: Close the `GET /tasks` leak

**Why:** any logged-in user can read everyone's tasks today. Teams will fix this
properly in step 5, but this temporary fix takes one line.

In the `findAll` method of `TasksController`, take the user ID and call
`findAllByUser(userId)`, as `GET /tasks/me` does.

**Done when:** a test shows that user B doesn't get user A's task from `GET /tasks`.

### Step 3: Roles, and a fresh user on every request

1. Add two fields to the `User` class in `src/users/users.schema.ts`. Import
   `mongoose` and `Types` there, as `tasks.schema.ts` does.

```ts
@Prop({ type: String, enum: ["user", "admin"], default: "user" })
role: "user" | "admin";

@Prop({
  type: [{ type: mongoose.Schema.Types.ObjectId, ref: "Team" }],
  default: [],
  index: true, // makes "find all members of this team" fast
})
teamIds: Types.ObjectId[];
```

   Never add these to `SignupDto`. Because of `whitelist: true`, anything not in the
   DTO is removed, so nobody can sign up as an admin.

2. Add `role: "user" | "admin"` and `teamIds: string[]` to `AuthUser` in
   `auth.types.ts`. Leave `JwtPayload` alone, because these don't belong in the token.

3. Add one function that builds an `AuthUser`:

```ts
// src/auth/to-auth-user.ts
import type { UserDocument } from "../users/users.schema.js";
import type { AuthUser } from "./types/auth.types.js";

export function toAuthUser(user: UserDocument): AuthUser {
  return {
    userId: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    teamIds: user.teamIds.map((teamId) => teamId.toString()),
  };
}
```

   In `auth.service.ts`, return `toAuthUser(user)` at the end of both `validateUser`
   and `validateRefreshToken`.

4. In `jwt.strategy.ts`, inject `UsersService` and load the user. Also import
   `UnauthorizedException` and `toAuthUser`.

```ts
constructor(
  config: ConfigService,
  private readonly usersService: UsersService,
) {
  super({ /* keep the options you have now */ });
}

async validate(payload: JwtPayload): Promise<AuthUser> {
  const user = await this.usersService.findById(payload.sub);
  if (!user) throw new UnauthorizedException();
  return toAuthUser(user);
}
```

   This adds one lookup by ID per request, which is very cheap at your size. It also
   fixes a security gap: today, a deleted user's token keeps working.

5. Add a guard for admin-only routes. When a guard returns `false`, Nest answers 403.

```ts
// src/auth/guards/admin.guard.ts
import { CanActivate, ExecutionContext, Injectable } from "@nestjs/common";
import type { AuthUser } from "../types/auth.types.js";

@Injectable()
export class AdminGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<{ user?: AuthUser }>();
    return request.user?.role === "admin";
  }
}
```

6. Add `GET /users` for the admin, who needs it to find people to add to teams. Put
   `@UseGuards(AdminGuard)` on it, and return only `id`, `name`, `email`, `role` and
   `teamIds`.

7. Make yourself admin. Sign up normally, then open the database shell:

```bash
mongosh "mongodb://127.0.0.1:27017/YOUR_DATABASE_NAME"
```

   - `mongosh` is MongoDB's command-line shell.
   - The address has three parts: this computer (`127.0.0.1`), MongoDB's usual port
     (`27017`), and the database to open.

   Then run this inside the shell:

```js
db.users.updateOne({ email: "you@example.com" }, { $set: { role: "admin" } })
```

   - `updateOne` changes the first document that matches.
   - The first `{ }` says which user to find.
   - `$set` changes only the listed field and leaves the others alone.

   You need to repeat this after each purge.

**Done when these tests pass:**
- Signing up with `role: "admin"` in the body still creates a normal user.
- `GET /users` gives 403 to a normal user and 200 to an admin.
- After a user is deleted, their old token gets 401.

### Step 4: Teams and members

1. Create `src/teams/` with a schema, DTO, service, controller and module.

```ts
// src/teams/teams.schema.ts
import { Prop, Schema, SchemaFactory } from "@nestjs/mongoose";
import { HydratedDocument } from "mongoose";

@Schema({ timestamps: true })
export class Team {
  @Prop({ required: true, unique: true, trim: true, maxlength: 50 })
  name: string;
}

export type TeamDocument = HydratedDocument<Team>;
export const TeamSchema = SchemaFactory.createForClass(Team);
```

2. Add these methods to `UsersService`:

```ts
addTeam(userId: string, teamId: string) {
  return this.userModel.findByIdAndUpdate(userId, {
    $addToSet: { teamIds: teamId }, // adds it only if it is not there yet
  });
}

removeTeam(userId: string, teamId: string) {
  return this.userModel.findByIdAndUpdate(userId, {
    $pull: { teamIds: teamId }, // removes it from the list
  });
}

findByTeam(teamId: string) {
  return this.userModel.find({ teamIds: teamId }).sort({ name: 1 });
}
```

3. Write the main parts of `TeamsService`:

```ts
findAll(user: AuthUser) {
  if (user.role === "admin") return this.teamModel.find();
  return this.teamModel.find({ _id: { $in: user.teamIds } });
}

async addMember(teamId: string, userId: string) {
  const team = await this.teamModel.findById(teamId);
  if (!team) throw new NotFoundException("Team not found");

  const user = await this.usersService.addTeam(userId, teamId);
  if (!user) throw new NotFoundException("User not found");
}

async removeMember(teamId: string, userId: string) {
  const user = await this.usersService.removeTeam(userId, teamId);
  if (!user) throw new NotFoundException("User not found");
}

async findMembers(user: AuthUser, teamId: string) {
  const isMember = user.teamIds.includes(teamId);
  if (user.role !== "admin" && !isMember)
    throw new NotFoundException("Team not found");

  return this.usersService.findByTeam(teamId);
}
```

   In `create`, turn error code `11000` (duplicate name) into a `ConflictException`,
   as `signUp` already does for emails.

4. Add the routes, and register `TeamsModule` in `AppModule`. `TeamsModule` must
   import `UsersModule`.

| Route | Who | Returns |
|---|---|---|
| `POST /teams` | `AdminGuard` | the new team |
| `GET /teams` | any logged-in user | their teams (admin: all) |
| `GET /teams/:teamId/members` | members and admin | `id`, `name`, `email` only |
| `POST /teams/:teamId/members/:userId` | `AdminGuard` | success |
| `DELETE /teams/:teamId/members/:userId` | `AdminGuard` | success |

Return only the listed member fields. Returning the whole user would reveal
`teamIds`, and so which other teams they belong to.

Deleting teams is left out, because you'd first have to decide what happens to the
team's tasks.

**Done when these tests pass:**
- An admin can create a team and add and remove a member. A normal user gets 403 for each.
- A member can list their team's members. A non-member gets 404.
- `GET /teams` shows a member only their own teams.

### Step 5: Team-safe tasks

1. In `tasks.schema.ts`, add the field:

```ts
@Prop({
  type: mongoose.Schema.Types.ObjectId,
  ref: "Team",
  required: true,
})
teamId: Types.ObjectId;
```

   Then add an index below `TaskSchema`. It lets MongoDB find one team's tasks, newest
   first, without reading every task:

```ts
TaskSchema.index({ teamId: 1, startTime: -1 });
```

2. Add `teamId` to `CreateTaskDto`:

```ts
@IsMongoId()
teamId: string;
```

3. **Keep `teamId` out of updates.** `UpdateTaskDto` copies every field from
   `CreateTaskDto`. If you skip this step, a user could move a task into a team they
   don't belong to.

```ts
// src/tasks/dto/updateTask.dto.ts
import { OmitType, PartialType } from "@nestjs/mapped-types";
import { CreateTaskDto } from "./createTasks.dto.js";

export class UpdateTaskDto extends PartialType(
  OmitType(CreateTaskDto, ["teamId"] as const),
) {}
```

   Read this from the inside out: `OmitType` takes `CreateTaskDto` without `teamId`,
   then `PartialType` makes the remaining fields optional.

4. Add a DTO for the optional filter in `GET /tasks?teamId=...`:

```ts
// src/tasks/dto/listTasks.dto.ts
import { IsMongoId, IsOptional } from "class-validator";

export class ListTasksDto {
  @IsOptional()
  @IsMongoId()
  teamId?: string;
}
```

5. Rewrite the `TasksService` methods. Keep your `notFound` helper. The class needs
   `AuthUser` imported as a type.

```ts
// Which tasks may this user SEE?
private readableBy(user: AuthUser) {
  if (user.role === "admin") return {}; // empty filter = everything
  return { teamId: { $in: user.teamIds } };
}

// Which tasks may this user CHANGE? Their own, in a team they are still in.
private editableBy(user: AuthUser) {
  return { userId: user.userId, teamId: { $in: user.teamIds } };
}

async create(user: AuthUser, dto: CreateTaskDto): Promise<TaskDocument> {
  if (!user.teamIds.includes(dto.teamId))
    throw new NotFoundException("Team not found");

  return this.taskModel.create({ ...dto, userId: user.userId });
}

async findAll(user: AuthUser, teamId?: string): Promise<TaskDocument[]> {
  const conditions: object[] = [this.readableBy(user)];
  if (teamId) conditions.push({ teamId });

  return this.taskModel.find({ $and: conditions }).sort({ startTime: -1 });
}

async findAllByUser(user: AuthUser): Promise<TaskDocument[]> {
  return this.taskModel.find(this.editableBy(user)).sort({ startTime: -1 });
}

async findById(user: AuthUser, id: string) {
  const task = await this.taskModel.findOne({
    $and: [{ _id: id }, this.readableBy(user)],
  });
  return task ?? notFound();
}

async update(user: AuthUser, id: string, dto: UpdateTaskDto) {
  const task = await this.taskModel.findOne({
    $and: [{ _id: id }, this.editableBy(user)],
  });
  if (!task) return notFound();

  task.set(dto);
  return task.save();
}

async delete(user: AuthUser, id: string) {
  const task = await this.taskModel.findOneAndDelete({
    $and: [{ _id: id }, this.editableBy(user)],
  });
  return task ?? notFound();
}
```

   Three details to notice:
   - `$in` means "is one of these". With an empty list it matches nothing, so a user
     without a team sees nothing.
   - `$and` means both conditions must be true. Don't merge them with
     `{ ...readableBy(user), teamId }`: the second `teamId` would silently replace the
     safe one, and the filter would be gone.
   - `update` now loads and then saves. This makes the "end time must be after start
     time" check work on updates, which it doesn't today.

6. Update the controller:
   - Use `@CurrentUser() user: AuthUser` and pass `user` to the service.
   - Read the filter with `@Query() query: ListTasksDto`.
   - Add `userId` and `teamId` to `serializeTask`, so a client knows whose task it is.
   - Return `[]` for an empty list, not a 404. "No tasks yet" is not an error.
   - Delete the two `console.log` lines, which print private task content.

7. Purge the development database and restart. Old tasks have no `teamId`.

**Done when:** you can create a task in your own team, and get 404 for another team.
Then go straight to step 6.

### Step 6: Isolation tests

These tests prove the main promise. Put them in `test/team-isolation.e2e-spec.ts`.

```ts
import { INestApplication } from "@nestjs/common";
import { Connection } from "mongoose";
import request from "supertest";
import { signupAndLogin, startApp } from "./helpers.js";

type Person = { id: string; token: string };
type Method = "get" | "post" | "patch" | "delete";

let app: INestApplication;
let db: Connection;
let admin: Person, user1: Person, user5: Person;
let team2: string, team3: string;
let team2TaskId: string, team3TaskId: string;

// Sends a request as the given person.
function call(method: Method, path: string, who: Person) {
  return request(app.getHttpServer())
    [method](`/api/v1${path}`)
    .set("Authorization", `Bearer ${who.token}`);
}

async function createTeam(name: string): Promise<string> {
  const res = await call("post", "/teams", admin).send({ name }).expect(201);
  return res.body.id;
}

function newTask(teamId: string, title: string) {
  return {
    teamId,
    title,
    description: "some details",
    client: "ACME",
    category: "Other",
    startTime: "2026-01-01T10:00:00Z",
    endTime: "2026-01-01T11:00:00Z",
  };
}

async function createTask(who: Person, teamId: string, title: string) {
  const res = await call("post", "/tasks", who)
    .send(newTask(teamId, title))
    .expect(201);
  return res.body.id as string;
}

beforeAll(async () => {
  ({ app, db } = await startApp());

  admin = await signupAndLogin(app, "admin");
  user1 = await signupAndLogin(app, "user1");
  user5 = await signupAndLogin(app, "user5");
  await db
    .collection("users")
    .updateOne({ email: "admin@example.com" }, { $set: { role: "admin" } });

  team2 = await createTeam("Team 2");
  team3 = await createTeam("Team 3");
  await call("post", `/teams/${team2}/members/${user1.id}`, admin).expect(201);
  await call("post", `/teams/${team3}/members/${user1.id}`, admin).expect(201);
  await call("post", `/teams/${team3}/members/${user5.id}`, admin).expect(201);

  for (let i = 1; i <= 4; i++)
    team2TaskId = await createTask(user1, team2, `team2 task ${i}`);
  for (let i = 1; i <= 7; i++)
    team3TaskId = await createTask(user1, team3, `team3 task ${i}`);
});

afterAll(() => app.close());

it("user5 sees exactly the 7 tasks of team 3", async () => {
  const res = await call("get", "/tasks", user5).expect(200);
  expect(res.body).toHaveLength(7);
  for (const task of res.body) expect(task.teamId).toBe(team3);
});

it("asking for another team by ID returns nothing", async () => {
  const res = await call("get", `/tasks?teamId=${team2}`, user5).expect(200);
  expect(res.body).toEqual([]);
});

it("another team's task cannot be read, edited or deleted", async () => {
  const path = `/tasks/${team2TaskId}`;
  await call("get", path, user5).expect(404);
  await call("patch", path, user5).send({ title: "hacked" }).expect(404);
  await call("delete", path, user5).expect(404);
});

it("teammates and the admin can view a task but not change it", async () => {
  const path = `/tasks/${team3TaskId}`;
  for (const person of [user5, admin]) {
    await call("get", path, person).expect(200);
    await call("patch", path, person).send({ title: "hacked" }).expect(404);
    await call("delete", path, person).expect(404);
  }
});

it("a task cannot be created in, or moved to, another team", async () => {
  await call("post", "/tasks", user5).send(newTask(team2, "sneaky")).expect(404);

  const res = await call("patch", `/tasks/${team3TaskId}`, user1)
    .send({ teamId: team2, title: "renamed" })
    .expect(200);
  expect(res.body.teamId).toBe(team3); // the teamId in the body was ignored
});

it("another team's users are hidden", async () => {
  await call("get", `/teams/${team2}/members`, user5).expect(404);
  await call("get", "/users", user5).expect(403);

  const res = await call("get", `/teams/${team3}/members`, user5).expect(200);
  // Exactly these fields, so nothing reveals a teammate's other teams.
  expect(Object.keys(res.body[0]).sort()).toEqual(["email", "id", "name"]);
});

// Keep this one last, because it changes user1's teams.
it("removing a member takes effect at once, with the same token", async () => {
  await call("delete", `/teams/${team2}/members/${user1.id}`, admin).expect(200);

  const res = await call("get", "/tasks", user1).expect(200);
  expect(res.body).toHaveLength(7);
  await call("get", `/tasks/${team2TaskId}`, user1).expect(404);
  // The tasks still exist: the admin can see all 11.
  const all = await call("get", "/tasks", admin).expect(200);
  expect(all.body).toHaveLength(11);
});
```

Add two short ones as well: a user without a team gets `[]` from `GET /tasks`, and a
`PATCH` that puts `endTime` before `startTime` gets 400.

**Check that the tests can fail.** Temporarily change `readableBy` to always return
`{}` and run them. Several must fail. Undo it, then do the same with `editableBy`. A
security test that can't fail proves nothing.

### Step 7: Rate limiting

**Why:** without a limit, a script can try passwords as fast as your server can answer.
Each login attempt is also slow on purpose (bcrypt), so a flood of them slows the app
for everyone.

`@nestjs/throttler` is already in `package.json`, just not used.

1. In `app.module.ts`, add this to `imports`:

```ts
ThrottlerModule.forRoot([{ name: "default", ttl: 60_000, limit: 300 }]),
```

   and this to `providers`:

```ts
{ provide: APP_GUARD, useClass: ThrottlerGuard },
```

   `ttl` is the time window in milliseconds, so this allows 300 requests per minute.

2. In `auth.controller.ts`, add a stricter limit above both `login` and `signUp`:

```ts
@Throttle({ default: { ttl: 60_000, limit: 10 } })
```

| Route | Limit per IP per minute | Reason |
|---|---|---|
| `POST /auth/login` | 10 | Slows password guessing, but forgives typos |
| `POST /auth/signup` | 10 | Slows mass account creation |
| Everything else | 300 | Only stops runaway scripts |

Good to know:
- **Each route has its own counter** for each IP address.
- **Counters live in memory.** They reset on restart, which is fine for one instance.
  Several instances would each count separately, and only then would you need shared
  storage such as Redis.
- **People in one office often share one IP address.** If many log in at 9:00, 10 may
  be too low. Raise it if real users get blocked.
- **When you deploy behind a proxy**, every request can appear to come from the proxy's
  IP, so everyone would share one counter. Express's `trust proxy` setting fixes this.
  Set it to match your host. Don't set it to `true` blindly, because then users can
  fake their IP address and avoid the limit.

**Done when:** a test makes 10 wrong logins that get 401, and the 11th gets 429 ("too
many requests"). Put it in its own test file. Each test file starts a new app with new
counters, so it won't disturb the other tests. Keep each file under 10 signups and
10 logins.

### Step 8: Small hardening fixes

Do the "do now" items below that earlier steps didn't cover. The details are in
[security-report.md](security-report.md).

## 4. What else is worth adding

### Do now

| Item | Reason |
|---|---|
| Turn on `helmet` | Installed but unused. Add `app.use(helmet())` in `configureApp`, before `cookieParser`. It sets safer HTTP headers. |
| Remove `console.log` of tasks | Private data should not end up in logs. Done in step 5. |
| `sameSite: "lax"` on the refresh cookie, and `POST` for logout | Stops other websites from logging your users out. |
| Check settings at startup | A wrong token setting should stop the app with a clear message, not cause odd behaviour later. |
| Indexes on `teamId` and `teamIds` | Two lines, included in steps 3 and 5. They do more for speed than a cache would. |
| Commit a `.env.example` | Lists the required settings without real values. |

### Later

| Item | When | Reason |
|---|---|---|
| HTTPS, `NODE_ENV=production`, `trust proxy`, database password | Before you publish | They depend on the host you choose. |
| CORS for your exact frontend address | When a browser frontend on another address calls the API | Not needed until then. |
| Email verification | Before strangers can sign up | Today anyone can sign up with someone else's email, and you might add them to a team by mistake. |
| New refresh token on each use | Before you publish | Limits how long a stolen token works. |
| Pagination on task lists | When a team has a few hundred tasks | `GET /tasks` returns everything at once. |
| Backups | When the data matters to someone | You currently purge it on purpose. |
| Login from several devices | If you want it | Each login currently ends the previous session. |
| Audit log of admin actions | If there are several admins | One admin doesn't need it. |

### Not needed at this size

| Item | Reason |
|---|---|
| Redis or any cache | MongoDB easily handles 100-200 users with indexes. A cache can also serve old data, such as showing tasks to someone just removed from a team. That is the exact bug this plan avoids. |
| A separate database per team | Much more work to run, and it makes belonging to several teams hard. |
| A permission library (such as CASL) | You have two roles and two filters. Plain code is easier to read. |
| A Mongoose plugin that adds filters automatically | It hides the rule. One service with visible filters is easier to understand. |
| Microservices, queues, Kubernetes | They solve problems you don't have. |
