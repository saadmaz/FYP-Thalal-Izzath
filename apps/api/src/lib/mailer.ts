import { createTransport } from 'nodemailer';

export interface MailMessage {
  to: string;
  subject: string;
  text: string;
}

export interface Mailer {
  send(message: MailMessage): Promise<void>;
}

/** Sends through an SMTP server, e.g. `smtps://user:pass@smtp.example.com:465`. */
export function smtpMailer(url: string, from: string): Mailer {
  const transport = createTransport(url);
  return {
    async send(message) {
      await transport.sendMail({ from, ...message });
    },
  };
}

/**
 * Keeps messages in memory instead of sending them: the test suite reads `sent`, and in
 * development `log` prints each message (reset links included) to the API's log.
 */
export class OutboxMailer implements Mailer {
  readonly sent: MailMessage[] = [];

  constructor(private readonly log?: (message: MailMessage) => void) {}

  async send(message: MailMessage) {
    this.sent.push(message);
    if (this.sent.length > 100) this.sent.shift();
    this.log?.(message);
  }
}
