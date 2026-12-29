import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { Scene } from '@/components/Scene';

export const metadata = { title: 'Page not found' };

export default function NotFound() {
  return (
    <main>
      <Scene room="own0" full>
        <h1 className="bv-scene-title">This page isn&apos;t here</h1>
        <p className="bv-scene-sub">The link may be old or the page may have moved.</p>
        <div className="bv-scene-actions"><Link href="/" className="bv-btn bv-btn--primary">Back to Bravely <ArrowRight size={18} aria-hidden="true" /></Link></div>
      </Scene>
    </main>
  );
}
