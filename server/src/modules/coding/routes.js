import { findProblem } from './problems.js';
import { RunnerUnavailableError, runCode, runtimes } from './runner.js';

const MAX_CODE_BYTES = 50 * 1024;
const unknownProblem = { error: 'We do not know that problem.', code: 'unknown_problem' };

export default async function (fastify, opts) {
  fastify.addHook('onRequest', fastify.authenticate);

  // Which languages the sandbox can run right now. The browser runs Python and JavaScript itself.
  fastify.get('/languages', async () => {
    const found = await runtimes();
    return { server: ['java', 'cpp'].filter((lang) => found[lang]) };
  });

  fastify.post('/run', {
    config: { rateLimit: { max: 15, timeWindow: '1 minute' } },
    schema: {
      body: {
        type: 'object',
        required: ['problemId', 'lang', 'code'],
        properties: {
          problemId: { type: 'string', maxLength: 60 },
          lang: { type: 'string', enum: ['java', 'cpp'] },
          code: { type: 'string', maxLength: MAX_CODE_BYTES },
        },
      },
    },
  }, async (request, reply) => {
    const { problemId, lang, code } = request.body;
    if (Buffer.byteLength(code) > MAX_CODE_BYTES) return reply.code(400).send({ error: 'Your code is too long.', code: 'code_too_long' });
    const problem = findProblem(problemId);
    if (!problem) return reply.code(400).send(unknownProblem);
    try {
      return await runCode(problem, lang, code);
    } catch (err) {
      if (!(err instanceof RunnerUnavailableError)) throw err;
      request.log.warn({ err }, 'code runner unavailable');
      return reply.code(503).send({ error: 'Java and C++ cannot run right now. Please try again later.', code: 'runner_unavailable' });
    }
  });
};
