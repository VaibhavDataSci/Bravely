import * as db from '../../config/db.js';
import { MAX_RESUME_BYTES, ResumeError, findSkills, readResume } from './resume.js';

const uploadLimit = { config: { rateLimit: { max: 5, timeWindow: '1 minute' } } };

const UPLOAD_ERRORS = {
  FST_REQ_FILE_TOO_LARGE: [413, 'file_too_large', 'The file is larger than 5 MB'],
  FST_FILES_LIMIT: [400, 'one_file_only', 'Upload one file at a time'],
  FST_INVALID_MULTIPART_CONTENT_TYPE: [400, 'no_file', 'Choose a PDF, Word or TXT file'],
};

async function uploadedFile(request) {
  let file = null;
  for await (const part of request.parts({ limits: { fileSize: MAX_RESUME_BYTES, files: 1, fields: 5 } })) {
    if (part.type === 'file') file = { filename: part.filename, buffer: await part.toBuffer() };
  }
  return file;
}

// The name is only shown back to its owner; paths and control characters are dropped.
const cleanName = (name) => String(name ?? '').split(/[\\/]/).pop().replace(/\p{Cc}/gu, '').trim().slice(0, 200) || 'resume';

export default async function (fastify, opts) {
  fastify.addHook('onRequest', fastify.authenticate);

  fastify.get('/resume', async (request) => {
    const { rows: [resume] } = await db.query('SELECT filename, skills, "updatedAt" FROM resumes WHERE "userId" = $1', [request.user.id]);
    return { resume: resume ?? null };
  });

  fastify.post('/resume', {
    ...uploadLimit,
    schema: { querystring: { type: 'object', properties: { save: { type: 'boolean', default: true } } } },
  }, async (request, reply) => {
    try {
      const file = await uploadedFile(request);
      if (!file) throw new ResumeError(400, 'no_file', 'Choose a PDF, Word or TXT file');
      const filename = cleanName(file.filename);
      const text = await readResume(file.buffer, filename);
      const skills = findSkills(text);
      if (!request.query.save) return { resume: { filename, skills, updatedAt: null } };

      const { rows: [resume] } = await db.query(
        `INSERT INTO resumes ("userId", filename, text, skills) VALUES ($1, $2, $3, $4)
         ON CONFLICT ("userId") DO UPDATE SET filename = $2, text = $3, skills = $4, "updatedAt" = now()
         RETURNING filename, skills, "updatedAt"`,
        [request.user.id, filename, text, JSON.stringify(skills)]
      );
      return { resume };
    } catch (err) {
      if (err instanceof ResumeError) return reply.code(err.status).send({ error: err.message, code: err.code });
      const known = UPLOAD_ERRORS[err.code];
      if (known) return reply.code(known[0]).send({ error: known[2], code: known[1] });
      // The account was deleted while its token was still valid.
      if (err.code === '23503') return reply.code(401).send({ error: 'Account not found', code: 'unauthenticated' });
      throw err;
    }
  });

  fastify.delete('/resume', async (request) => {
    await db.query('DELETE FROM resumes WHERE "userId" = $1', [request.user.id]);
    return { ok: true };
  });
};
