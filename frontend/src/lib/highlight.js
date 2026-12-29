// Splits code into coloured pieces. Small on purpose: comments, strings, numbers, keywords and calls.
const WORDS = new Set(('abstract and as async await bool break case catch char class const continue def default defer del do double elif else elsif end enum except export extends extern False false final finally float fn for foreach from fun func function global go goto if impl implements import in instanceof int interface is lambda let long loop match module mut namespace new nil None not null nullptr object of or override package pass private protected pub public raise range return self static string struct super switch template this throw throws trait True true try type typeof undefined unless until use using val var virtual void when where while with yield '
  + 'SELECT FROM WHERE JOIN LEFT RIGHT INNER OUTER ON GROUP BY ORDER HAVING LIMIT INSERT INTO VALUES UPDATE SET DELETE CREATE TABLE AND OR NOT NULL AS DISTINCT').split(' '));
const HASH = new Set(['python', 'ruby', 'r', 'php']);

export function pieces(code, lang) {
  const line = lang === 'sql' ? '--' : HASH.has(lang) ? '#' : '\\/\\/';
  const re = new RegExp(`(${line}.*|\\/\\*[\\s\\S]*?(?:\\*\\/|$))|("(?:\\\\.|[^"\\\\\\n])*"?|'(?:\\\\.|[^'\\\\\\n])*'?|\`(?:\\\\.|[^\`\\\\])*\`?)|(\\b\\d[\\w.]*)|([A-Za-z_$][\\w$]*)`, 'g');
  const out = [];
  let at = 0;
  for (const m of code.matchAll(re)) {
    const kind = m[1] ? 'note' : m[2] ? 'text' : m[3] ? 'number' : WORDS.has(m[4]) ? 'word' : code[m.index + m[0].length] === '(' ? 'call' : null;
    if (!kind) continue;
    if (m.index > at) out.push([null, code.slice(at, m.index)]);
    out.push([kind, m[0]]);
    at = m.index + m[0].length;
  }
  if (at < code.length) out.push([null, code.slice(at)]);
  return out;
}
