# Plan: dashboard

This is a plan only. No dashboard code has been added to the app.

The code below was tried in a throwaway copy of the project, on top of the teams
design, against a real MongoDB 8. The tests in step 4 passed there.

**Do the teams plan first**, at least up to step 6 of [teams-plan.md](teams-plan.md).
The dashboard reuses its `readableBy` filter, `teamId` and `teamIds`.

## 1. What it answers

- Which clients took the most time?
- How many activities, and how many calls, did each client get?
- Who spent the most time, and on which clients?
- For one client: who worked on it, and for how long?

## 2. Decisions

| Topic | Decision | Reason |
|---|---|---|
| Who sees what | The same as tasks: members see their teams, the admin sees everything | You asked for the same scope |
| Teammates' totals | Members can see each other's hours | They can already see each other's tasks |
| Which tasks count | Only tasks with status `completed` | A pending task has a planned time, not time spent |
| "Activity" | Any completed task | |
| "Call" | A completed task in the `Client Call` category | That category already exists |
| Which date a task belongs to | Its start time, as a day in India time (`Asia/Kolkata`) | The app already shows times in that zone |
| Same client, different capitals | `ACME` and `acme` count as one client | See below |

**Status matters here.** New tasks start as `pending`. If people don't mark their tasks
as completed, their time won't show up. If that doesn't fit how you work, you can
remove one line in step 2 to count every task.

### Client names are the weak spot

`client` is free text today. The dashboard can ignore capitals and extra spaces at the
ends, but it can't know that `ACME`, `ACME Ltd` and `Acmee` are the same client. Those
would show up as three.

- **Now:** ignore capitals and spaces. This needs no change to your data.
- **Later, if typos become a problem:** add a list of clients for each team, and let
  people pick one. Keep the list per team, because client names are team data too.

## 3. How it will work

One new route returns everything the page needs:

`GET /dashboard?teamId=...&from=2026-01-01&to=2026-01-31`

All three filters are optional. Without dates, it covers all time. `to` includes that
whole day.

```json
{
  "totals": { "minutes": 180, "activities": 3, "calls": 1 },
  "clients": [
    {
      "client": "ACME", "minutes": 150, "activities": 2, "calls": 1,
      "users": [{ "userId": "...", "name": "Asha", "minutes": 150, "activities": 2, "calls": 1 }]
    }
  ],
  "users": [
    {
      "userId": "...", "name": "Asha", "minutes": 180, "activities": 3, "calls": 1,
      "clients": [{ "client": "ACME", "minutes": 150, "activities": 2, "calls": 1 }]
    }
  ]
}
```

Every list is sorted by most time first. So the first client is the one that took the
most time, and the first name under it is the person who spent the most time on it.

**The idea in two parts:**

1. **MongoDB does the adding up.** It makes one row for each pair of client and user,
   such as "ACME + Asha: 150 minutes". This is called an *aggregation*: a list of
   steps that each pass their result to the next. It means we don't load every task
   into Node.
2. **Plain loops build the two lists.** Adding the rows up by client gives one list,
   and adding them up by user gives the other.

**Why one query, not one per list?** The team filter is then written once for the whole
dashboard, so there is only one place where a leak could happen. The two lists also
always agree with each other.

### Two traps to know about

1. **Aggregations don't convert IDs.** With `find()`, Mongoose turns the text ID in
   `user.teamIds` into a real `ObjectId`. With `aggregate()`, it doesn't, so a text ID
   matches nothing and the dashboard is always empty. You must convert it yourself.
2. **`timeSpent` isn't in the database.** It's a virtual field, which Mongoose works
   out after loading a task. MongoDB can't add it up, so the query calculates
   `endTime - startTime` itself.

## 4. Steps

- [ ] Step 1: Filters
- [ ] Step 2: The query
- [ ] Step 3: The route
- [ ] Step 4: Tests
- [ ] Step 5: The page

### Step 1: Filters

```ts
// src/dashboard/dto/dashboard-query.dto.ts
import { IsISO8601, IsMongoId, IsOptional, Matches } from "class-validator";

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

export class DashboardQueryDto {
  @IsOptional()
  @IsMongoId()
  teamId?: string;

  @IsOptional()
  @Matches(DATE_ONLY, { message: "from must look like 2026-01-31" })
  @IsISO8601({ strict: true })
  from?: string;

  @IsOptional()
  @Matches(DATE_ONLY, { message: "to must look like 2026-01-31" })
  @IsISO8601({ strict: true })
  to?: string;
}
```

`Matches` checks the shape, and `strict: true` rejects dates that don't exist, such as
`2026-02-30`.

### Step 2: The query

The teams plan has a rule: only `TasksService` touches the task model. So the query goes
there, next to `readableBy`.

Import `Types` from `mongoose`, then add this above the class:

```ts
const DAY_IN_MS = 24 * 60 * 60 * 1000;

// Midnight at the start of the given day, in India time.
const startOfDay = (date: string) => new Date(`${date}T00:00:00+05:30`);

export interface TimeRow {
  client: string;
  userId: string;
  minutes: number;
  activities: number;
  calls: number;
}
```

Then add this method to the class:

```ts
// One row for each pair of client and user, from tasks this user may see.
async sumTime(
  user: AuthUser,
  filter: { teamId?: string; from?: string; to?: string },
): Promise<TimeRow[]> {
  const conditions: object[] = [{ status: "completed" }];

  // aggregate() does not turn text into ObjectIds like find() does.
  if (user.role !== "admin") {
    const teamIds = user.teamIds.map((id) => new Types.ObjectId(id));
    conditions.push({ teamId: { $in: teamIds } });
  }
  if (filter.teamId)
    conditions.push({ teamId: new Types.ObjectId(filter.teamId) });

  if (filter.from)
    conditions.push({ startTime: { $gte: startOfDay(filter.from) } });
  if (filter.to) {
    const dayAfter = new Date(startOfDay(filter.to).getTime() + DAY_IN_MS);
    conditions.push({ startTime: { $lt: dayAfter } });
  }

  const rows = await this.taskModel.aggregate([
    // 1. Keep only the tasks we want.
    { $match: { $and: conditions } },
    // 2. Put them in groups, and add up each group.
    {
      $group: {
        _id: {
          client: { $toLower: { $trim: { input: "$client" } } },
          userId: "$userId",
        },
        client: { $min: "$client" }, // the spelling to show
        milliseconds: { $sum: { $subtract: ["$endTime", "$startTime"] } },
        activities: { $sum: 1 },
        calls: {
          $sum: { $cond: [{ $eq: ["$category", "Client Call"] }, 1, 0] },
        },
      },
    },
    // 3. Use a fixed order, so the same request always gives the same answer.
    { $sort: { _id: 1 } },
  ]);

  return rows.map((row) => ({
    client: row.client,
    userId: row._id.userId.toString(),
    minutes: Math.round(row.milliseconds / 60000),
    activities: row.activities,
    calls: row.calls,
  }));
}
```

Reading the unfamiliar parts:
- `$match` works like the filter in `find()`. It comes first, so other teams' tasks are
  gone before anything is added up.
- `$group` collects tasks with the same `_id`. Here that is client plus user.
- `"$client"` with a dollar sign means "the value of the `client` field".
- `$sum: 1` adds 1 per task, so it counts them.
- `$cond` means "if, then, else": add 1 if the task is a call, otherwise 0.

The user check does the same job as `readableBy`, but with converted IDs. Keep the two
next to each other. If you change who can see tasks, change both. The tests in step 4
catch it if you forget.

To count every task and not just completed ones, start with `conditions = [{}]`.

### Step 3: The route

1. Export the service from the tasks module by adding `exports: [TasksService]`.

2. Add a method to `UsersService` that returns only names:

```ts
findNames(userIds: string[]) {
  return this.userModel.find({ _id: { $in: userIds } }).select("name");
}
```

3. Add the dashboard service:

```ts
// src/dashboard/dashboard.service.ts
import { Injectable } from "@nestjs/common";
import type { AuthUser } from "../auth/types/auth.types.js";
import { TasksService } from "../tasks/tasks.service.js";
import { UsersService } from "../users/users.service.js";
import { DashboardQueryDto } from "./dto/dashboard-query.dto.js";

export interface Totals {
  minutes: number;
  activities: number;
  calls: number;
}
export interface ClientTime extends Totals {
  client: string;
}
export interface UserTime extends Totals {
  userId: string;
  name: string;
}

const noTime = () => ({ minutes: 0, activities: 0, calls: 0 });

function addTo(total: Totals, row: Totals) {
  total.minutes += row.minutes;
  total.activities += row.activities;
  total.calls += row.calls;
}

const mostTimeFirst = (a: Totals, b: Totals) => b.minutes - a.minutes;

@Injectable()
export class DashboardService {
  constructor(
    private readonly tasksService: TasksService,
    private readonly usersService: UsersService,
  ) {}

  async getDashboard(user: AuthUser, query: DashboardQueryDto) {
    const rows = await this.tasksService.sumTime(user, query);

    // Look up the names of the people in these rows, and nobody else.
    const people = await this.usersService.findNames(
      rows.map((row) => row.userId),
    );
    const names = new Map<string, string>();
    for (const person of people) names.set(person.id, person.name);

    const totals = noTime();
    const clients = new Map<string, ClientTime & { users: UserTime[] }>();
    const users = new Map<string, UserTime & { clients: ClientTime[] }>();

    for (const row of rows) {
      const { minutes, activities, calls, userId } = row;
      const name = names.get(userId) ?? "Deleted user";
      const clientKey = row.client.trim().toLowerCase();

      // The first time we meet a client or user, start them at zero.
      let client = clients.get(clientKey);
      if (!client) {
        client = { client: row.client, ...noTime(), users: [] };
        clients.set(clientKey, client);
      }
      let person = users.get(userId);
      if (!person) {
        person = { userId, name, ...noTime(), clients: [] };
        users.set(userId, person);
      }

      addTo(totals, row);
      addTo(client, row);
      addTo(person, row);
      client.users.push({ userId, name, minutes, activities, calls });
      person.clients.push({ client: client.client, minutes, activities, calls });
    }

    const clientList = [...clients.values()].sort(mostTimeFirst);
    const userList = [...users.values()].sort(mostTimeFirst);
    for (const client of clientList) client.users.sort(mostTimeFirst);
    for (const person of userList) person.clients.sort(mostTimeFirst);

    return { totals, clients: clientList, users: userList };
  }
}
```

   A `Map` is a list of key and value pairs. `clients.get("acme")` finds the running
   total for that client, so we can add to it.

4. Add the controller and module, then add `DashboardModule` to `AppModule`:

```ts
// src/dashboard/dashboard.controller.ts
import { Controller, Get, Query } from "@nestjs/common";
import { CurrentUser } from "../auth/decorators/current-user.decorator.js";
import type { AuthUser } from "../auth/types/auth.types.js";
import { DashboardService } from "./dashboard.service.js";
import { DashboardQueryDto } from "./dto/dashboard-query.dto.js";

@Controller("dashboard")
export class DashboardController {
  constructor(private readonly dashboardService: DashboardService) {}

  @Get()
  getDashboard(
    @CurrentUser() user: AuthUser,
    @Query() query: DashboardQueryDto,
  ) {
    return this.dashboardService.getDashboard(user, query);
  }
}
```

```ts
// src/dashboard/dashboard.module.ts
import { Module } from "@nestjs/common";
import { TaskssModule } from "../tasks/tasks.module.js";
import { UsersModule } from "../users/users.module.js";
import { DashboardController } from "./dashboard.controller.js";
import { DashboardService } from "./dashboard.service.js";

@Module({
  imports: [TaskssModule, UsersModule],
  controllers: [DashboardController],
  providers: [DashboardService],
})
export class DashboardModule {}
```

The route needs a login automatically, because of your global `JwtAuthGuard`.

### Step 4: Tests

Put these in `test/dashboard.e2e-spec.ts`. The numbers are small enough to check by hand.

| Person | Team | Client | Category | Start (UTC) | Minutes | Status |
|---|---|---|---|---|---|---|
| Asha | 3 | ACME | Client Call | 10 Jan, 10:00 | 60 | completed |
| Asha | 3 | acme | Planning | 11 Jan, 10:00 | 90 | completed |
| Asha | 3 | Globex | Other | 31 Jan, 20:00 | 30 | completed |
| Ravi | 3 | ACME | Client Call | 12 Jan, 10:00 | 45 | completed |
| Ravi | 3 | ACME | Other | 13 Jan, 10:00 | 500 | pending |
| Asha | 2 | Secret Co | Client Call | 14 Jan, 10:00 | 200 | completed |

```ts
import { INestApplication } from "@nestjs/common";
import { Connection } from "mongoose";
import request from "supertest";
import { signupAndLogin, startApp } from "./helpers.js";

type Person = { id: string; token: string };

let app: INestApplication;
let db: Connection;
let admin: Person, asha: Person, ravi: Person, newcomer: Person;
let team2: string, team3: string;

function send(method: "get" | "post", path: string, who: Person) {
  return request(app.getHttpServer())
    [method](`/api/v1${path}`)
    .set("Authorization", `Bearer ${who.token}`);
}

async function createTeam(name: string, members: Person[]): Promise<string> {
  const res = await send("post", "/teams", admin).send({ name }).expect(201);
  for (const member of members)
    await send(
      "post",
      `/teams/${res.body.id}/members/${member.id}`,
      admin,
    ).expect(201);
  return res.body.id;
}

async function addTask(
  who: Person,
  teamId: string,
  client: string,
  category: string,
  startTime: string,
  minutes: number,
  status = "completed",
) {
  const start = new Date(startTime);
  const end = new Date(start.getTime() + minutes * 60000);
  await send("post", "/tasks", who)
    .send({
      teamId,
      client,
      category,
      status,
      title: "A task",
      description: "some details",
      startTime: start.toISOString(),
      endTime: end.toISOString(),
    })
    .expect(201);
}

beforeAll(async () => {
  ({ app, db } = await startApp());
  admin = await signupAndLogin(app, "admin");
  asha = await signupAndLogin(app, "asha");
  ravi = await signupAndLogin(app, "ravi");
  newcomer = await signupAndLogin(app, "newcomer");
  await db
    .collection("users")
    .updateOne({ email: "admin@example.com" }, { $set: { role: "admin" } });

  team2 = await createTeam("Team 2", [asha]);
  team3 = await createTeam("Team 3", [asha, ravi]);

  await addTask(asha, team3, "ACME", "Client Call", "2026-01-10T10:00:00Z", 60);
  await addTask(asha, team3, "acme", "Planning", "2026-01-11T10:00:00Z", 90);
  await addTask(asha, team3, "Globex", "Other", "2026-01-31T20:00:00Z", 30);
  await addTask(ravi, team3, "ACME", "Client Call", "2026-01-12T10:00:00Z", 45);
  await addTask(ravi, team3, "ACME", "Other", "2026-01-13T10:00:00Z", 500, "pending");
  await addTask(asha, team2, "Secret Co", "Client Call", "2026-01-14T10:00:00Z", 200);
});

afterAll(() => app.close());

it("adds up time per client, most time first", async () => {
  const res = await send("get", "/dashboard", ravi).expect(200);

  expect(res.body.totals).toEqual({ minutes: 225, activities: 4, calls: 2 });
  expect(res.body.clients).toHaveLength(2); // ACME and acme are one client
  expect(res.body.clients[0]).toMatchObject({
    client: "ACME",
    minutes: 195, // 60 + 90 + 45, without the pending 500
    activities: 3,
    calls: 2,
  });
  expect(res.body.clients[0].users).toMatchObject([
    { name: "asha", minutes: 150 },
    { name: "ravi", minutes: 45 },
  ]);
});

it("adds up time per user, with their clients", async () => {
  const res = await send("get", "/dashboard", ravi).expect(200);

  expect(res.body.users).toMatchObject([
    {
      name: "asha",
      minutes: 180,
      clients: [
        { client: "ACME", minutes: 150 },
        { client: "Globex", minutes: 30 },
      ],
    },
    { name: "ravi", minutes: 45 },
  ]);
});

it("never shows another team's clients or hours", async () => {
  const all = await send("get", "/dashboard", ravi).expect(200);
  expect(JSON.stringify(all.body)).not.toContain("Secret Co");

  const res = await send("get", `/dashboard?teamId=${team2}`, ravi).expect(200);
  expect(res.body.totals.activities).toBe(0);
  expect(res.body.clients).toEqual([]);
  expect(res.body.users).toEqual([]);
});

it("follows the same scope as tasks for everyone else", async () => {
  const minutesFor = async (who: Person, query = "") =>
    (await send("get", `/dashboard${query}`, who).expect(200)).body.totals
      .minutes;

  expect(await minutesFor(asha)).toBe(425); // in both teams
  expect(await minutesFor(asha, `?teamId=${team2}`)).toBe(200);
  expect(await minutesFor(admin)).toBe(425); // sees everything
  expect(await minutesFor(newcomer)).toBe(0); // in no team
});

it("uses India time for dates", async () => {
  // 20:00 UTC on 31 January is already 01:30 on 1 February in India.
  const january = await send(
    "get",
    "/dashboard?from=2026-01-01&to=2026-01-31",
    ravi,
  ).expect(200);
  expect(january.body.totals.minutes).toBe(195);

  const february = await send(
    "get",
    "/dashboard?from=2026-02-01&to=2026-02-01",
    ravi,
  ).expect(200);
  expect(february.body.totals.minutes).toBe(30);
});

it("rejects bad filters, and needs a login", async () => {
  await send("get", "/dashboard?from=2026-02-30", ravi).expect(400);
  await send("get", "/dashboard?from=yesterday", ravi).expect(400);
  await send("get", "/dashboard?teamId=abc", ravi).expect(400);
  await request(app.getHttpServer()).get("/api/v1/dashboard").expect(401);
});
```

**Check that the tests can fail.** In `sumTime`, temporarily remove the block that starts
with `if (user.role !== "admin")`. The tests about other teams must fail.

### Step 5: The page

This repository has no frontend, so this is only a suggested layout. The route already
returns everything it needs.

1. **Filters at the top:** team, and a date range with shortcuts such as "This month".
2. **Three numbers:** total hours, activities, calls.
3. **Time by client:** horizontal bars, longest first. Clicking a client shows who worked
   on it.
4. **Time by person:** the same kind of bars. Clicking a person shows their clients.

Horizontal bars suit this better than a pie chart: long names fit, and similar values
are easier to compare. Show hours and minutes, such as `3 h 15 min`, not `195`.

With many clients, show the top 10 and a "Show all" button.

## 5. What to leave out for now

| Item | Decision | Reason |
|---|---|---|
| Caching the results | Not needed | A few thousand tasks add up quickly. The `teamId` + `startTime` index from the teams plan helps. A cache could also show old numbers, or another team's. |
| Storing totals in the database | Not needed | Totals would have to be corrected after each edit or deletion. Calculating them is always right. |
| A list of clients per team | Later | Worth it when typos start to split clients. |
| Trends by week or month | Later | Useful, but answer the first questions first. |
| Export to CSV | Later | Easy to add once someone asks for it. |
| Hiding hours from teammates | Your choice | See the note below. |

## 6. Good to know

- **Overlapping tasks count twice.** If someone logs two tasks from 10:00 to 11:00, that
  is 2 hours. This is fine for "time per client", but a person's total can then be more
  than they really worked.
- **A task counts fully on the day it starts,** even if it ends after midnight.
- **People who left a team still appear** in that team's numbers, because their tasks
  stay with the team.
- **This ranks people by hours.** Members will see each other's totals. If that could
  feel like being watched, let only the admin see the list by person, and show members
  just their own row. Hours also don't show how good or how hard the work was.
