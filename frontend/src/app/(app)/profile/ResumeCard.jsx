"use client";
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { FileText, Trash2, Upload } from 'lucide-react';
import { ApiError } from '@/lib/api';
import { deleteResume, getResume, RESUME_ACCEPT, resumeFileError, skillLabel, uploadResume } from '@/lib/resume';
import styles from './Profile.module.css';

const messageFor = (err, fallback) => (err instanceof ApiError ? err.message : fallback);

export default function ResumeCard() {
  const inputRef = useRef(null);
  // status: loading | ready | failed
  const [state, setState] = useState({ status: 'loading', resume: null });
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [confirming, setConfirming] = useState(false);
  const [over, setOver] = useState(false);

  const load = useCallback(() => getResume()
    .then((resume) => setState({ status: 'ready', resume }))
    .catch(() => setState({ status: 'failed', resume: null })), []);
  useEffect(() => { load(); }, [load]);

  const upload = async (file) => {
    if (!file || busy) return;
    const invalid = resumeFileError(file);
    setError(invalid);
    setConfirming(false);
    if (invalid) return;
    setBusy('upload');
    try {
      setState({ status: 'ready', resume: await uploadResume(file, { save: true }) });
    } catch (err) {
      setError(messageFor(err, 'Could not upload your resume.'));
    }
    setBusy('');
  };

  const remove = async () => {
    setBusy('delete');
    setError('');
    try {
      await deleteResume();
      setState({ status: 'ready', resume: null });
      setConfirming(false);
    } catch (err) {
      setError(messageFor(err, 'Could not delete your resume.'));
    }
    setBusy('');
  };

  const choose = () => inputRef.current?.click();
  const { status, resume } = state;
  const added = resume?.updatedAt ? new Date(resume.updatedAt).toLocaleDateString(undefined, { dateStyle: 'medium' }) : null;

  return (
    <section className="bv-card" aria-labelledby="resume-h">
      <div className={styles.resumeHead}>
        <h2 id="resume-h" className="bv-h2">Resume</h2>
        <span className="bv-caption">You can turn it off for any interview.</span>
      </div>

      {status === 'loading' && <div className="bv-skel" style={{ height: 160 }} aria-busy="true" aria-label="Loading your resume" />}

      {status === 'failed' && (
        <div className={styles.fileActions} role="alert">
          <p className="bv-alert bv-alert--error">Could not load your resume.</p>
          <button type="button" className="bv-btn bv-btn--secondary" onClick={() => { setState({ status: 'loading', resume: null }); load(); }}>Try again</button>
        </div>
      )}

      {status === 'ready' && !resume && (
        <button type="button" className={styles.drop} data-over={over} disabled={Boolean(busy)} onClick={choose}
          aria-describedby={error ? 'resume-err' : undefined}
          onDragOver={(e) => { e.preventDefault(); setOver(true); }}
          onDragLeave={() => setOver(false)}
          onDrop={(e) => { e.preventDefault(); setOver(false); upload(e.dataTransfer.files?.[0]); }}>
          <span className="bv-icon-tile" aria-hidden="true"><Upload size={20} /></span>
          <strong>{busy ? 'Reading your resume…' : 'Add your resume'}</strong>
          <span>PDF, Word or TXT, up to 5 MB</span>
        </button>
      )}

      {status === 'ready' && resume && (
        <>
          <div className={styles.file}>
            <span className="bv-icon-tile" aria-hidden="true"><FileText size={20} /></span>
            <div className={styles.fileMeta}>
              <strong>{resume.filename}</strong>
              <span className="bv-caption">{busy === 'upload' ? 'Reading your resume…' : added ? `Added ${added}` : 'Saved'}</span>
            </div>
            <div className={styles.fileActions}>
              {confirming ? (
                <>
                  <button type="button" className="bv-btn bv-btn--danger" disabled={Boolean(busy)} onClick={remove}>{busy === 'delete' ? 'Deleting…' : 'Delete resume'}</button>
                  <button type="button" className="bv-btn bv-btn--ghost" onClick={() => setConfirming(false)}>Keep</button>
                </>
              ) : (
                <>
                  <button type="button" className="bv-btn bv-btn--secondary" disabled={Boolean(busy)} onClick={choose}><Upload size={16} aria-hidden="true" /> Replace</button>
                  <button type="button" className="bv-btn bv-btn--ghost" disabled={Boolean(busy)} onClick={() => setConfirming(true)}><Trash2 size={16} aria-hidden="true" /> Delete</button>
                </>
              )}
            </div>
          </div>
          {resume.skills.length > 0 ? (
            <ul className={styles.skills} aria-label="Skills found in your resume">
              {resume.skills.map((skill) => <li key={skill}>{skillLabel(skill)}</li>)}
            </ul>
          ) : (
            <p className={`bv-caption ${styles.resumeError}`}>No skills from our list were found in this file.</p>
          )}
        </>
      )}

      <input ref={inputRef} type="file" accept={RESUME_ACCEPT} hidden aria-label="Resume file"
        onChange={(e) => { const file = e.target.files?.[0]; e.target.value = ''; upload(file); }} />
      {error && <p id="resume-err" className={`bv-field-error ${styles.resumeError}`} role="alert">{error}</p>}
    </section>
  );
}
