import React from 'react';
import Link from 'next/link';
import { SignInLink } from '@/components/landing/LandingCta';
import { SiteFooter } from './SiteFooter';
import styles from './legal.module.css';

/** One long sheet of plain text. sections: [{ id, title, body }]. */
export function LegalPage({ title, lead, changed, glance, sections }) {
  return (
    <div className={styles.page} data-scroller>
      <a className="bv-skip" href="#text">Skip to content</a>
      <header className={styles.top}>
        <Link href="/" className={styles.brand}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand/bravely-mark.png" alt="" width={30} height={30} /> Bravely
        </Link>
        <SignInLink />
      </header>
      <main id="text" className={styles.main}>
        <div className={styles.head}>
          <h1>{title}</h1>
          <p>{lead}</p>
        </div>
        <article className={styles.sheet} data-short={sections.length < 4}>
          {sections.length > 3 && (
            <nav className={styles.toc} aria-label="On this page">
              <ul>{sections.map((s) => <li key={s.id}><a href={`#${s.id}`}>{s.title}</a></li>)}</ul>
            </nav>
          )}
          <div className={styles.text}>
            {glance}
            {sections.map((s) => <section key={s.id} id={s.id} aria-labelledby={`${s.id}-h`}><h2 id={`${s.id}-h`}>{s.title}</h2>{s.body}</section>)}
            {changed && <p className={styles.changed}>Last changed {changed}</p>}
          </div>
        </article>
      </main>
      <SiteFooter />
    </div>
  );
}
