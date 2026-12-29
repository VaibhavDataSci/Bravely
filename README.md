# Bravely

Practice speaking with an AI or with other people, and track your fluency over time.

Bravely gives practice feedback from automated speech-to-text and an AI model. Scores are
estimates for your own progress. They are not a clinical, exam or hiring assessment.

## Stack

| Part | Tech |
| --- | --- |
| `frontend/` | Next.js 16 (App Router), React 19, Tailwind 4, GSAP, three.js |
| `server/` | Fastify 5 (ESM), PostgreSQL, JWT, Socket.IO signalling |
| AI | Groq API: Whisper speech-to-text, `gpt-oss` chat and evaluation models |

## Run locally

Requirements: Node 22+, Docker.

```bash
# 1. Database (Postgres 17 in Docker on 127.0.0.1:5433) and API
cd server
cp .env.example .env        # then edit .env: set JWT_SECRET (32+ chars) and GROQ_API_KEY
npm install
npm run db:up
npm run migrate
npm run dev                 # API on http://localhost:5000

# 2. Web app (second terminal)
cd frontend
cp .env.example .env.local
npm install
npm run dev                 # http://localhost:3000
```

Get a Groq key at <https://console.groq.com>. Without `GROQ_API_KEY` the AI routes return a clear
"not configured" error and the rest of the app still works.

## Environment variables

Server (`server/.env`, see `server/.env.example`):

| Name | Required | Purpose |
| --- | --- | --- |
| `JWT_SECRET` | yes | Signs session tokens. 32+ characters. The server refuses to start without it. |
| `POSTGRES_URL` | yes for accounts | Postgres connection string. |
| `GROQ_API_KEY` | for AI features | Groq API key. Keep it on the server only. |
| `AI_DAILY_LIMIT` | no | AI requests one account may make in a day. Default 400. |
| `CORS_ORIGINS` | yes in production | Comma-separated browser origins allowed to call the API. |
| `PORT` | no | Default 5000. |
| `LOG_LEVEL` | no | `info` in production, `debug` otherwise. |
| `TRUST_PROXY` | behind a proxy | `true` (or a hop count) so rate limits see real client IPs. |
| `GOOGLE_CLIENT_ID` | for Google sign-in | OAuth client ID of type Web. Without it, Google is not shown anywhere. |
| `SMTP_URL`, `MAIL_FROM` | for password reset | Any mail service with SMTP, and the sender's address. Without both, "Forgot password?" is not shown. |
| `APP_URL` | with email | Where the web app lives, for links in emails. Defaults to the first `CORS_ORIGINS`. |
| `REPORTS_EMAIL` | no | Gets a short email when somebody is reported. |
| `CODE_RUNNER_URL` | for Java and C++ | A Piston-compatible sandbox. Without it, only Python and JavaScript run, inside the browser. |
| `VOICE_URL` | no | The small service in `voice/` that speaks the AI's live questions. Without it, the browser's own voice reads them, and some browsers have none. |

Frontend (`frontend/.env.local`): `NEXT_PUBLIC_API_URL` is the API base URL. It is baked into the
browser bundle at build time.

## Tests and checks

```bash
cd server   && npm test            # node:test, no network (Groq is mocked)
cd frontend && npm test            # Vitest + React Testing Library
cd frontend && npm run lint && npm run build
```

## Deploy

- Containers: `server/Dockerfile` and `frontend/Dockerfile` (multi-stage, non-root, health checks).
  Build the web image with `--build-arg NEXT_PUBLIC_API_URL=https://your-api`.
- Probes: `GET /health` is liveness. `GET /ready` is readiness and fails with 503 when the database is down.
- Shutdown: the API handles `SIGTERM`, drains requests, then closes Socket.IO and the DB pool.
- The frontend also deploys to Vercel or Netlify with `frontend/` as the root directory. Set `NEXT_PUBLIC_API_URL`.
- Set `CORS_ORIGINS` to the deployed web origin, and `TRUST_PROXY` when behind a load balancer.

## Play

- Every spoken session gives XP and keeps the day streak. Weeks start on Monday, UTC.
- Leagues hold up to 10 people. The top 3 move up when at least 4 took part. Nobody moves down.
- A duel is one question and one take each, compared on pace, pauses, fillers and word variety. It ends after 48 hours.
- Recordings are measured on the server and signed, so a score cannot be typed in or saved twice.

## Safety with strangers

- In a matched call or a public room, "Report or block" covers the screen and turns the camera, the microphone and the sound off. Private rooms do not have it.
- A report also blocks, and only counts from somebody who was in the same call.
- Three different people reporting one person within 30 days stops that person meeting strangers until the reports are checked. Private rooms and solo practice still work.
- Read the open reports with `npm run reports` in `server/`, then `npm run reports -- pause 12`, `dismiss 12` or `allow 12`.

## API behaviour

- Errors share one shape: `{ "error": string, "code": string, "requestId"?: string }`. 5xx responses never include internals.
- Every response has an `x-request-id` header that also appears in the server logs.
- Authorization headers and cookies are redacted from logs.
- A new password, or "sign out other devices", ends every older sign-in. So does deleting the account.
- A password reset link works once, for 30 minutes. Only a hash of it is stored, and the answer never says whether an address has an account.
- Socket.IO connections need the JWT in `auth.token`. Offers, answers and ICE candidates only reach sockets in the same room.

## Known limits

- Google sign-in and the Java and C++ runner are tested against stand-ins, not the real services. Try each with a real key before relying on it.
- Groq's free plan takes 10 recordings a minute for the whole app. Above that people wait or are asked to send their answer again, so a launch needs a paid plan.
- Partner matching and public rooms live in memory, so they need a single API server and are lost on restart.
- Video calls use STUN only. Without a TURN server, some people behind strict networks cannot connect.
- New email addresses are not verified. Password reset emails are tested against a local inbox, not a real mail service.
- Calls are not recorded, so a report holds only what the reporter wrote. The 18+ question is only asked in the browser.
- Python and JavaScript answers are checked in the browser, so coding results are a personal record. Coding XP does not count in leagues.
- When the AI cannot answer, interviews and calls carry on with written questions.
