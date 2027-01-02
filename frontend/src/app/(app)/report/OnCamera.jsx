import React from 'react';
import { AWAY, UNSEEN, joined, onScreen, strip } from '@/lib/look';
import { HEAD, SHOULDERS } from '@/components/practice/figure';
import { spokenTime } from './Fact';
import styles from './Report.module.css';

const ORDER = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth'];
// From here on, looking away or leaning is the thing to say first.
const AWAY_A_LOT = 25, LEANED_A_LOT = 10;

/** One row for each part of a long interview, or for each answer of a short one. */
function rowsOf(report, questions) {
  if (report.sections) {
    let from = 0;
    return report.sections.map((s) => { const own = report.camera.slice(from, from + s.answers); from += s.answers; return { name: s.label, said: `in “${s.label}”`, look: joined(own) }; });
  }
  return report.camera.map((look, i) => ({ name: questions[i] || `Answer ${i + 1}`, said: report.camera.length > 1 && ORDER[i] ? `in the ${ORDER[i]} answer` : '', look }));
}

/** Where somebody looked, how they sat and how often they smiled. It says what was seen and nothing about feelings. */
export function OnCamera({ report, questions }) {
  const rows = rowsOf(report, questions).filter((r) => r.look).map((r) => ({ ...r, percent: onScreen(r.look) })).filter((r) => r.percent != null);
  if (!rows.length) return null;
  const all = joined(rows.map((r) => r.look));
  const least = [...rows].sort((a, b) => a.percent - b.percent)[0];
  const side = all.left > all.right ? 'left' : 'right';
  const leaned = Math.round(all[side]);
  const words = 100 - least.percent >= AWAY_A_LOT ? `You looked away ${rows.length > 1 ? 'most ' : ''}${least.said}`.trim()
    : leaned >= LEANED_A_LOT ? 'You looked at the screen, but leaned' : 'You kept your eyes on the screen';

  return (
    <section className={styles.camera}>
      <h2>On camera, not part of your score</h2>
      <div>
        <div>
          <p>{words}</p>
          <dl>
            {rows.map((r, i) => (
              <div key={i}>
                <dt>{r.name}</dt>
                <dd>{r.percent}%{i === 0 && ' on the screen'}</dd>
                <dd aria-hidden="true" className={styles.strip}>
                  {strip(r.look.runs, 36).map(([sec, state], k) => <i key={k} style={{ flexGrow: sec, '--i': k }} data-state={state === AWAY ? 'away' : state === UNSEEN ? 'unseen' : 'on'} />)}
                </dd>
              </div>
            ))}
          </dl>
        </div>
        <figure data-lean={leaned >= 3 ? side : 'none'}>
          <svg viewBox="0 0 200 176" aria-hidden="true"><g><path d={HEAD} /><path d={SHOULDERS} /></g><g><path d={HEAD} /><path d={SHOULDERS} /></g></svg>
          <figcaption>
            <b>{leaned >= 3 ? `You leaned to your ${side}` : 'You sat straight'}</b>
            <span>{leaned >= 3 && `for ${spokenTime(leaned)}. `}{all.smiles ? all.smiles === 1 ? 'Smiled once.' : `Smiled ${all.smiles} times.` : 'No smile seen.'}</span>
          </figcaption>
        </figure>
      </div>
    </section>
  );
}
