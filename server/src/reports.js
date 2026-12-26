// Reads and settles reports about people. Usage:
//   npm run reports                  the open ones
//   npm run reports -- pause 12      the person in report 12 can no longer meet strangers
//   npm run reports -- dismiss 12    nothing wrong: closes every open report about them
//   npm run reports -- allow 12      lets them meet strangers again
import { closePool, query } from './config/db.js';
import { REASONS } from './modules/peers/reports.js';

const [action, id] = process.argv.slice(2);

async function list() {
  const { rows } = await query(
    `SELECT r.id, r."createdAt", r.reason, r.note, u.name, u.email, u."strangersOff",
            (SELECT count(DISTINCT x.reporter)::int FROM people_reports x WHERE x.reported = r.reported) AS people
       FROM people_reports r JOIN users u ON u.id = r.reported WHERE r.outcome IS NULL ORDER BY people DESC, r.reported, r.id`);
  if (!rows.length) return console.log('No open reports.');
  for (const r of rows) {
    console.log(`\n${r.id}  ${REASONS[r.reason] ?? r.reason}  ${r.createdAt.toISOString().slice(0, 16).replace('T', ' ')} UTC`);
    console.log(`    About ${r.name.replace(/\p{C}/gu, ' ')} <${r.email}>, reported by ${r.people} ${r.people === 1 ? 'person' : 'people'} in all${r.strangersOff ? ', already paused' : ''}`);
    if (r.note) console.log(`    "${r.note}"`);
  }
  return console.log('\nThen: npm run reports -- pause <number>, or dismiss <number>');
}

async function settle(outcome) {
  const { rows: [found] } = await query('SELECT reported FROM people_reports WHERE id = $1', [id]);
  if (!found) throw new Error(`There is no report ${id}.`);
  await query('UPDATE users SET "strangersOff" = $2 WHERE id = $1', [found.reported, outcome === 'paused']);
  await query('UPDATE people_reports SET outcome = $2 WHERE reported = $1 AND outcome IS NULL', [found.reported, outcome]);
  console.log(outcome === 'paused' ? 'Paused. They can no longer meet strangers.' : 'Done. They can meet strangers.');
}

try {
  const settled = { pause: 'paused', dismiss: 'dismissed', allow: 'dismissed' }[action];
  if (!action) await list();
  else if (settled && /^\d+$/.test(id ?? '')) await settle(settled);
  else throw new Error('Use: npm run reports, or npm run reports -- pause|dismiss|allow <number>');
} catch (err) {
  console.error(err.message);
  process.exitCode = 1;
} finally {
  await closePool();
}
