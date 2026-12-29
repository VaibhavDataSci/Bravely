import React from 'react';

// Next.js brings its own React, which has this. Where it is missing (unit tests), the page simply changes.
const ViewTransition = React['ViewTransition'] ?? React.Fragment;
const known = ViewTransition !== React.Fragment;

/** One page leaving and the next arriving. The menu beside them stays still. */
export function Turn({ children }) {
  return <ViewTransition {...(known && { enter: 'page', exit: 'leaving', default: 'none' })}>{children}</ViewTransition>;
}

/** A picture of a room. The same room on the next page grows out of it, so a link feels like walking in. */
export function Place({ room, children }) {
  return <ViewTransition {...(known && { name: `place-${room}`, share: 'room', default: 'none' })}>{children}</ViewTransition>;
}
