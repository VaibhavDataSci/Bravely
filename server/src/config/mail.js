import nodemailer from 'nodemailer';
import { MAIL_FROM, SMTP_URL } from './env.js';

let transport;
// Tests swap in their own, so they never send anything.
export const setTransport = (next) => { transport = next; };
export const mailOn = () => Boolean(transport || (SMTP_URL && MAIL_FROM));

function connect() {
  const local = ['localhost', '127.0.0.1'].includes(new URL(SMTP_URL).hostname);
  // Mail never travels in the clear, except to a test inbox on this computer.
  return nodemailer.createTransport({ url: SMTP_URL, requireTLS: !local, ignoreTLS: local, connectionTimeout: 10_000, greetingTimeout: 10_000, socketTimeout: 20_000 });
}

const escape = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

/** One short message: a title, a few lines and at most one button. Sent as plain text and as HTML. */
export async function sendMail(to, { subject, lines, button, foot }) {
  if (!mailOn()) return;
  transport ??= connect();
  const p = (text, style) => `<p style="margin:0 0 16px;${style}">${escape(text)}</p>`;
  await transport.sendMail({
    from: MAIL_FROM,
    to: { name: '', address: to },
    subject,
    text: [...lines, button?.url, foot].filter(Boolean).join('\n\n'),
    html: `<!doctype html><html lang="en"><body style="margin:0;padding:32px 16px;background:#FAF6EC;font-family:-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#0E1714">
<div style="max-width:440px;margin:0 auto;padding:32px;border:1px solid #E7E0CF;border-radius:16px;background:#FEFCF9">
<p style="margin:0 0 24px;font-size:18px;font-weight:700">Bravely</p>
<h1 style="margin:0 0 12px;font-size:24px;line-height:1.25">${escape(subject)}</h1>
${lines.map((l) => p(l, 'font-size:16px;line-height:1.5;color:#3F4D47')).join('\n')}
${button ? `<p style="margin:24px 0"><a href="${escape(button.url)}" style="display:inline-block;padding:14px 24px;border-radius:10px;background:#1F7A57;color:#FFFFFF;font-size:16px;font-weight:600;text-decoration:none">${escape(button.label)}</a></p>` : ''}
${foot ? p(foot, 'font-size:14px;line-height:1.5;color:#5B6962') : ''}
</div></body></html>`,
  });
}
