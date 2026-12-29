"use client";
import React, { useEffect, useRef, useState } from 'react';

/** The user's own camera, shown only to them. Nothing is recorded or sent. */
export function SelfView({ className, offClassName }) {
  const videoRef = useRef(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let stream;
    let gone = false;
    (navigator.mediaDevices?.getUserMedia({ video: true }) ?? Promise.reject(new Error('no camera'))).then((s) => {
      // Closed before the camera was ready: turn it off again at once.
      if (gone) { s.getTracks().forEach((t) => t.stop()); return; }
      stream = s;
      if (videoRef.current) videoRef.current.srcObject = s;
    }).catch(() => { if (!gone) setFailed(true); });
    return () => { gone = true; stream?.getTracks().forEach((t) => t.stop()); };
  }, []);
  if (failed) return <p className={offClassName} role="status">Your camera isn’t available.</p>;
  return <video className={className} ref={videoRef} autoPlay playsInline muted aria-label="Your camera preview" />;
}
