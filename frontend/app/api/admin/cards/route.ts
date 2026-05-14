import { NextRequest, NextResponse } from 'next/server';
import { fastapiAdminRequest, fastapiPublicRequest } from '@/lib/fastapi-admin-server';
import { logAudit, requireAnyStaffAccess, requireStaffAccess } from '@/lib/staff-auth';
import { toErrorResponse } from '@/app/api/_utils';

export async function GET(req: NextRequest) {
  try {
    await requireAnyStaffAccess(['cards.activate', 'cards.scan']);
    const status = req.nextUrl.searchParams.get('status');
    const query = status ? `?status_filter=${encodeURIComponent(status)}` : '';

    const cards = await fastapiAdminRequest(`/admin/cards/${query}`);
    return NextResponse.json({ cards });
  } catch (error) {
    return toErrorResponse(error);
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      action?: string;
      cardId?: string;
      registrationId?: string;
      includeQrCode?: boolean;
      status?: 'unregistered' | 'active' | 'blocked' | 'disabled' | 'lost';
      note?: string;
      reason?: string;
      payload?: string;
      scanChannel?: 'pdf417' | 'qr' | 'manual';
      scannerRef?: string;
    };

    const action = body.action || '';

    if (action === 'validate_scan') {
      const staff = await requireStaffAccess('cards.scan');
      if (!body.payload || body.payload.trim().length < 8) {
        return NextResponse.json({ error: 'Scanned payload is required' }, { status: 400 });
      }

      const result = await fastapiPublicRequest('/cards/validate', {
        method: 'POST',
        body: JSON.stringify({
          payload: body.payload.trim(),
          scan_channel: body.scanChannel || 'manual',
          scanner_ref: body.scannerRef || null,
        }),
      });

      await logAudit({
        actorUserId: staff.userId,
        actorEmail: staff.email,
        action: 'card_scan_validated',
        entityType: 'access_card',
        entityId: (result as { card_id?: string | null }).card_id || null,
        details: {
          scan_channel: body.scanChannel || 'manual',
          scanner_ref: body.scannerRef || null,
        },
      });

      return NextResponse.json({ result });
    }

    const staff = await requireStaffAccess('cards.activate');

    if (action === 'create') {
      const issued = await fastapiAdminRequest('/admin/cards/', {
        method: 'POST',
        body: JSON.stringify({
          include_qr_code: body.includeQrCode ?? true,
          note: body.note || null,
        }),
      });

      await logAudit({
        actorUserId: staff.userId,
        actorEmail: staff.email,
        action: 'card_created',
        entityType: 'access_card',
        entityId: (issued as { card?: { card_id?: string } }).card?.card_id || null,
        details: {
          include_qr_code: body.includeQrCode ?? true,
        },
      });

      return NextResponse.json({ issued });
    }

    if (!body.cardId || body.cardId.trim().length < 4) {
      return NextResponse.json({ error: 'cardId is required' }, { status: 400 });
    }

    const cardId = body.cardId.trim();

    if (action === 'activate') {
      const card = await fastapiAdminRequest(`/admin/cards/${cardId}/activate`, {
        method: 'POST',
        body: JSON.stringify({
          reviewed_by: staff.email,
          registration_id: body.registrationId || null,
          note: body.note || null,
        }),
      });

      await logAudit({
        actorUserId: staff.userId,
        actorEmail: staff.email,
        action: 'card_activated',
        entityType: 'access_card',
        entityId: cardId,
        details: {
          registration_id: body.registrationId || null,
        },
      });

      return NextResponse.json({ card });
    }

    if (action === 'status') {
      if (!body.status) {
        return NextResponse.json({ error: 'status is required' }, { status: 400 });
      }

      const card = await fastapiAdminRequest(`/admin/cards/${cardId}/status`, {
        method: 'POST',
        body: JSON.stringify({
          status: body.status,
          reviewed_by: staff.email,
          note: body.note || null,
        }),
      });

      await logAudit({
        actorUserId: staff.userId,
        actorEmail: staff.email,
        action: 'card_status_changed',
        entityType: 'access_card',
        entityId: cardId,
        details: {
          status: body.status,
          note: body.note || null,
        },
      });

      return NextResponse.json({ card });
    }

    if (action === 'replace') {
      const reason = (body.reason || '').trim();
      if (reason.length < 5) {
        return NextResponse.json({ error: 'reason is required' }, { status: 400 });
      }

      const replacement = await fastapiAdminRequest(`/admin/cards/${cardId}/replace`, {
        method: 'POST',
        body: JSON.stringify({
          reviewed_by: staff.email,
          include_qr_code: body.includeQrCode ?? true,
          reason,
        }),
      });

      await logAudit({
        actorUserId: staff.userId,
        actorEmail: staff.email,
        action: 'card_replaced',
        entityType: 'access_card',
        entityId: cardId,
        details: {
          reason,
          replacement_card_id: (replacement as { card?: { card_id?: string } }).card?.card_id || null,
        },
      });

      return NextResponse.json({ replacement });
    }

    return NextResponse.json({ error: 'Unsupported action' }, { status: 400 });
  } catch (error) {
    return toErrorResponse(error);
  }
}
