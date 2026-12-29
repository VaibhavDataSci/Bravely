import React from 'react';
import { ArrowDown, ChevronDown } from 'lucide-react';
import { CountUp } from '@/components/motion/CountUp';
import { Seen } from '@/components/motion/Seen';
import { Words } from '@/components/motion/Words';
import HeroPicture from './HeroPicture';
import { SeeHow, StartButton } from './LandingCta';
import { LandingNav } from './LandingNav';
import { SiteFooter } from '@/components/legal/SiteFooter';
import { Rooms } from './Rooms';
import { Walk } from './Walk';
import styles from './landing.module.css';

const SAID = [
  'We had two weeks to choose between a rewrite and a patch.',
  'Um, I listed the risks for both options and asked each engineer for a clear position.',
  'You know, some people wanted the rewrite because the old code was hard to change.',
];

/** One spoken line. Its words arrive at speaking speed once the walk reaches it, and then stay. */
function Spoken({ at, text }) {
  return <p className={styles.cue} data-at={at}>{text.split(' ').map((w, i) => <React.Fragment key={i}>{i > 0 && ' '}<span style={{ '--i': i }}>{w}</span></React.Fragment>)}</p>;
}

function Mark({ i, kind, note, children }) {
  return <><span className={styles.margin} data-kind={kind} style={{ '--i': i }}>{note}</span><mark data-kind={kind} style={{ '--i': i }}>{children}</mark></>;
}

export default function Landing() {
  return (
    <div className={styles.page} data-scroller>
      <a className="bv-skip" href="#report">Skip to an example report</a>
      <LandingNav />
      <main>
        <Walk>
          <HeroPicture />
          <div className={styles.intro}>
            <h1><Words text="Your voice can" delay={80} /> <br /><Words text="take you further." delay={260} /></h1>
            <p className={`${styles.lede} bv-rise`} style={{ '--d': '420ms' }}>Sit down with an AI interviewer and answer out loud. See what you said, which words got in the way, and one thing to fix next.</p>
            <div className={styles.go}><StartButton /><SeeHow /></div>
            <p className={styles.fine}>We turn your voice into text and don’t keep the recording.</p>
            <p className={styles.hint} aria-hidden="true">Scroll to step inside <ArrowDown size={18} /></p>
          </div>
          <section className={styles.talk} aria-label="An example question and answer">
            <div>
              <h2 className={styles.cue} data-at="1">Tell me about a hard technical decision.</h2>
              {SAID.map((line, i) => <Spoken key={line} at={i + 2} text={line} />)}
            </div>
          </section>
        </Walk>

        <Seen as="section" id="report" className={styles.report} aria-labelledby="report-title">
          <div className={styles.words}>
            <p className={styles.small}>Try this next time</p>
            <h2 id="report-title">Add a number. How much was at risk?</h2>
            <div className={styles.answer}>
              <p className={styles.small}>What you said, from an example report</p>
              <p className={styles.asked}>Tell me about a hard technical decision.</p>
              <p className={styles.said}>
                We had two weeks to choose <Mark i={0} kind="good" note="I can picture this">between a rewrite and a patch.</Mark> <Mark i={1} kind="filler" note="Filler word">Um,</Mark> I listed the risks for both options
                and <Mark i={2} kind="good" note="You said what you did">asked each engineer for a clear position.</Mark> <Mark i={3} kind="filler" note="Filler word">You know,</Mark> some people wanted the rewrite because the old code was hard to change.
              </p>
            </div>
          </div>
          <div className={styles.result}>
            <p className={styles.score}><b><CountUp value={89} ms={1300} delay={300} /></b>For the full answer. Likely between 80 and 98.</p>
            <dl>
              <div><dt>Words a minute</dt><dd>129</dd></div>
              <div><dt>Filler words</dt><dd>2</dd></div>
            </dl>
            <details className={styles.how}>
              <summary>How scoring works <ChevronDown size={17} aria-hidden="true" /></summary>
              <p>
                Scores are estimates. Pace, pauses and filler words are measured from your speech. Structure and relevance come from an AI model.
                Accents, background noise and very short answers can make a score less accurate, so Bravely shows a likely range.
                A score needs at least 40 spoken words. Use it to follow your own progress, not as an exam result.
              </p>
            </details>
          </div>
        </Seen>

        <Rooms />
      </main>
      <SiteFooter />
    </div>
  );
}
