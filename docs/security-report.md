# Security report

**Current as of commit `f904e8d`, 31 December 2026.** File and line numbers refer to that
commit. The first review was at commit `031984d`. Finding numbers have not changed since.

**Result:** 13 of the 17 original findings are fixed. Four are still open or partly open,
and there is one new finding (18). **Don't let real users sign up until finding 1 is
closed.**

**How it was checked:** I read all the source code, then ran a separate copy of the app
against an empty MongoDB 9 and sent requests to it. "Tested" means I saw the result in
that copy. "Read" means it is clear from the code, but I didn't test it. The repository has no
automated tests, so nothing will warn you if a later change undoes a fix.

**About severity:** the app only runs locally today, so nothing here is an emergency.
The ratings assume that it is online with real users.

## Summary

### Open

| # | Finding | Severity | Checked | What to do |
|---|---|---|---|---|
| 1 | Any logged-in user can read everyone's tasks | **High** | Tested | Kept on purpose until teams are added |
| 18 | `mongoose` has a known vulnerability (new) | Low here | Read | Run `npm audit fix` |
| 7 | Purging the database allows duplicate emails | Low | Tested | Restart the app after every purge |
| 13 | Task lists have no size limit | Low | Read | Add pagination as the data grows |
| 17 | Dependency housekeeping, in part | Info | Tested | Remove packages you don't use |

[Part B](#part-b-depends-on-your-settings) lists risks that depend on your settings and
your future host.

### Fixed

| # | Finding | Severity was | Fix checked |
|---|---|---|---|
| 2 | No rate limit on login or signup | High | Tested |
| 3 | A deleted user's access token keeps working | Medium | Tested |
| 4 | Task contents are written to the logs | Medium | Tested |
| 5 | A refresh token can be reused until it expires | Medium | Tested |
| 6 | Token settings are not checked at startup | Medium | Tested |
| 8 | Other websites can log a user out | Low | Tested in part |
| 9 | Login accepts the password in the URL | Low | Tested |
| 10 | Attackers can find out which emails have accounts | Low | Tested |
| 11 | Updates skip some task checks | Low | Tested |
| 12 | A malformed cookie causes a 500 error on logout | Low | Tested |
| 14 | Safer HTTP headers are not turned on | Low | Tested |
| 15 | Password rules block strong passwords | Low | Tested |
| 16 | Error messages reveal internal names | Info | Tested |

---

## Part A: Open findings

### 1. Any logged-in user can read everyone's tasks (High)

**Where:** `src/tasks/tasks.service.ts:18-20`, used by `src/tasks/tasks.controller.ts:62-70`

**Exploit:** sign up, which is open to anyone, then call `GET /api/v1/tasks`. The query is
`find()` with no filter, so it returns every user's tasks. In my test, user B received
user A's task this way.

**Status:** kept on purpose until teams are added. `GET /tasks/me` returns only your own
tasks, and reading, changing or deleting a task by its ID works only for its owner.

**Fix:** filter by team. See step 5 of [teams-plan.md](teams-plan.md).

### 18. `mongoose` has a known vulnerability (Low here)

**Where:** `package-lock.json`, which installs `mongoose` 9.13.1

**Problem:** `npm audit` reports
[GHSA-5cx5-32j5-vrmm](https://github.com/advisories/GHSA-5cx5-32j5-vrmm), rated moderate,
for versions before 9.13.5. It affects apps that pass untrusted objects as query options.
From reading the code, this app never does that, so I rate it low here. I didn't try to
attack it.

This is the only known problem `npm audit` finds in the packages your app runs with.

**Fix:** run `npm audit fix`, check that the app still works, and commit the updated lock
file.

### 7. Purging the database allows duplicate emails (Low)

**Where:** `src/users/users.schema.ts:23-28`, `src/auth/auth.service.ts:85-88`

**Problem:** only a database index keeps emails unique, and it is created when the app
starts. Dropping the database also drops the index. In my test, the same email could then
sign up twice. Login finds only one of the two accounts, so the other person may be locked
out.

**Fix:** restart the app after every purge. No code change is needed.

### 13. Task lists have no size limit (Low)

**Where:** `src/tasks/tasks.service.ts:18-27`

**Exploit:** a user creates a very large number of tasks. Every list request then loads all
of them into memory. With `GET /tasks`, one user's tasks slow down the list for everyone.

**Fix:** the rate limit helps for now. Add pagination, with a maximum page size, as the
data grows.

### 17. Dependency housekeeping (Info)

**Where:** `package.json`

Done: `npm ci` works, `bcrypt` is removed, and `@nestjs/mapped-types` is listed.

Still open:

- `npm audit` finds 7 problems in development tools: 1 high, 2 moderate and 4 low. The high
  one is `tmp`, used by `@nestjs/mau`, and has no fix. Remove `@nestjs/mau` if you don't
  need the `deploy` script. `npm audit fix` covers the moderate ones.
- `@nestjs/observe`, `@nestjs/swagger` and `dotenv` are listed, but nothing in `src/`
  imports them. Remove them if you don't plan to use them.

---

## Part B: Depends on your settings

I couldn't confirm these, because they depend on values I didn't look at or on choices you
haven't made yet.

### S1. Weak secrets (High if true)

**Where:** `ACCESS_TOKEN_SECRET` and `REFRESH_TOKEN_SECRET` in your `.env`

**Exploit:** with a guessable access secret, an attacker who has any one token can work it
out offline. They could then create a valid token for any user.

**Status:** the app now refuses to start if a secret is shorter than 32 characters or both
are the same. It can't tell whether a long secret is random.

**Check:** if you typed yours by hand, replace them. Run this twice, once for each:

```bash
node -e "console.log(require('node:crypto').randomBytes(48).toString('hex'))"
```

Your `.gitignore` covers `.env`, and I found no `.env` file in the git history.

### S2. Database open without a password (High if true)

**Where:** `MONGODB_URI`, used at `src/app.module.ts:17`

**Exploit:** a MongoDB without a password that is reachable from the network lets anyone
read or delete everything, no matter how good the app is.

**Check:** locally, MongoDB should only listen on `127.0.0.1`. Before you publish, use a
username and password, and restrict which addresses can connect.

### S3. Adding the wrong person to a team (Medium, once teams exist)

**Where:** `src/auth/auth.service.ts:74-91`

**Exploit:** signup never checks that you own the email address. Someone could sign up as
`your.colleague@example.com`, and an admin might add them to a team, giving them access to
its tasks.

**Fix:** until you have email verification, confirm with the person before adding them.

### S4. Refresh cookie sent without HTTPS (Medium if true)

**Where:** `src/auth/auth.controller.ts:16`

**Exploit:** the cookie gets the `secure` flag only when `NODE_ENV` is exactly
`production`. If you forget to set that on your host, the cookie can travel over plain
HTTP, where others on the network could read it. The startup check doesn't cover this.

**Fix:** set `NODE_ENV=production` on the host, then check for `Secure` on the cookie in
your browser's developer tools.

### S5. Unsafe CORS settings later (Medium if it happens)

**Where:** `src/main.ts:8` (commented out)

CORS is off today, which is the safe default. If you turn it on, keep one exact address, as
your commented line does. Don't use `origin: true` with `credentials: true`, because that
lets any website read answers meant for your users.

### S6. Rate limits counting the wrong address (Low, after deploying)

Behind a hosting proxy, all users can look like one IP address and share one limit. See
step 7 of [teams-plan.md](teams-plan.md).

---

## Part C: How the fixed findings were closed

| # | Where | What happens now |
|---|---|---|
| 2 | `src/app.module.ts:22`, `src/auth/auth.controller.ts:21` | Login and signup each allow 10 requests per minute per IP address. Every other route allows 300 |
| 3 | `src/auth/strategies/jwt.strategy.ts:22-26` | The user is loaded on every request. A deleted user gets 401 |
| 4 | `src/tasks/tasks.controller.ts:82-94` | The lines that logged tasks are gone |
| 5 | `src/auth/auth.service.ts:105-117` | Each refresh returns a new token, and the old one gets 401 |
| 6 | `src/config/validate-env.ts` | The app stops at startup if a setting is missing, a secret is short, both secrets are equal, or a lifetime has no unit |
| 8 | `src/auth/auth.controller.ts:15`, `:54`, `:69` | The cookie is `SameSite=Lax`, and refresh and logout are `POST` only. Not tried in a real browser |
| 9 | `src/auth/guards/local-auth.guard.ts:11-22` | Login reads the email and password only from the request body |
| 10 | `src/auth/auth.service.ts:65-68` | A failed login took 42 ms for both a known and an unknown email |
| 11 | `src/tasks/tasks.service.ts:35-42`, `src/tasks/dto/` | An `endTime` before `startTime` and a `null` status both get 400 |
| 12 | `src/auth/auth.service.ts:120-123` | Logout ignores a malformed cookie |
| 14 | `src/app.setup.ts:8` | `helmet` adds safer headers and removes `X-Powered-By` |
| 15 | `src/auth/dto/signup.dto.ts:28-31` | Passwords need at least 12 characters and at most 72 bytes, with any characters |
| 16 | `src/common/mongoose-validation.filter.ts:15` | A bad ID returns "Invalid value for id" |

Three limits remain, and are normal trade-offs at this size:

- **After logout (3):** an access token still works until it expires. Keep
  `ACCESS_TOKEN_LIFETIME` short, such as `15m`.
- **Stolen refresh tokens (5):** if a thief uses a stolen token before its owner does, the
  thief gets the new one. The owner is asked to log in again, and doing so ends the thief's
  refresh access.
- **Signup message (10):** signup still says when an email is taken, because that helps real
  users. The rate limit slows down abuse.

## What already works well

I tested these, and they held up:

- Task routes reject requests without a valid token. Routes need one by default, and
  public routes must be marked with `@Public()`.
- User B couldn't read, edit or delete user A's task by its ID.
- Sending someone else's `userId` when creating a task had no effect.
- Sending objects such as `{"$ne": null}` as the email and password was rejected.
- A refresh token was rejected as an access token.
- After logout, the refresh token stopped working.

From reading the code:

- Passwords are hashed with bcrypt and left out of normal queries.
- Refresh tokens are stored as hashes and compared safely with `timingSafeEqual`.
- The refresh cookie is `httpOnly`, so page scripts can't read it.
