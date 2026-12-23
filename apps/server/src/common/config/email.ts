import { createTransport } from 'nodemailer';
import type { Config } from './env';

interface Mail {
  to: string;
  subject: string;
  /** Plain text, so nothing a person typed can become markup. */
  text: string;
}

type SendMail = (mail: Mail) => Promise<void>;

const createSendMail = (config: Pick<Config, 'SMTP_URL' | 'MAIL_FROM'>): SendMail => {
  const transporter = createTransport(config.SMTP_URL);
  return async (mail) => {
    await transporter.sendMail({ from: config.MAIL_FROM, ...mail });
  };
};

export { createSendMail };
export type { Mail, SendMail };
