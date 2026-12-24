import 'server-only';
import { config } from '@/server/env';

export interface EmailMessage {
  to: string;
  subject: string;
  text: string;
  html: string;
}

export async function sendEmail(message: EmailMessage): Promise<void> {
  const { email } = config();

  switch (email.kind) {
    case 'resend': {
      const response = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { Authorization: `Bearer ${email.apiKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ from: email.from, ...message }),
      });
      if (!response.ok) throw new Error(`Resend refused the email (${response.status}): ${await response.text()}`);
      return;
    }
    case 'smtp': {
      const { createTransport } = await import('nodemailer');
      await createTransport(email.url).sendMail({ from: email.from, ...message });
      return;
    }
    case 'console':
      console.info(`\n[email] To: ${message.to}\n[email] ${message.subject}\n${message.text}\n`);
  }
}
