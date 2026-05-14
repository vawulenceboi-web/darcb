import { NextResponse } from 'next/server';
import { z } from 'zod';
import { queryOne, query } from '@/lib/db';
import { verifyPassword } from '@/lib/auth';
import { generateOtp, hashOtp } from '@/lib/otp';
import { sendOtpEmail } from '@/lib/email';

const schema = z.object({
  email: z.string().email(),
  password: z.string().min(8),
});

export async function POST(req: Request) {
  try {
    const body = schema.parse(await req.json());
    const user = await queryOne<{ id: string; email: string; password_hash: string }>(
      'select id, email, password_hash from users where email = $1',
      [body.email]
    );

    if (!user) {
      return NextResponse.json({ error: 'Account not found' }, { status: 404 });
    }

    const validPassword = await verifyPassword(body.password, user.password_hash);
    if (!validPassword) {
      return NextResponse.json({ error: 'Incorrect password' }, { status: 401 });
    }

    const otp = generateOtp();
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000);
    await query(
      'insert into otp_codes (user_id, code_hash, purpose, expires_at) values ($1, $2, $3, $4)',
      [user.id, hashOtp(otp), 'login', expiresAt.toISOString()]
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
