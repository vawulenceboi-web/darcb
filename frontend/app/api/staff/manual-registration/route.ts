import { NextRequest, NextResponse } from 'next/server';
import { fastapiPublicRequest } from '@/lib/fastapi-admin-server';
import { logAudit, requireStaffAccess } from '@/lib/staff-auth';
import { toErrorResponse } from '@/app/api/_utils';

export async function POST(req: NextRequest) {
  try {
    const staff = await requireStaffAccess('office.operate');

    const body = (await req.json()) as {
      full_name?: string;
      phone_number?: string;
      department?: string;
      level?: string;
      matric_number?: string;
      hostel_address?: string;
      emergency_contact_name?: string;
      emergency_contact_phone?: string;
      registration_fee_ngn?: number;
      access_card_pin?: string;
    };

    const requiredFields = [
      'full_name',
      'phone_number',
      'department',
      'level',
      'matric_number',
      'hostel_address',
      'emergency_contact_name',
      'emergency_contact_phone',
    ] as const;

    for (const field of requiredFields) {
      if (!body[field] || String(body[field]).trim().length < 2) {
        return NextResponse.json({ error: `${field} is required` }, { status: 400 });
      }
    }

    const cardPin = String(body.access_card_pin || '').trim();
    if (!/^\d{4}$/.test(cardPin)) {
      return NextResponse.json({ error: 'access_card_pin must be exactly 4 digits' }, { status: 400 });
    }

    const registration = await fastapiPublicRequest('/registrations/', {
      method: 'POST',
      body: JSON.stringify({
        full_name: body.full_name?.trim(),
        phone_number: body.phone_number?.trim(),
        department: body.department?.trim(),
        level: body.level?.trim(),
        matric_number: body.matric_number?.trim(),
        hostel_address: body.hostel_address?.trim(),
        emergency_contact_name: body.emergency_contact_name?.trim(),
        emergency_contact_phone: body.emergency_contact_phone?.trim(),
        registration_fee_ngn: Number(body.registration_fee_ngn ?? 500),
        access_card_pin: cardPin,
      }),
    });

    await logAudit({
      actorUserId: staff.userId,
      actorEmail: staff.email,
      action: 'office_manual_student_registration',
      entityType: 'student_registration',
      entityId: (registration as { id?: string }).id || null,
      details: {
        matric_number: body.matric_number?.trim(),
      },
    });

    return NextResponse.json({ registration });
  } catch (error) {
    return toErrorResponse(error);
  }
}
