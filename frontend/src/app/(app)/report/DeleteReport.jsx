import { useRouter } from 'next/navigation';
import React, { useState } from 'react';
import { Trash2 } from 'lucide-react';
import { api, ApiError } from '@/lib/api';
import styles from './Report.module.css';

/** Asks once, then deletes one saved session or coding round. */
export function DeleteReport({ path, what, gone }) {
  const router = useRouter();
  const [state, setState] = useState({ asking: false, busy: false, error: '' });
  const remove = async () => {
    setState({ asking: true, busy: true, error: '' });
    try {
      await api(path, { method: 'DELETE' });
      router.push('/dashboard');
    } catch (err) { setState({ asking: true, busy: false, error: err instanceof ApiError ? err.message : 'Could not delete it. Please try again.' }); }
  };
  return (
    <div className={`${styles.remove} bv-noprint`}>
      {!state.asking ? (
        <button type="button" className="bv-btn bv-btn--ghost" onClick={() => setState({ asking: true, busy: false, error: '' })}><Trash2 size={16} aria-hidden="true" /> Delete this {what}</button>
      ) : (
        <>
          <p role="alert">{state.error || `${gone} Your XP and streak stay.`}</p>
          <button type="button" className="bv-btn bv-btn--danger" onClick={remove} disabled={state.busy}>{state.busy ? 'Deleting…' : 'Delete it'}</button>
          <button type="button" className="bv-btn bv-btn--ghost" onClick={() => setState({ asking: false, busy: false, error: '' })}>Keep it</button>
        </>
      )}
    </div>
  );
}
