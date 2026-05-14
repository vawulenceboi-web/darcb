import crypto from 'crypto';

import { NextRequest, NextResponse } from 'next/server';
import { fastapiAdminRequest } from '@/lib/fastapi-admin-server';
import { query } from '@/lib/db';
import { logAudit, requireStaffAccess } from '@/lib/staff-auth';
import { toErrorResponse } from '@/app/api/_utils';

async function ensureOfficeCashPaymentsTable() {
  await query(
    `create table if not exists office_cash_payments (
      id text primary key,
      customer_id text not null,
      amount_ngn integer not null check (amount_ngn > 0),
      purpose text not null,
      payment_channel text not null default 'cash',
      recorded_by_user_id uuid,
      recorded_by_email text not null,
      note text,
      created_at timestamptz not null default now()
    )`
  );

  await query('create index if not exists office_cash_payments_customer_idx on office_cash_payments(customer_id)');
  await query('create index if not exists office_cash_payments_created_idx on office_cash_payments(created_at desc)');
}

export async function GET(req: NextRequest) {
  try {
    await requireStaffAccess('office.operate');
    await ensureOfficeCashPaymentsTable();

    const customerId = req.nextUrl.searchParams.get('customerId')?.trim() || '';
    const limit = Math.max(1, Math.min(200, Number(req.nextUrl.searchParams.get('limit') || 50)));

    const rows = customerId
      ? await query<{
          id: string;
          customer_id: string;
          amount_ngn: number;
          purpose: string;
          payment_channel: string;
          recorded_by_email: string;
          note: string | null;
          created_at: string;
        }>(
          `select id, customer_id, amount_ngn, purpose, payment_channel, recorded_by_email, note, created_at
           from office_cash_payments
           where customer_id = $1
           order by created_at desc
           limit $2`,
          [customerId, limit]
        )
      : await query<{
          id: string;
          customer_id: string;
          amount_ngn: number;
          purpose: string;
          payment_channel: string;
          recorded_by_email: string;
          note: string | null;
          created_at: string;
        }>(
          `select id, customer_id, amount_ngn, purpose, payment_channel, recorded_by_email, note, created_at
           from office_cash_payments
           order by created_at desc
           limit $1`,
          [limit]
        );

    return NextResponse.json({ payments: rows });
  } catch (error) {
    return toErrorResponse(error);
  }
}

export async function POST(req: NextRequest) {
  try {
    const staff = await requireStaffAccess('office.operate');
    await ensureOfficeCashPaymentsTable();

    const body = (await req.json()) as {
      customerId?: string;
      amountNgn?: number;
      purpose?: string;
      note?: string;
      creditWallet?: boolean;
    };

    const customerId = body.customerId?.trim() || '';
    const purpose = body.purpose?.trim() || '';
    const amountNgn = Math.trunc(Number(body.amountNgn || 0));

    if (!customerId || customerId.length < 5) {
      return NextResponse.json({ error: 'customerId is required' }, { status: 400 });
    }

    if (!purpose || purpose.length < 3) {
      return NextResponse.json({ error: 'purpose is required' }, { status: 400 });
    }

    if (!Number.isFinite(amountNgn) || amountNgn <= 0) {
      return NextResponse.json({ error: 'amountNgn must be greater than zero' }, { status: 400 });
    }

    const id = crypto.randomUUID();

    await query(
      `insert into office_cash_payments
       (id, customer_id, amount_ngn, purpose, payment_channel, recorded_by_user_id, recorded_by_email, note)
       values
       ($1, $2, $3, $4, 'cash', $5, $6, $7)`,
      [
        id,
        customerId,
        amountNgn,
        purpose,
        staff.userId,
        staff.email,
        body.note?.trim() || null,
      ]
    );

    if (body.creditWallet) {
      await fastapiAdminRequest(`/admin/registrations/${encodeURIComponent(customerId)}/wallet/adjust`, {
        method: 'POST',
        body: JSON.stringify({
          delta_ngn: amountNgn,
          reason: `Cash payment recorded: ${purpose}`,
          reviewed_by: staff.email,
        }),
      });
    }

    await logAudit({
      actorUserId: staff.userId,
      actorEmail: staff.email,
      action: 'office_cash_payment_recorded',
      entityType: 'office_cash_payment',
      entityId: id,
      details: {
        customer_id: customerId,
        amount_ngn: amountNgn,
        purpose,
        credit_wallet: Boolean(body.creditWallet),
      },
    });

    return NextResponse.json({
      ok: true,
      payment: {
        id,
        customer_id: customerId,
        amount_ngn: amountNgn,
        purpose,
        credit_wallet: Boolean(body.creditWallet),
      },
    });
  } catch (error) {
    return toErrorResponse(error);
  }
}
