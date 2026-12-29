import fastify from 'fastify';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import jwt from '@fastify/jwt';
import multipart from '@fastify/multipart';
import { randomUUID } from 'node:crypto';
import { JWT_SECRET, CORS_ORIGINS, LOG_LEVEL, TRUST_PROXY, NODE_ENV, POSTGRES_URL } from './config/env.js';
import { query } from './config/db.js';
import { stillSignedIn } from './modules/auth/account.js';

import authRoutes from './modules/auth/routes.js';
import profileRoutes from './modules/profile/routes.js';
import dashboardRoutes from './modules/dashboard/routes.js';
import interviewRoutes from './modules/interview/routes.js';
import codingRoutes from './modules/coding/routes.js';
import peersRoutes from './modules/peers/routes.js';
import roomsRoutes from './modules/rooms/routes.js';
import dailyRoutes from './modules/daily/routes.js';
import reportsRoutes from './modules/reports/routes.js';
import settingsRoutes from './modules/settings/routes.js';
import aiRoutes from './modules/ai/routes.js';
import voiceRoutes from './modules/voice/routes.js';
import sessionRoutes from './modules/sessions/routes.js';
import playRoutes from './modules/play/routes.js';
import friendRoutes from './modules/friends/routes.js';
import duelRoutes from './modules/duels/routes.js';

export default async function buildApp(options = {}) {
  const app = fastify({
    // Secrets never reach the logs.
    logger: options.logger ?? {
      level: LOG_LEVEL,
      redact: ['req.headers.authorization', 'req.headers.cookie', 'res.headers["set-cookie"]'],
    },
    trustProxy: TRUST_PROXY,
    requestIdHeader: 'x-request-id',
    genReqId: () => randomUUID(),
    bodyLimit: 1024 * 1024,
  });

  // Every response carries the request id so a user report can be matched to a log line.
  app.addHook('onSend', async (request, reply) => { reply.header('x-request-id', request.id); });

  // One error shape for the whole API. Server errors are logged in full but never leak details.
  app.setErrorHandler((err, request, reply) => {
    const status = err.statusCode && err.statusCode >= 400 ? err.statusCode : 500;
    if (status >= 500) {
      request.log.error({ err }, 'request failed');
      return reply.code(500).send({
        error: 'Something went wrong on our side. Please try again.',
        code: 'internal_error',
        requestId: request.id,
      });
    }
    // What the validator writes ("params/id must match format") is for developers, so it goes in `detail`.
    if (err.validation) {
      return err.validationContext === 'params'
        ? reply.code(404).send({ error: "We couldn't find that. The link may be old.", code: 'not_found', detail: err.message })
        : reply.code(status).send({ error: 'Something here is not filled in right. Check it and try again.', code: 'validation_error', detail: err.message });
    }
    const code = status === 429 ? 'rate_limited' : err.code || 'bad_request';
    return reply.code(status).send({ error: err.message, code });
  });
  app.setNotFoundHandler((request, reply) => reply.code(404).send({ error: 'Not found', code: 'not_found' }));

  await app.register(helmet);
  await app.register(cors, {
    origin: CORS_ORIGINS,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  });
  await app.register(jwt, { secret: JWT_SECRET });
  // A signed-in person is counted by account, so everyone on one college or office network gets their own allowance.
  await app.register(rateLimit, {
    max: 100,
    timeWindow: '1 minute',
    keyGenerator: (request) => {
      const token = request.headers.authorization?.replace(/^Bearer /i, '');
      try { return token ? `user:${app.jwt.verify(token).id}` : request.ip; } catch { return request.ip; }
    },
  });
  await app.register(multipart, { limits: { fileSize: 10 * 1024 * 1024 } });

  // Routes opt in with { onRequest: [fastify.authenticate] }. The frontend logs the
  // user out on any 401 and shows a session-expired message for code "token_expired".
  // False without a database, and in tests that sign tokens for made-up people.
  app.decorate('hasAccounts', Boolean(POSTGRES_URL) && options.checkAccounts !== false);
  app.decorate('authenticate', async (request, reply) => {
    try {
      await request.jwtVerify();
    } catch (err) {
      const expired = err?.code === 'FST_JWT_AUTHORIZATION_TOKEN_EXPIRED';
      return reply.code(401).send({
        error: expired ? 'Your session has expired. Please sign in again.' : 'Authentication required',
        code: expired ? 'token_expired' : 'unauthenticated',
      });
    }
    if (app.hasAccounts && !(await stillSignedIn(request.user))) {
      return reply.code(401).send({ error: 'You have been signed out. Please sign in again.', code: 'token_expired' });
    }
  });

  app.get('/health', async () => ({
    status: 'ok',
    timestamp: new Date().toISOString(),
    uptime: process.uptime(),
  }));

  // Readiness is stricter than liveness: it fails when the database is configured but unreachable,
  // so a load balancer stops sending traffic to an instance that cannot serve it.
  app.get('/ready', async (request, reply) => {
    if (!POSTGRES_URL) return { status: 'ok', database: 'not_configured', env: NODE_ENV };
    try {
      await query('select 1');
      return { status: 'ok', database: 'up' };
    } catch (err) {
      request.log.error({ err }, 'readiness check failed');
      return reply.code(503).send({ status: 'unavailable', database: 'down' });
    }
  });

  app.register(authRoutes, { prefix: '/api/auth' });
  app.register(profileRoutes, { prefix: '/api/profile' });
  app.register(dashboardRoutes, { prefix: '/api/dashboard' });
  app.register(interviewRoutes, { prefix: '/api/interview' });
  app.register(codingRoutes, { prefix: '/api/coding' });
  app.register(peersRoutes, { prefix: '/api/peers' });
  app.register(roomsRoutes, { prefix: '/api/rooms' });
  app.register(dailyRoutes, { prefix: '/api/daily' });
  app.register(reportsRoutes, { prefix: '/api/reports' });
  app.register(settingsRoutes, { prefix: '/api/settings' });
  app.register(aiRoutes, { prefix: '/api/ai' });
  app.register(voiceRoutes, { prefix: '/api/voice' });
  app.register(sessionRoutes, { prefix: '/api/sessions' });
  app.register(playRoutes, { prefix: '/api/play' });
  app.register(friendRoutes, { prefix: '/api/friends' });
  app.register(duelRoutes, { prefix: '/api/duels' });

  return app;
}
