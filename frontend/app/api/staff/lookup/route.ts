import { NextRequest, NextResponse } from 'next/server';
import { fastapiAdminRequest, fastapiPublicRequest } from '@/lib/fastapi-admin-server';
import { requireStaffAccess } from '@/lib/staff-auth';
import { toErrorResponse } from '@/app/api/_utils';

type Registration = {
  id: string;
  full_name: string;
  phone_number: string;
  department: string;
  level: string;
  matric_number: string;
  hostel_address: string;
  emergency_contact_name: string;
  emergency_contact_phone: string;
  verification_status: string;
  account_active: boolean;
  restricted: boolean;
  deactivated: boolean;
  wallet: {
    id: string;
    balance_ngn: number;
    currency: string;
  } | null;
};

export async function GET(req: NextRequest) {
  try {
    await requireStaffAccess('office.operate');

    const customerId = req.nextUrl.searchParams.get('customerId')?.trim() || '';
    if (!customerId) {
      return NextResponse.json({ error: 'customerId is required' }, { status: 400 });
    }

    const [registration, cards, rentals, penalties] = await Promise.all([
      fastapiAdminRequest<Registration>(`/admin/registrations/${encodeURIComponent(customerId)}`),
      fastapiAdminRequest(`/admin/cards/?registration_id=${encodeURIComponent(customerId)}`),
      fastapiPublicRequest(`/rentals/history/${encodeURIComponent(customerId)}`),
      fastapiPublicRequest(`/rentals/penalties/${encodeURIComponent(customerId)}`),
    ]);

    return NextResponse.json({
      customer: registration,
      cards,
      rentals,
      penalties,
    });
  } catch (error) {
    return toErrorResponse(error);
  }
}
