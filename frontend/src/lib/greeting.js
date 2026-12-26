/** A greeting for the hour on the person's own clock. "Good night" is a goodbye, so it waits until today's practice is done. */
export function greetingFor(hour, name, done = false) {
  const first = (name || '').trim().split(/\s+/)[0];
  const to = (words) => (first ? `${words}, ${first}` : words);
  if (hour >= 21 && done) return { text: to('Good night'), icon: 'night' };
  if (hour >= 21 || hour < 4) return { text: 'Hello, night owl', icon: 'night' };
  if (hour < 7) return { text: 'Hello, early bird', icon: 'dawn' };
  if (hour < 12) return { text: to('Good morning'), icon: 'day' };
  if (hour < 17) return { text: to('Good afternoon'), icon: 'day' };
  return { text: to('Good evening'), icon: 'dusk' };
}
