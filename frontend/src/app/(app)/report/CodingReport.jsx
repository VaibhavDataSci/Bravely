import Link from 'next/link';
import { useRouter } from 'next/navigation';
import React from 'react';
import { ArrowLeft, ArrowRight, Download, RotateCcw } from 'lucide-react';
import { Scene } from '@/components/Scene';
import { CountUp } from '@/components/motion/CountUp';
import { codeLines, inWords, LANGUAGE_NAMES, lineOf, nextStep, RETRY_KEY } from '@/lib/codingReport';
import { PROBLEMS } from '../solo-session/codingProblems';
import { DeleteReport } from './DeleteReport';
import { Fact, spokenTime } from './Fact';
import styles from './Report.module.css';

const find = (id) => PROBLEMS.find((p) => p.id === id);
const titleOf = (id) => find(id)?.title ?? 'Problem';

/** The answer as it was sent in, with the line that broke underlined. */
function Code({ code, lang, bad, label }) {
  return (
    <pre className={styles.code} tabIndex={0} role="group" aria-label={label}>
      <code>
        {codeLines(code, lang).map(({ indent, parts }, i) => (
          <span key={i} className={styles.line} data-bad={bad.has(i + 1) || undefined}>
            <span>{indent}<span>{parts.map(([kind, text], j) => (kind ? <span key={j} data-kind={kind}>{text}</span> : text))}</span>{'\n'}</span>
          </span>
        ))}
      </code>
    </pre>
  );
}

function Answer({ result }) {
  const { problemId, lang, code, passed, total, hints } = result;
  const problem = find(problemId);
  const tests = problem?.testCases ?? [];
  const blank = Boolean(code) && code.trim() === problem?.starterCode[lang]?.trim();
  const all = blank ? [] : (result.misses ?? []).filter((m) => tests[m.i]);
  // The same crash on every test is one problem, so it is said once.
  const crash = all.length > 1 && all[0].error && all.every((m) => m.error === all[0].error) ? all[0].error : '';
  const misses = crash ? [] : all;
  const error = result.error || crash;
  const bad = new Set([error, ...misses.map((m) => m.error)].map(lineOf).filter(Boolean));
  const title = titleOf(problemId);
  return (
    <div className={styles.solution}>
      <h3>{title}</h3>
      <p className={styles.result} data-solved={passed === total}>
        <b>{passed === total ? 'Solved' : blank ? 'Left blank' : `${passed} of ${total} tests`}</b>, {LANGUAGE_NAMES[lang] ?? lang}, {hints ? `${hints} ${hints === 1 ? 'hint' : 'hints'}` : 'no hints'}
      </p>
      {code && !blank && <Code code={code} lang={lang} bad={bad} label={`Your answer to ${title}`} />}
      {error && <p className={styles.broke}>{error}</p>}
      {misses.length > 0 && (
        <ul className={styles.misses}>
          {misses.map((m) => (
            <li key={m.i}>
              <code>{tests[m.i].input}</code>
              <dl>
                <div><dt>Expected</dt><dd>{inWords(tests[m.i].expected, lang)}</dd></div>
                <div><dt>{m.error ? 'Stopped with' : 'You returned'}</dt><dd className={styles.off}>{m.error ?? m.got ?? 'nothing'}</dd></div>
              </dl>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** One saved coding round, laid out like the interview report. */
export function CodingReport({ round }) {
  const router = useRouter();
  const { problems, solved, total } = round;
  const next = nextStep(problems, titleOf);
  const sum = (key) => problems.reduce((n, p) => n + p[key], 0);
  const languages = [...new Set(problems.map((p) => LANGUAGE_NAMES[p.lang] ?? p.lang))];
  const again = () => {
    const { problemId, lang, code } = next.retry;
    try { sessionStorage.setItem(RETRY_KEY, JSON.stringify({ problemId, lang, code })); } catch { /* the coding page then asks for a new round */ }
    router.push('/coding?again=1');
  };

  return (
    <>
      <Scene room="desk" short>
        <Link href="/dashboard" className="bv-btn bv-btn--ghost bv-back"><ArrowLeft size={16} aria-hidden="true" /> Dashboard</Link>
        <h1 className="bv-scene-title">Coding round</h1>
        <div className={styles.meta}>
          <span>{new Date(round.createdAt).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}</span>
          {round.xp > 0 && <span>+{round.xp} XP</span>}
        </div>
        <div className="bv-scene-actions">
          <Link href="/solo-select" className="bv-btn bv-btn--primary"><RotateCcw size={18} aria-hidden="true" /> New round</Link>
          <button type="button" className="bv-btn bv-btn--secondary" onClick={() => window.print()}><Download size={18} aria-hidden="true" /> Save as PDF</button>
        </div>
      </Scene>
      <div className="bv-page">
        <article className={styles.sheet}>
          <section className={styles.score} aria-label="Result">
            <b><CountUp value={solved} ms={700} delay={180} /></b>
            <p>of {total} {total === 1 ? 'problem' : 'problems'} solved</p>
          </section>

          <div className={styles.words}>
            <section className={styles.next}>
              <h2>Do this next</h2>
              <p>{next.text}</p>
              {next.retry && <button type="button" className={`bv-btn bv-btn--secondary bv-noprint ${styles.again}`} onClick={again}>{next.retry.code ? 'Open my code' : 'Try it again'} <ArrowRight size={18} aria-hidden="true" /></button>}
            </section>
            <section className={styles.answers}>
              <h2>What you wrote</h2>
              {!problems.some((p) => p.code) && <p className={styles.notKept}>The code from this round was not kept.</p>}
              {problems.map((p) => <Answer key={p.problemId} result={p} />)}
            </section>
          </div>

          <section className={styles.facts} aria-label="Measurements">
            <dl>
              <Fact name="Tests passed" value={`${sum('passed')} of ${sum('total')}`} />
              <Fact name="Hints" value={sum('hints') || 'None'} />
              <Fact name="Time" value={spokenTime(round.durationSec)} />
              <Fact name={languages.length > 1 ? 'Languages' : 'Language'} value={languages.join(', ')} />
            </dl>
          </section>
        </article>
        <p className={styles.notice}>Python and JavaScript run in your browser, so these results are your own record. They are not a hiring assessment.</p>
        <DeleteReport path={`/api/coding/rounds/${encodeURIComponent(round.id)}`} what="round" gone="Your code and results are deleted for good." />
      </div>
    </>
  );
}
