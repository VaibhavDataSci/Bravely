import * as db from '../../config/db.js';
import { dayKey, zoneOf } from '../sessions/days.js';

export default async function dailyRoutes(fastify) {
  fastify.addHook('onRequest', fastify.authenticate);

  // How long the person has practised today, on their own clock, for the daily goal they picked in setup.
  fastify.get('/today', async (request) => {
    const { rows } = await db.query(
      `SELECT "durationSec" AS sec, "createdAt" FROM sessions WHERE "userId" = $1 AND "createdAt" > now() - interval '2 days'
       UNION ALL SELECT "durationSec", "createdAt" FROM coding_rounds WHERE "userId" = $1 AND "createdAt" > now() - interval '2 days'
       UNION ALL SELECT (measures->>'sec')::real, "createdAt" FROM answer_lines WHERE "userId" = $1 AND "createdAt" > now() - interval '2 days'`, [request.user.id]);
    const zone = zoneOf(request);
    const today = dayKey(new Date(), zone);
    return { seconds: Math.round(rows.filter((r) => dayKey(r.createdAt, zone) === today).reduce((sum, r) => sum + (r.sec || 0), 0)) };
  });
}
