import crypto from 'crypto';

export const OTP_LENGTH = 6;

export function generateOtp() {
  const min = 10 ** (OTP_LENGTH - 1);
  const max = 10 ** OTP_LENGTH - 1;
  return Math.floor(min + Math.random() * (max - min)).toString();
}

export function hashOtp(code: string) {
  return crypto.createHash('sha256').update(code).digest('hex');
}
