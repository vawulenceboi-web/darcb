import { NextResponse } from 'next/server';
import { z } from 'zod';
import { queryOne, query } from '@/lib/db';
import { hashOtp } from '@/lib/otp';
import { signSession, setSessionCookie } from '@/lib/auth';

const schema = z.object({
  email: z.string().email(),
  otp: z.string().length(6),
});

export async function POST(req: Request) {
  try {
    const body = schema.parse(await req.json());
    const user = await queryOne<{ id: string; email: string; registration_id: string | null }>(
      'select id, email, registration_id from users where email = $1',
      [body.email]
    );

    if (!user) {
      return NextResponse.json({ error: 'Account not found' }, { status: 404 });
    }

    const otpRow = await queryOne<{ id: string }>(
      `select id
       from otp_codes
       where user_id = $1
         and code_hash = $2
         and consumed_at is null
         and expires_at > now()
       order by expires_at desc
       limit 1`,
      [user.id, hashOtp(body.otp)]
    );

    if (!otpRow) {
      return NextResponse.json({ error: 'Invalid or expired OTP' }, { status: 400 });
    }

    await query('update otp_codes set consumed_at = now() where id = $1', [otpRow.id]);
    await query('update users set verified = true where id = $1', [user.id]);

    const token = await signSession({ id: user.id, email: user.email });
    await setSessionCookie(token);

    return NextResponse.json({
      user: { email: user.email, verified: true, registration_id: user.registration_id },
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: 'Invalid request' }, { status: 400 });
    }
    return NextResponse.json({ error: 'Server error' }, { status: 500 });
  }
}
