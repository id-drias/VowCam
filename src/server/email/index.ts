import 'server-only';
import { config } from '@/server/env';

export interface EmailMessage {
  to: string;
  subject: string;
  text: string;
  html: string;
}

/** Well inside the time a serverless function gets, so that a failure is noticed and can be tried again. */
const TIMEOUT_MS = 10_000;

export async function sendEmail(message: EmailMessage): Promise<void> {
  const { email } = config();

  switch (email.kind) {
    case 'resend': {
      const response = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { Authorization: `Bearer ${email.apiKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ from: email.from, ...message }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (!response.ok) throw new Error(`Resend refused the email (${response.status}): ${await response.text()}`);
      return;
    }
    case 'smtp': {
      const { createTransport } = await import('nodemailer');
      await createTransport({ url: email.url, connectionTimeout: TIMEOUT_MS, greetingTimeout: TIMEOUT_MS, socketTimeout: TIMEOUT_MS }).sendMail({ from: email.from, ...message });
      return;
    }
    case 'console':
      console.info(`\n[email] To: ${message.to}\n[email] ${message.subject}\n${message.text}\n`);
  }
}
