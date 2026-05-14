import { NextResponse } from 'next/server';
import { z } from 'zod';
import { queryOne, query } from '@/lib/db';
import { hashPassword } from '@/lib/auth';
import { generateOtp, hashOtp } from '@/lib/otp';
import { sendOtpEmail } from '@/lib/email';
import { fastapiPublicRequest } from '@/lib/fastapi-admin-server';

const schema = z.object({
  email: z.string().email(),
  password: z.string().min(8),
  registrationId: z.string().min(10).max(60).optional(),
  registration: z.object({
    full_name: z.string().min(2).max(140),
    phone_number: z.string().min(7).max(30),
    department: z.string().min(2).max(120),
    level: z.string().min(1).max(50),
    matric_number: z.string().min(3).max(80),
    hostel_address: z.string().min(5).max(400),
    emergency_contact_name: z.string().min(2).max(140),
    emergency_contact_phone: z.string().min(7).max(30),
    registration_fee_ngn: z.literal(500),
    access_card_pin: z.string().regex(/^\d{4}$/),
  }).optional(),
});

export async function POST(req: Request) {
  try {
    const body = schema.parse(await req.json());

    await query('alter table users add column if not exists registration_id text unique');

    const existing = await queryOne<{ id: string }>(
      'select id from users where email = $1',
      [body.email]
    );

    if (existing) {
      return NextResponse.json(
        { error: 'An account with this email already exists' },
        { status: 409 }
      );
    }

    let registrationId = body.registrationId ?? null;
    if (body.registration) {
      const registration = await fastapiPublicRequest<{ id: string; registration_id?: string | null }>(
        '/registrations/',
        {
          method: 'POST',
          body: JSON.stringify(body.registration),
        }
      );
      registrationId = registration.registration_id || registration.id;
    }

    const passwordHash = await hashPassword(body.password);
    const user = await queryOne<{ id: string; email: string; registration_id: string | null }>(
      'insert into users (email, password_hash, verified, registration_id) values ($1, $2, false, $3) returning id, email, registration_id',
      [body.email, passwordHash, registrationId]
    );

    if (!user) {
      return NextResponse.json({ error: 'Failed to create account' }, { status: 500 });
    }

    const otp = generateOtp();
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000);
    await query(
      'insert into otp_codes (user_id, code_hash, purpose, expires_at) values ($1, $2, $3, $4)',
      [user.id, hashOtp(otp), 'signup', expiresAt.toISOString()]
    );

    await sendOtpEmail({ to: user.email, code: otp });

    return NextResponse.json({
      ok: true,
      email: user.email,
      registrationId: user.registration_id,
      devOtp: process.env.DEV_SHOW_OTP === 'true' ? otp : undefined,
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: 'Invalid request' }, { status: 400 });
    }
    return NextResponse.json({ error: 'Server error' }, { status: 500 });
  }
}
