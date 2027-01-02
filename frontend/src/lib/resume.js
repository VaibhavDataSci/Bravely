import { api } from '@/lib/api';

export const MAX_RESUME_BYTES = 5 * 1024 * 1024;
export const RESUME_ACCEPT = '.pdf,.docx,.txt,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain';

/** Why this file cannot be uploaded, or '' when it can. The server checks the content again. */
export function resumeFileError(file) {
  if (/\.doc$/i.test(file.name)) return 'This is an old Word file. Save it as .docx or PDF, then try again.';
  if (!/\.(pdf|docx|txt)$/i.test(file.name)) return 'Use a PDF, Word or TXT file.';
  if (file.size > MAX_RESUME_BYTES) return 'That file is over 5 MB.';
  if (file.size === 0) return 'That file is empty.';
  return '';
}

export const getResume = async () => (await api('/api/profile/resume')).resume;

/** With save=false the server reads the skills and keeps nothing. */
export async function uploadResume(file, { save }) {
  const body = new FormData();
  body.append('file', file);
  return (await api(`/api/profile/resume?save=${Boolean(save)}`, { method: 'POST', body })).resume;
}

export const deleteResume = () => api('/api/profile/resume', { method: 'DELETE' });

const LABELS = {
  javascript: 'JavaScript', typescript: 'TypeScript', 'c++': 'C++', 'c#': 'C#', golang: 'Go', php: 'PHP', sql: 'SQL', html: 'HTML', css: 'CSS',
  'next.js': 'Next.js', 'node.js': 'Node.js', vue: 'Vue', tailwind: 'Tailwind', '.net': '.NET', graphql: 'GraphQL', 'rest api': 'REST API',
  postgresql: 'PostgreSQL', mysql: 'MySQL', mongodb: 'MongoDB', etl: 'ETL', aws: 'AWS', 'aws sagemaker': 'AWS SageMaker', lambda: 'AWS Lambda',
  cloudformation: 'CloudFormation', gcp: 'GCP', 'github actions': 'GitHub Actions', 'ci/cd': 'CI/CD', tensorflow: 'TensorFlow', pytorch: 'PyTorch',
  numpy: 'NumPy', mlops: 'MLOps', llm: 'LLM', nlp: 'NLP', 'power bi': 'Power BI', siem: 'SIEM',
};

export const skillLabel = (skill) => LABELS[skill] ?? skill.charAt(0).toUpperCase() + skill.slice(1);
