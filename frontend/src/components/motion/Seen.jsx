"use client";
import React, { useEffect, useRef, useState } from 'react';

/** Holds the motion inside it until it scrolls into view. Everything is shown at once where that cannot be known. */
export function Seen({ as: Tag = 'div', children, ...rest }) {
  const ref = useRef(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') { const t = setTimeout(() => setSeen(true), 0); return () => clearTimeout(t); }
    const watch = new IntersectionObserver(([e]) => { if (e.isIntersecting) { setSeen(true); watch.disconnect(); } }, { rootMargin: '0px 0px -8% 0px' });
    watch.observe(ref.current);
    return () => watch.disconnect();
  }, []);
  return <Tag ref={ref} data-seen={seen} {...rest}>{children}</Tag>;
}
