import { Server } from 'socket.io';
import buildApp from './app.js';
import registerSocketHandlers, { authenticateSocket } from './socket/index.js';
import { closePool } from './config/db.js';
import { stillSignedIn } from './modules/auth/account.js';
import { PORT, CORS_ORIGINS, POSTGRES_URL } from './config/env.js';

async function start() {
  const app = await buildApp();
  await app.ready();

  const io = new Server(app.server, {
    cors: { origin: CORS_ORIGINS, methods: ['GET', 'POST'] },
    maxHttpBufferSize: 1e5, // signalling messages are a few KB
  });
  io.use(authenticateSocket(async (token) => {
    const user = app.jwt.verify(token);
    if (POSTGRES_URL && !(await stillSignedIn(user))) throw new Error('signed out');
    return user;
  }));
  registerSocketHandlers(io);

  await app.listen({ port: PORT, host: '0.0.0.0' });

  // Finish in-flight requests, then release connections. A hard exit follows if that stalls.
  let closing = false;
  const shutdown = async (signal) => {
    if (closing) return;
    closing = true;
    app.log.info({ signal }, 'shutting down');
    const force = setTimeout(() => process.exit(1), 10000);
    force.unref();
    try {
      await io.close();
      await app.close();
      await closePool();
      process.exit(0);
    } catch (err) {
      app.log.error({ err }, 'error during shutdown');
      process.exit(1);
    }
  };
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

start().catch((err) => {
  console.error(err);
  process.exit(1);
});
