import { NextResponse } from 'next/server';
import { z } from 'zod';
import { queryOne, query } from '@/lib/db';
import { generateOtp, hashOtp } from '@/lib/otp';
import { sendOtpEmail } from '@/lib/email';

const schema = z.object({
  email: z.string().email(),
});

export async function POST(req: Request) {
  try {
    const body = schema.parse(await req.json());
    const user = await queryOne<{ id: string; email: string }>(
      'select id, email from users where email = $1',
      [body.email]
    );

    if (!user) {
      return NextResponse.json({ error: 'Account not found' }, { status: 404 });
    }

    const otp = generateOtp();
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000);
    await query(
      'insert into otp_codes (user_id, code_hash, purpose, expires_at) values ($1, $2, $3, $4)',
      [user.id, hashOtp(otp), 'resend', expiresAt.toISOString()]
    );

    await sendOtpEmail({ to: user.email, code: otp });

    return NextResponse.json({
      ok: true,
      email: user.email,
      devOtp: process.env.DEV_SHOW_OTP === 'true' ? otp : undefined,
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: 'Invalid request' }, { status: 400 });
    }
    return NextResponse.json({ error: 'Server error' }, { status: 500 });
  }
}
