# Security report

Reviewed at commit `031984d`. File and line numbers below refer to that commit, so
they show the code **before** the fixes.

## Status of the fixes

Fixed after the review:

| # | What changed |
|---|---|
| 2 | Login and signup allow 10 requests per minute per IP address, other routes 300 |
| 3 | Every request checks that the user still exists |
| 4 | The two `console.log` lines are gone |
| 5 | Each refresh token works once. Every refresh returns a new one |
| 6 | The app checks its settings at startup and stops if one is wrong |
| 8 | The cookie uses `sameSite: "lax"`. Logout and refresh are now `POST` |
| 9 | Login only accepts the email and password from the request body |
| 10 | Login takes about as long for unknown emails. The signup message is kept on purpose |
| 11 | Updates check the times again, and `null` is rejected |
| 12 | Logout ignores a malformed cookie |
| 14 | `helmet` is on |
| 15 | Passwords need 12 characters or more, up to 72 bytes, with any characters |
| 16 | A bad ID gives a simple message |
| 17 | `npm ci` works, unused `bcrypt` is removed, and `@nestjs/mapped-types` is listed |

Still open:

- **1:** kept on purpose. `GET /tasks` returns everyone's tasks until teams are added, and
  `GET /tasks/me` returns only your own. Add teams before real users can sign up.
- **7:** needs no code. Restart the app after every database purge.
- **13:** pagination can wait until there is more data. The rate limit helps for now.
- **17, in part:** `@nestjs/mau` is still installed, because the `deploy` script may need
  it. It is a development tool and causes the one "high" `npm audit` result.
- **Part B:** these depend on your `.env`, your database and your future host. The
  startup check now rejects short secrets, but can't tell whether a long one is random.

**How it was checked:** I read all the source code, then ran a separate copy of the
app against a real MongoDB 8 and sent requests to it. "Tested" means I saw the
problem happen. "Read" means it is clear from the code, but I didn't run an attack.

**About severity:** the app only runs locally today, so nothing here is an emergency.
The ratings assume that it is online with real users.

## Summary

| # | Finding | Severity | Checked |
|---|---|---|---|
| 1 | Any logged-in user can read everyone's tasks | **High** | Tested |
| 2 | No rate limit on login or signup | **High** | Tested |
| 3 | A deleted user's access token keeps working | Medium | Tested |
| 4 | Task contents are written to the logs | Medium | Read |
| 5 | A refresh token can be reused until it expires | Medium | Tested |
| 6 | Token settings are not checked at startup | Medium | Tested |
| 7 | Purging the database allows duplicate emails | Low | Tested |
| 8 | Other websites can log a user out | Low | Tested in part |
| 9 | Login accepts the password in the URL | Low | Tested |
| 10 | Attackers can find out which emails have accounts | Low | Tested |
| 11 | Updates skip some task checks | Low | Tested |
| 12 | A malformed cookie causes a 500 error on logout | Low | Tested |
| 13 | Task lists have no size limit | Low | Read |
| 14 | Safer HTTP headers are not turned on | Low | Tested |
| 15 | Password rules block strong passwords | Low | Read |
| 16 | Error messages reveal internal names | Info | Tested |
| 17 | Dependency housekeeping | Info | Tested |

**Fix first:** 1, 2 and 3 (steps 2, 7 and 3 of [teams-plan.md](teams-plan.md)),
then 4, which only means deleting two lines.

---

## Part A: Confirmed

### 1. Any logged-in user can read everyone's tasks (High)

**Where:** `src/tasks/tasks.service.ts:18-20`, used by `src/tasks/tasks.controller.ts:62-70`

**Exploit:** sign up, which is open to anyone, then call `GET /api/v1/tasks`. The
query is `find()` with no filter, so it returns every user's tasks. In my test, user B
received user A's task this way.

**Fix:** filter by the user now, and by team later. See steps 2 and 5 of the plan.

### 2. No rate limit on login or signup (High)

**Where:** `src/app.module.ts:8-22` (nothing set up), `src/auth/auth.controller.ts:29-38`

**Exploit:** a script tries common passwords against a known email. I sent 60 wrong
passwords in a row and none were blocked. Checking a password took about 90 ms, so a
flood of attempts can also slow the app for everyone. Signup can be used to create
thousands of accounts.

**Fix:** use `@nestjs/throttler`, which is already installed. See step 7 of the plan.

### 3. A deleted user's access token keeps working (Medium)

**Where:** `src/auth/strategies/jwt.strategy.ts:17-19`

**Exploit:** the app trusts the token without checking that the user still exists. I
deleted a user, and their old token could still create a task. The same applies after
logout, until the token expires. Once you have teams, this would matter more, because
a removed member could keep access.

**Fix:** load the user in `validate()` and return 401 if they are gone. See step 3 of
the plan. Access tokens will still work after *logout* until they expire. That is a
normal trade-off if `ACCESS_TOKEN_LIFETIME` is short, such as `15m`.

### 4. Task contents are written to the logs (Medium)

**Where:** `src/tasks/tasks.controller.ts:87` and `:91`

**Exploit:** each `GET /tasks/:id` prints the full task, including client name and
description. Anyone who can read the logs, such as through a hosting dashboard, can
read private work without logging in to the app.

**Fix:** delete both lines.

### 5. A refresh token can be reused until it expires (Medium)

**Where:** `src/auth/auth.controller.ts:52-58`

**Exploit:** if someone steals the refresh cookie, they can keep getting new access
tokens until the user logs out, logs in again, or the token expires. I used the same
cookie twice, and it worked both times. No replacement was issued.

You already do several things well here: the cookie is `httpOnly`, so page scripts
can't read it, and the database stores only a hash of the token.

**Fix (before publishing):** issue a new refresh token on each refresh and store its
hash, so the old one stops working. Add a random `jwtid` when you sign it. Otherwise,
two tokens made in the same second for the same user are identical.

### 6. Token settings are not checked at startup (Medium)

**Where:** `src/app.module.ts:10`, `src/auth/auth.service.ts:25-31`

I confirmed two mistakes that the app accepts without any warning:

- **The same secret for both tokens.** A refresh token was then accepted as an access
  token. That turns your long-lived token into a master key.
- **A lifetime without a unit.** `ACCESS_TOKEN_LIFETIME=900` looks like 900 seconds,
  but as text it means 900 *milliseconds*. The token expired immediately.

I can't see your `.env`, so I don't know whether either applies to you.

**Fix:** pass a `validate` function to `ConfigModule.forRoot`. It should stop the app
if a setting is missing, the secrets are equal or shorter than 32 characters, or a
lifetime has no unit such as `15m`.

### 7. Purging the database allows duplicate emails (Low)

**Where:** `src/users/users.schema.ts:23-28`, `src/auth/auth.service.ts:73-77`

**Problem:** only a database index keeps emails unique, and it is created when the app
starts. Dropping the database also drops the index. In my test, the same email could
then sign up twice. Login finds only one of the two accounts, so the other person
may be locked out.

**Fix:** restart the app after every purge. No code change is needed.

### 8. Other websites can log a user out (Low)

**Where:** `src/auth/auth.controller.ts:19-23` (no `sameSite`) and `:60-61` (`GET` logout)

**Exploit:** a page links or redirects to `/api/v1/auth/logout`. The browser can send
the cookie along, and the user is logged out. This is annoying, but no data is stolen.
I confirmed that the server accepts such a request from another origin, but I didn't
try it in a real browser.

**Fix:** add `sameSite: "lax"` to the cookie options, and change logout to `@Post`. As
a rule, `GET` should never change anything. `refresh` should become `POST` too.

### 9. Login accepts the password in the URL (Low)

**Where:** `src/auth/strategies/local.strategy.ts:10`, `src/auth/guards/local-auth.guard.ts:5`

**Exploit:** `POST /auth/login?email=...&password=...` works, because `passport-local`
looks in the URL when the body has no values. URLs are often saved in server logs and
browser history. This only hurts someone whose client sends the password that way.

**Fix:** in `LocalAuthGuard`, check that `email` and `password` are both non-empty
strings in `req.body` before calling `super.canActivate`. A DTO on the route won't
help, because Nest runs guards before validation.

### 10. Attackers can find out which emails have accounts (Low)

**Where:** `src/auth/auth.service.ts:54-56` (timing) and `:74-75` (message)

**Exploit:** signup answers "User with email already exists." Login also reveals it by
speed: a wrong password took about 91 ms for a real account, but about 2 ms for an
unknown email, because bcrypt is skipped.

**Fix:** when no user is found, run `bcrypt.compare` against a fixed dummy hash so both
cases take about as long. The signup message is a common choice that helps real users.
Keep it, and let the rate limit slow down abuse.

### 11. Updates skip some task checks (Low)

**Where:** `src/tasks/tasks.service.ts:35-40`, `src/tasks/tasks.schema.ts:59-64`,
`src/tasks/dto/createTasks.dto.ts:43-45`

**Problem:** a user can damage their own data in two ways:

- `PATCH` accepted an `endTime` years before `startTime`, which gives a negative
  `timeSpent`. With `findOneAndUpdate`, `this` in your validator is the query, not the
  task. So `this.startTime` is empty and the check passes.
- `PATCH` with `status: null` was saved, because `@IsOptional()` also allows `null`.

**Fix:** load the task, change it, then call `save()`, as in step 5 of the plan. For
`status`, replace `@IsOptional()` with `@ValidateIf((dto) => dto.status !== undefined)`.
For updates, also use `PartialType(..., { skipNullProperties: false })`, because
`PartialType` adds its own `@IsOptional()`. I tested these fixes in the separate copy, and
they worked.

### 12. A malformed cookie causes a 500 error on logout (Low)

**Where:** `src/auth/auth.controller.ts:63`, `src/auth/auth.service.ts:92-94`

**Exploit:** `cookie-parser` turns a cookie that starts with `j:` into an object.
`hashToken` expects text, so it throws. Anyone can trigger this without logging in. The
app keeps running, but it fills your logs with errors.

**Fix:** in `logout`, continue only if `typeof refreshToken === "string"`.

### 13. Task lists have no size limit (Low)

**Where:** `src/tasks/tasks.service.ts:18-27`

**Exploit:** a user creates a very large number of tasks. Every list request then loads
all of them into memory.

**Fix:** the rate limit is enough for now. Add pagination, with a maximum page size, as
the data grows.

### 14. Safer HTTP headers are not turned on (Low)

**Where:** `src/main.ts:7-15`

**Problem:** `helmet` is installed but never used. Responses also include
`X-Powered-By`, which tells attackers which framework you use.

**Fix:** `app.use(helmet())`. It also removes `X-Powered-By`.

### 15. Password rules block strong passwords (Low)

**Where:** `src/auth/dto/signup.dto.ts:27-30`

**Problem:** passwords are limited to 20 characters and a few symbols. That rejects
long phrases and many password-manager passwords, which are the strongest kind. Yet
`Password!` is allowed.

**Fix:** require at least 12 characters, allow any character, and drop the uppercase
and symbol rules. bcrypt only uses the first 72 bytes, so set the maximum with that
in mind.

### 16. Error messages reveal internal names (Info)

**Where:** `src/common/mongoose-validation.filter.ts:15`

**Problem:** `GET /tasks/abc` returns `Cast to ObjectId failed ... for model "Task"`.
This reveals a little about the database, but nothing secret.

**Fix:** for `CastError`, return a simple message such as "Invalid ID".

### 17. Dependency housekeeping (Info)

**Where:** `package.json`, `package-lock.json`

- `npm audit` found no known problems in the packages your app runs with. It found 6
  in development tools: 5 low and 1 high. The high one is `tmp`, used by `@nestjs/mau`.
  Remove `@nestjs/mau` if you don't use it.
- `npm ci` failed with npm 10.9.9, because `package-lock.json` is missing an entry for
  `typescript@5.9.3`. `npm ci` installs exactly what the lock file says, and hosting
  services often use it. Run `npm install` and commit the updated lock file.
- Both `bcrypt` and `bcryptjs` are listed, but only `bcryptjs` is used. Remove
  `bcrypt` and `@types/bcrypt`.
- `@nestjs/mapped-types` is used in `src/tasks/dto/updateTask.dto.ts:1` but not listed
  in `package.json`. It only works because `@nestjs/swagger` brings it in. Add it.

---

## Part B: Suspected

I couldn't confirm these, because they depend on settings I can't see or on choices
you haven't made yet.

### S1. Weak secrets (High if true)

**Where:** `ACCESS_TOKEN_SECRET` and `REFRESH_TOKEN_SECRET` in your `.env`

**Exploit:** with a short or guessable access secret, an attacker who has any one token
can work it out offline. They could then create a valid token for any user.

**Check:** each secret should be long, random and different. This command makes one:

```bash
node -e "console.log(require('node:crypto').randomBytes(48).toString('hex'))"
```

- `node -e` runs the code in quotes without needing a file.
- `randomBytes(48)` makes 48 unpredictable bytes.
- `toString('hex')` turns them into text you can paste into `.env`.

Run it twice, once for each secret. Your `.gitignore` covers `.env`, and I found no
`.env` file in the git history.

### S2. Database open without a password (High if true)

**Where:** `MONGODB_URI`, used at `src/app.module.ts:14`

**Exploit:** a MongoDB without a password that is reachable from the network lets
anyone read or delete everything, no matter how good the app is.

**Check:** locally, MongoDB should only listen on `127.0.0.1`. Before you publish, use
a username and password, and restrict which addresses can connect.

### S3. Adding the wrong person to a team (Medium, once teams exist)

**Where:** `src/auth/auth.service.ts:62-79`

**Exploit:** signup never checks that you own the email address. Someone could sign up
as `your.colleague@example.com`, and an admin might add them to a team, giving them
access to its tasks. The missing check is confirmed. The risk depends on teams and on
strangers being able to reach signup.

**Fix:** until you have email verification, confirm with the person before adding them.

### S4. Refresh cookie sent without HTTPS (Medium if true)

**Where:** `src/auth/auth.controller.ts:21`

**Exploit:** the cookie gets the `secure` flag only when `NODE_ENV` is exactly
`production`. If you forget to set that on your host, the cookie can travel over plain
HTTP, where others on the network could read it.

**Fix:** set `NODE_ENV=production` on the host, then check for `Secure` on the cookie
in your browser's developer tools.

### S5. Unsafe CORS settings later (Medium if it happens)

**Where:** `src/main.ts:13` (commented out)

CORS is off today, which is the safe default. If you turn it on, keep one exact
address, as your commented line does. Don't use `origin: true` with
`credentials: true`, because that lets any website make requests with your users'
cookies and read the answers.

### S6. Rate limits counting the wrong address (Low, after deploying)

Behind a hosting proxy, all users can look like one IP address. See step 7 of the plan.

---

## What already works well

I tested these, and they held up:

- Every task route needs a valid token by default. Public routes must be marked with
  `@Public()`, so a forgotten guard doesn't leave a route open.
- User B couldn't read, edit or delete user A's task by its ID.
- Sending someone else's `userId` when creating or updating a task had no effect.
- Sending objects such as `{"$ne": null}` as the email or password was rejected.
- After logout, the refresh token stopped working.

From reading the code:

- Passwords are hashed with bcrypt and left out of normal queries.
- Refresh tokens are stored as hashes and compared safely with `timingSafeEqual`.
