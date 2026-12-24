import 'server-only';
import { BRAND } from '@/lib/brand';
import type { EmailMessage } from './index';

const escapeHtml = (value: string) =>
  value.replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]!);

export function signInEmail(to: string, url: string): EmailMessage {
  const text = [
    `Open this link to sign in to ${BRAND.name}:`,
    '',
    url,
    '',
    'It works once and expires in 15 minutes. If you did not ask for it, you can ignore this email.',
  ].join('\n');

  const html = `<!doctype html>
<html lang="en">
  <body style="margin:0;background:#e9f0fc;font-family:Arial,Helvetica,sans-serif;color:#13235b">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="padding:32px 16px">
      <tr><td align="center">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;background:#ffffff;border:2px solid #13235b">
          <tr><td style="background:#0f5bd7;color:#ffffff;padding:20px 28px;font-size:20px;font-weight:bold">${escapeHtml(BRAND.name)}</td></tr>
          <tr><td style="padding:28px">
            <p style="margin:0 0 20px;font-size:16px;line-height:1.5">Press the button to sign in. It works once and expires in 15 minutes.</p>
            <p style="margin:0 0 24px"><a href="${escapeHtml(url)}" style="display:inline-block;background:#f0a428;color:#13235b;font-size:16px;font-weight:bold;text-decoration:none;padding:14px 24px">Sign in</a></p>
            <p style="margin:0;font-size:13px;line-height:1.5;color:#4a5a8f">Button not working? Paste this into your browser:<br><a href="${escapeHtml(url)}" style="color:#0f5bd7;word-break:break-all">${escapeHtml(url)}</a></p>
          </td></tr>
        </table>
        <p style="font-size:12px;color:#4a5a8f;margin:16px 0 0">If you did not ask to sign in, you can ignore this email.</p>
      </td></tr>
    </table>
  </body>
</html>`;

  return { to, subject: `Sign in to ${BRAND.name}`, text, html };
}
