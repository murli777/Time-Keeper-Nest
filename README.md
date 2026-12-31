# Time Keeper backend

A REST API for recording work time. Users sign up, log in, and record tasks with a
client, a category, a start time and an end time. The API works out the time spent.

Built with [NestJS](https://nestjs.com) 12, TypeScript, MongoDB (through Mongoose) and
Passport.

## Getting started

You need:

- Node.js 24 (the version used in development)
- A running MongoDB server

```bash
npm ci
cp .env.example .env
```

Fill in the two secrets in `.env` (see [Settings](#settings)), then start the app:

```bash
npm run start:dev
```

The API is now at `http://localhost:3000/api/v1`. There is no page at that address
itself, so a 404 there is normal.

## Settings

The app reads these from `.env` and checks them at startup. If a required one is missing
or wrong, it stops and says which.

| Name | Required | Description |
|---|---|---|
| `MONGODB_URI` | Yes | MongoDB connection string |
| `ACCESS_TOKEN_SECRET` | Yes | Signs access tokens. At least 32 characters |
| `REFRESH_TOKEN_SECRET` | Yes | Signs refresh tokens. At least 32 characters, and different from the access secret |
| `ACCESS_TOKEN_LIFETIME` | Yes | A whole number and a unit (`s`, `m`, `h` or `d`), such as `15m` |
| `REFRESH_TOKEN_LIFETIME` | Yes | Same format, such as `14d` |
| `PORT` | No | Defaults to `3000` |
| `NODE_ENV` | No | Set it to `production` on a host, so the refresh cookie is only sent over HTTPS |

To make a secret, run this once for each:

```bash
node -e "console.log(require('node:crypto').randomBytes(48).toString('hex'))"
```

The refresh cookie always lasts 14 days. That is set in
[auth.controller.ts](src/auth/auth.controller.ts), so change it there too if you change
`REFRESH_TOKEN_LIFETIME`.

## Commands

| Command | What it does |
|---|---|
| `npm run start:dev` | Start, and restart when a file changes |
| `npm run start:debug` | Same, with the Node.js debugger on |
| `npm run build` | Compile to `dist/` |
| `npm run start:prod` | Run the compiled app. Build first |
| `npm run lint` | Check the code with oxlint |
| `npm run format` | Format the code with Prettier |
| `npm test` | Run unit tests (`*.spec.ts`) |
| `npm run test:e2e` | Run end-to-end tests (`*.e2e-spec.ts`) |

There are no tests at the moment, so both test commands exit with "No test files found".
`npm run format` formats `src/` but then reports an error, because there is no `test/` folder.

## API

All paths start with `/api/v1`. Request bodies are JSON.

### Authentication

| Method and path | Needs | Result |
|---|---|---|
| `POST /auth/signup` | `name`, `email`, `password` | Creates an account. 409 if the email is taken |
| `POST /auth/login` | `email`, `password` | Returns `userId` and `accessToken`, and sets the `refreshToken` cookie |
| `POST /auth/refresh` | `refreshToken` cookie | Returns a new `accessToken` and replaces the cookie |
| `POST /auth/logout` | `refreshToken` cookie, if any | Cancels the refresh token and clears the cookie |

- Names have 3 to 25 characters. Passwords have at least 12 characters and at most
  72 bytes.
- Each refresh token works once. Always keep the cookie from the latest response.
- Each user has one valid refresh token, so logging in on a second device ends the
  first device's session once its access token expires.
- An access token keeps working after logout until it expires.

### Tasks

Every task route needs the header `Authorization: Bearer <accessToken>`.

| Method and path | Result |
|---|---|
| `POST /tasks` | Creates a task that belongs to you |
| `GET /tasks` | **Everyone's** tasks, latest start time first |
| `GET /tasks/me` | Your own tasks, latest start time first |
| `GET /tasks/:id` | One of your tasks |
| `PATCH /tasks/:id` | Changes the fields you send on one of your tasks |
| `DELETE /tasks/:id` | Deletes one of your tasks and returns it |

`GET /tasks` shows all users' tasks on purpose until teams are added. See
[the security report](docs/security-report.md).

Both list routes answer 404, not an empty list, when there are no tasks. Another user's
task ID also gives 404.

| Field | Rules |
|---|---|
| `title` | 3 to 100 characters |
| `description` | 5 to 2500 characters |
| `client` | 2 to 50 characters |
| `category` | `Client Call`, `Case Replication`, `Issue R&D`, `Documentation`, `Planning` or `Other` |
| `startTime` | ISO 8601 date and time |
| `endTime` | ISO 8601 date and time, after `startTime` |
| `status` | Optional: `active`, `pending` (default) or `completed` |

Responses contain these fields plus:

- `id`
- `timeSpent`, in minutes
- `startTimeFormatted` and `endTimeFormatted`, as `DD/MM/YYYY HH:mm` in India time
  (`Asia/Kolkata`)

### Example

```bash
API=http://localhost:3000/api/v1

curl -X POST $API/auth/signup -H 'Content-Type: application/json' \
  -d '{"name":"Asha","email":"asha@example.com","password":"a long pass phrase"}'

# Copy the accessToken from this response. -c saves the refresh cookie.
curl -X POST $API/auth/login -c cookies.txt -H 'Content-Type: application/json' \
  -d '{"email":"asha@example.com","password":"a long pass phrase"}'

curl -X POST $API/tasks -H 'Content-Type: application/json' \
  -H 'Authorization: Bearer <accessToken>' \
  -d '{"title":"Weekly call","description":"Discussed open issues","client":"Acme",
       "category":"Client Call","startTime":"2026-01-05T10:00:00Z",
       "endTime":"2026-01-05T10:45:00Z"}'
```

### Errors and limits

Errors look like `{ "statusCode": 400, "error": "Bad Request", "message": [...] }`.
`message` is a list for validation errors and usually text otherwise. Some errors, such
as 401 for a missing token, have no `error` field.

Unknown fields in a request body are ignored.

Signup and login each allow 10 requests per minute per IP address. Every other route
allows 300. Above that, the API answers 429.

## Project structure

```text
src/
  main.ts         Starts the app
  app.module.ts   Connects the modules, database and rate limit
  app.setup.ts    URL prefix, security headers, cookies, validation, error filter
  auth/           Signup, login, tokens and guards
  tasks/          Task routes, validation and schema
  users/          User schema and database access (no routes yet)
  common/         Turns Mongoose errors into 400 responses
  config/         Checks the settings at startup
  utils/          Date formatting
docs/             Plans and security report
```

Every route needs an access token unless it is marked with `@Public()`.

## More documentation

- [Security report](docs/security-report.md): known risks and what to do before going
  online
- [Teams plan](docs/teams-plan.md): teams and roles (mostly not built yet)
- [Dashboard plan](docs/dashboard-plan.md): time reports (not built yet)
