import { Worker } from 'node:worker_threads';
import { docxText, isZip } from './docx.js';

export const MAX_RESUME_BYTES = 5 * 1024 * 1024;
const MAX_TEXT_CHARS = 20000;
const MAX_PAGES = 30;
const PARSE_TIMEOUT_MS = 10000;
// Decompressed PDF data sits outside the worker's heap limit, so the growth of the whole process is watched too.
const MAX_MEMORY_GROWTH = 400 * 1024 * 1024;
const MAX_PARSES = 2;
const SUMMARY_CHARS = 900;

export class ResumeError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

const unreadable = (message = 'We could not read this file. Upload another PDF or Word file, or a TXT file.') =>
  new ResumeError(422, 'unreadable_resume', message);

let parsing = 0;

async function pdfText(buffer) {
  if (parsing >= MAX_PARSES) throw new ResumeError(503, 'busy', 'The server is busy. Please try again in a moment.');
  parsing += 1;
  let worker;
  let timer;
  let watch;
  try {
    const startRss = process.memoryUsage.rss();
    worker = new Worker(new URL('./resumeWorker.js', import.meta.url), {
      workerData: { bytes: new Uint8Array(buffer), maxPages: MAX_PAGES, maxChars: MAX_TEXT_CHARS },
      resourceLimits: { maxOldGenerationSizeMb: 128, maxYoungGenerationSizeMb: 32 },
      env: {},
      // Parser warnings about a user's file do not belong in the server log.
      stdout: true,
      stderr: true,
    });
    return await new Promise((resolve, reject) => {
      const fail = () => reject(unreadable());
      timer = setTimeout(fail, PARSE_TIMEOUT_MS);
      watch = setInterval(() => { if (process.memoryUsage.rss() - startRss > MAX_MEMORY_GROWTH) fail(); }, 20);
      worker.once('message', resolve);
      worker.once('error', fail);
      worker.once('exit', fail);
    });
  } finally {
    clearTimeout(timer);
    clearInterval(watch);
    await worker?.terminate();
    parsing -= 1;
  }
}

/** The text of an uploaded PDF, Word file (.docx) or TXT, judged by its content rather than its name. */
export async function readResume(buffer, filename) {
  let text;
  const unsupported = new ResumeError(415, 'unsupported_file', 'Upload a PDF, a Word file (.docx) or a TXT file');
  if (buffer.subarray(0, 5).toString('latin1') === '%PDF-') {
    text = await pdfText(buffer);
  } else if (isZip(buffer)) {
    try { text = docxText(buffer); } catch { throw unreadable(); }
    if (text === null) throw unsupported;
  } else {
    if (!/\.txt$/i.test(filename)) throw unsupported;
    try {
      text = new TextDecoder('utf-8', { fatal: true }).decode(buffer);
    } catch {
      throw unsupported;
    }
  }
  // Postgres cannot store NUL characters.
  text = text.replaceAll('\u0000', '').slice(0, MAX_TEXT_CHARS).trim();
  if (!/[\p{L}\p{N}]/u.test(text)) {
    throw unreadable('There is no text we can read in this file. A scanned PDF is only pictures, so upload one with selectable text, or a TXT file.');
  }
  return text;
}

// A name must not run into other letters, so "Java" does not match inside "JavaScript".
const word = (pattern, flags = 'i') => new RegExp(`(?<![\\p{L}\\p{N}_+#])(?:${pattern})(?![\\p{L}\\p{N}_+#])`, `u${flags}`);
// "R" and "Go" are also ordinary letters and words, so they only count as an item in a list.
const listed = (pattern) => new RegExp(`(?<=(?:^|[,;:|•(/])[ \\t]*)(?:${pattern})(?=[ \\t]*(?:[,;|•)/]|\\.?[ \\t]*$))`, 'mu');

// The lower-case names are the ones the practice setup screen looks for.
const SKILLS = [
  ['javascript', word('javascript')], ['typescript', word('typescript')], ['python', word('python')],
  ['java', word('java')], ['c++', word('c\\+\\+')], ['c#', word('c#')], ['r', listed('R')],
  ['golang', word('golang')], ['golang', listed('Go')], ['rust', word('Rust', '')], ['kotlin', word('kotlin')],
  ['swift', word('Swift', '')], ['php', word('php')], ['ruby', word('ruby')], ['scala', word('scala')],
  ['sql', word('sql')], ['html', word('html5?')], ['css', word('css3?')],
  ['react', word('React(?:\\.?js)?|REACT|[Rr]eact\\.?js', '')], ['next.js', word('next\\.?js')],
  ['node.js', word('node\\.js|nodejs')], ['node.js', word('Node', '')], ['express', word('express\\.?js')], ['express', listed('Express')],
  ['vue', word('vue(?:\\.?js)?')], ['angular', word('angular(?:\\.?js)?')], ['tailwind', word('tailwind(?:css)?')],
  ['django', word('django')], ['flask', word('Flask', '')], ['spring boot', word('spring ?boot')], ['.net', /(?<![\p{L}\p{N}])(?:asp)?\.net(?![\p{L}\p{N}])/iu],
  ['graphql', word('graphql')], ['rest api', word('rest(?:ful)? apis?')],
  ['postgresql', word('postgres(?:ql)?')], ['mysql', word('mysql')], ['mongodb', word('mongo ?db')], ['redis', word('redis')],
  ['kafka', word('kafka')], ['spark', word('(?:apache |py)?Spark|PySpark', '')], ['airflow', word('airflow')], ['etl', word('etl')],
  ['aws', word('aws')], ['aws sagemaker', word('sagemaker')], ['lambda', word('AWS Lambda|Lambda', '')], ['cloudformation', word('cloudformation')],
  ['azure', word('azure')], ['gcp', word('gcp|google cloud')], ['docker', word('docker')], ['kubernetes', word('kubernetes|k8s')],
  ['terraform', word('terraform')], ['ansible', word('ansible')], ['jenkins', word('jenkins')], ['github actions', word('github actions')],
  ['ci/cd', word('ci ?/ ?cd')], ['git', word('git')], ['linux', word('linux')], ['prometheus', word('prometheus')], ['grafana', word('grafana')],
  ['tensorflow', word('tensorflow')], ['pytorch', word('pytorch')], ['scikit-learn', word('scikit[- ]learn|sklearn')],
  ['pandas', word('pandas')], ['numpy', word('numpy')], ['mlops', word('mlops')], ['llm', word('llms?')], ['nlp', word('nlp')],
  ['transformers', word('transformers')], ['statistics', word('statistics')], ['excel', word('Excel|EXCEL', '')],
  ['tableau', word('tableau')], ['power bi', word('power ?bi')],
  ['networking', word('networking')], ['penetration testing', word('penetration testing|pentesting')], ['firewalls', word('firewalls?')], ['siem', word('siem')],
  ['product', word('product (?:management|manager|strategy|roadmap|design)')], ['strategy', word('strategy')], ['analytics', word('analytics')],
  ['roadmap', word('roadmaps?')], ['stakeholder', word('stakeholders?')],
  ['figma', word('figma')], ['sketch', word('Sketch', '')], ['user research', word('user research')], ['prototyping', word('prototyping')],
  ['communication', word('communication')], ['leadership', word('leadership')], ['teamwork', word('teamwork')], ['collaboration', word('collaboration')],
  ['problem solving', word('problem[- ]solving')], ['mentoring', word('mentoring|mentorship')], ['time management', word('time management')],
  ['adaptability', word('adaptability')], ['public speaking', word('public speaking')], ['project management', word('project management')],
  ['negotiation', word('negotiation')], ['critical thinking', word('critical thinking')], ['agile', word('agile')], ['scrum', word('scrum')],
];

export function findSkills(text) {
  return [...new Set(SKILLS.filter(([, pattern]) => pattern.test(text)).map(([name]) => name))];
}

const EMAIL = /[\p{L}\p{N}._%+-]+[ \t]?@[ \t]?[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)+/gu;
const LINK = /(?:https?:\/\/|www\.)\S+|(?:[\p{L}\p{N}-]+\.)+[a-z]{2,}\/\S*/giu;
// Bare domains; the lookahead keeps technology names such as Socket.io and ASP.NET.
const DOMAIN = /\b(?!(?:socket|asp|vb|ado)\.)(?:[a-z0-9-]+\.)+(?:com|org|net|in|io|dev|me|app|ai|co|xyz|tech|site|edu)\b/gi;
const PHONE = /(?<![\p{L}\p{N}])\+?\(?\d(?:[ \t\u00a0().\u2010-\u2015-]{0,3}\d){6,}/gu;
const YEARS = /^(?:19|20)\d\d\W+(?:19|20)\d\d$/;

function withoutContacts(text, name) {
  let out = text.normalize('NFKC');
  // A resume usually opens with its owner's name, which may be spelled differently from the account name.
  const [first = '', ...rest] = out.trimStart().split('\n');
  if (/^[\p{L}.' -]{2,60}$/u.test(first.trim()) && first.trim().split(/\s+/).length <= 5) out = rest.join('\n');

  out = out.replace(EMAIL, ' ').replace(LINK, ' ').replace(DOMAIN, ' ')
    .replace(PHONE, (match) => (YEARS.test(match) ? match : ' '))
    .replace(/(?<!\S)@[\w.-]+/g, ' ');

  for (const part of String(name).normalize('NFKC').split(/[^\p{L}\p{M}]+/u).filter((p) => p.length > 1)) {
    out = out.replace(new RegExp(`(?<!\\p{L})${part}(?!\\p{L})`, 'giu'), ' ');
  }
  return out.replace(/\s+/g, ' ').trim();
}

/** A short, private summary for the interviewer, or null when there is no resume. */
export async function resumeSummary(db, userId) {
  const { rows: [row] } = await db.query(
    'SELECT r.text, r.skills, u.name FROM resumes r JOIN users u ON u.id = r."userId" WHERE r."userId" = $1',
    [userId]
  );
  if (!row) return null;
  const skills = row.skills.length ? `Skills: ${row.skills.join(', ')}.\n` : '';
  return `${skills}From the resume: ${withoutContacts(row.text, row.name)}`.slice(0, SUMMARY_CHARS);
}
