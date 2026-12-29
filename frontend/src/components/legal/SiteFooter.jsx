import React from 'react';
import Link from 'next/link';
import styles from './legal.module.css';

/** The last line of every page that can be read without an account. */
export function SiteFooter() {
  return (
    <footer className={styles.footer}>
      <span>Bravely</span>
      <nav aria-label="About Bravely">
        <Link href="/privacy">Privacy</Link>
        <Link href="/terms">Terms</Link>
        <Link href="/contact">Contact</Link>
      </nav>
    </footer>
  );
}
