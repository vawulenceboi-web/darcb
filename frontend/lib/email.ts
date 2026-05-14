import nodemailer from 'nodemailer';

interface SendOtpParams {
  to: string;
  code: string;
}

const smtpEnabled = () =>
  Boolean(
    process.env.SMTP_HOST &&
      process.env.SMTP_PORT &&
      process.env.SMTP_USER &&
      process.env.SMTP_PASS &&
      process.env.SMTP_FROM
  );

export async function sendOtpEmail({ to, code }: SendOtpParams) {
  if (!smtpEnabled()) {
    console.info(`[OTP] ${to}: ${code}`);
    return;
  }

  const transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT),
    secure: process.env.SMTP_SECURE === 'true',
    auth: {
      user: process.env.SMTP_USER,
      pass: process.env.SMTP_PASS,
    },
  });

  await transporter.sendMail({
    from: process.env.SMTP_FROM,
    to,
    subject: 'Your Darcbugs verification code',
    text: ` Darcbugs verification code is ${code}. It expires in 10 minutes.`,
  });
}
