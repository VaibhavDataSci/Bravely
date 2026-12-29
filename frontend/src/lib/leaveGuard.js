// A coding round is lost when its page is left, so the round asks first. One page at a time can hold the guard.
let ask = null;

/** `onLeave(go)` is called instead of leaving. It runs `go` when the person really wants to go. Returns the release. */
export function guardLeaving(onLeave) {
  ask = onLeave;
  return () => { if (ask === onLeave) ask = null; };
}

/** Runs `go` now, or hands it to the page that wants to ask first. */
export function leaveBy(go) {
  if (ask) ask(go);
  else go();
}

/** For links in the menu: holds the click back while a page wants to ask. New tabs are left alone. `go` is null for the page that is already open. */
export function guardClick(e, go) {
  if (!ask || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  e.preventDefault();
  if (go) ask(go);
}
