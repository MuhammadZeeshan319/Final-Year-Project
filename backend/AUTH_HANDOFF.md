# Accounts: how sign-up, verification and the database work

## Flow
1. **Sign up** (`signup.html`): email + strong password → account created **unverified** → a **6-digit code** is emailed.
2. **Verify** (step 2 on the same page): enter the code → account verified → sent to `login.html`.
3. **Log in**: an unverified account gets `403` and a fresh code, and the log-in page shows the code step.
4. **Forgot password** (`login.html`): email → code → new password → all devices logged out → log in again.

| Endpoint | Request | Response |
|---|---|---|
| `POST /auth/signup` | `{email, password, name?}` | `{verify: true, email, expires_in}` · 409 if already verified · 422 weak password |
| `POST /auth/send-code` | `{email, purpose: "verify" \| "reset"}` | always `{sent: true}` (does not reveal accounts) · 429 |
| `POST /auth/verify-email` | `{email, code}` | `{verified: true}` · 400 wrong/expired · 429 after 5 wrong tries |
| `POST /auth/reset-password` | `{email, code, new_password}` | `{reset: true}` |
| `POST /auth/login` | `{email, password}` | `{token, user}` · 401 wrong · 403 not verified · 429 locked |
| `PATCH /auth/me` | `{name}` | user (1-80 characters, no `<` or `>`) |
| `PUT /auth/me/avatar` | `{image: data URL \| null}` | user (PNG/JPEG/WebP, file signature checked, max 200 KB; the browser crops and resizes to 256×256 first) |
| `POST /auth/change-password/start` | `{current_password}` | code emailed (purpose `change`) · 401 wrong password · 429 after 5 wrong tries |
| `POST /auth/change-password` | `{current_password, code, new_password}` | `{changed: true}`: other devices signed out, notice emailed |

## What is saved for a logged-in student
| Table | What | When |
|---|---|---|
| `assessments` (`kind` = `field`) | questionnaire answers + top fields | `POST /predict-field` |
| `assessments` (`career`) | career answers + top 3 careers | `POST /career/step` when the career flow finishes |
| `assessments` (`programs`) | group, marks, preferences, free text + recommended programs with reasons | `POST /programs/recommend` |
| `assessments` (`skillgap`) | skill ratings + readiness and to-do list, one entry per career | skill-gap page → `POST /me/history` |
| `assessments` (`university`) | reserved for next semester's university recommendation (`POST /me/history`) | - |
| `user_state` | latest progress per key (`ep_result`, `ep_shortlist`, `ep_marks`, ...) | the browser syncs it (`PUT /me/state`) |

Read it back with `GET /me/history?kind=...` (list) and `GET /me/history/{id}` (full inputs + result).
If a request repeats the latest one of its kind (same inputs, for example a page reload), that row is updated instead of adding a copy.

## Security
- **Changing the password (Settings)** needs the current password *and* an emailed code, so an open session alone is not enough. The new password must be strong and different from the old one.
- Codes come from `secrets`, are valid for 10 minutes, and only a SHA-256 hash is stored (`email_codes` table).
- A new code cancels the older ones. Each code allows 5 tries, and each email can request at most 3 codes per 15 minutes.
- Signing up again with an email that was never verified replaces the old password. Nobody had proved they owned that email.
- Passwords are hashed with PBKDF2-SHA256 (200k iterations). Sessions store only the SHA-256 of the token. After 5 failed logins, the account is locked for 15 minutes.

## Configuration: `backend/.env` (copy `.env.example`; git-ignored)
- `DATABASE_URL`: PostgreSQL. Without it, the app uses SQLite at `backend/data/edupath.db`.
- `EDUPATH_SMTP_*`: the email account that sends codes. **If left empty, the code is printed in the server console** (for development).

## PostgreSQL setup (once per machine)
1. Install PostgreSQL 16/17 for Windows (EDB installer, postgresql.org/download/windows). Remember the `postgres` password.
2. Edit the password in `backend/setup_postgres.sql`, then run
   `& "C:\Program Files\PostgreSQL\17\bin\psql.exe" -U postgres -f backend/setup_postgres.sql`
3. Copy `backend/.env.example` to `backend/.env` and use the same password in `DATABASE_URL`.
4. `pip install -r backend/requirements.txt` (installs `psycopg2-binary`).
5. Start the API. It creates the tables itself.
6. Optional: copy the old SQLite accounts with `python backend/copy_sqlite_to_postgres.py`.

## Still to do
- Serve over HTTPS, and consider an HttpOnly cookie instead of keeping the token in localStorage.
- Move the in-memory login throttle (`_failed` in `auth.py`) to the database if running several workers.
