import dotenv from 'dotenv';

dotenv.config({ quiet: true });

const MIN_JWT_SECRET_LENGTH = 32;

const jwtSecret = process.env.JWT_SECRET;
if (!jwtSecret || jwtSecret.length < MIN_JWT_SECRET_LENGTH) {
  throw new Error(
    `JWT_SECRET is required and must be at least ${MIN_JWT_SECRET_LENGTH} characters. See server/.env.example.`
  );
}

export const NODE_ENV = process.env.NODE_ENV || 'development';
export const LOG_LEVEL = process.env.LOG_LEVEL || (NODE_ENV === 'production' ? 'info' : 'debug');
// Set to true (or a hop count) when running behind a load balancer so client IPs and rate limits are correct.
export const TRUST_PROXY = process.env.TRUST_PROXY === 'true' ? true : Number(process.env.TRUST_PROXY) || false;
export const PORT = Number(process.env.PORT) || 5000;
export const JWT_SECRET = jwtSecret;
export const JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN || '7d';

// Required for any route that touches the database. Checked lazily so /health works without it.
export const POSTGRES_URL = process.env.POSTGRES_URL;

// Optional. Without a key the /api/ai routes report that AI is not configured.
// Model IDs are checked against console.groq.com/docs/models; the Llama 3.x models were shut down.
export const GROQ_API_KEY = process.env.GROQ_API_KEY || '';
// AI requests one account may make in a day. A full interview uses about ten, so this only stops misuse.
export const AI_DAILY_LIMIT = Number(process.env.AI_DAILY_LIMIT) || 400;
export const GROQ_CHAT_MODEL = process.env.GROQ_CHAT_MODEL || 'openai/gpt-oss-20b';
export const GROQ_EVAL_MODEL = process.env.GROQ_EVAL_MODEL || 'openai/gpt-oss-120b';
export const GROQ_STT_MODEL = process.env.GROQ_STT_MODEL || 'whisper-large-v3-turbo';
// Optional Whisper prompt. A filler-word prompt can keep "um"/"uh" but research shows prompts can also
// cause hallucinated words, so it is off by default. Measure on real recordings before enabling.
export const GROQ_STT_PROMPT = process.env.GROQ_STT_PROMPT || '';

// Optional. Turns on "Continue with Google". From console.cloud.google.com: an OAuth client ID of type Web.
export const GOOGLE_CLIENT_ID = process.env.GOOGLE_CLIENT_ID || '';

// Optional. A Piston-compatible sandbox that runs Java and C++, for example http://127.0.0.1:2000/api/v2.
// User code never runs inside this server.
export const CODE_RUNNER_URL = (process.env.CODE_RUNNER_URL || '').replace(/\/$/, '');

// Optional. voice/server.py, which speaks the AI's live questions in the interviewers' own voices. Without it the browser's voice is used.
export const VOICE_URL = (process.env.VOICE_URL || '').replace(/\/$/, '');

export const CORS_ORIGINS = (process.env.CORS_ORIGINS || 'http://localhost:3000')
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);

// Where the web app lives. Links in emails start with this.
export const APP_URL = (process.env.APP_URL || CORS_ORIGINS[0] || 'http://localhost:3000').replace(/\/$/, '');

// Optional. Any mail service that speaks SMTP. Without both, "Forgot password?" is not offered.
export const SMTP_URL = process.env.SMTP_URL || '';
export const MAIL_FROM = process.env.MAIL_FROM || '';
// Optional. Gets a short email when somebody is reported.
export const REPORTS_EMAIL = process.env.REPORTS_EMAIL || '';
