import { NextRequest, NextResponse } from 'next/server';
import { fastapiPublicRequest } from '@/lib/fastapi-admin-server';
import { requireStaffAccess } from '@/lib/staff-auth';
import { toErrorResponse } from '@/app/api/_utils';

export async function GET(req: NextRequest) {
  try {
    await requireStaffAccess('office.operate');

    const customerId = req.nextUrl.searchParams.get('customerId')?.trim() || '';
    if (!customerId) {
      return NextResponse.json({ error: 'customerId is required' }, { status: 400 });
    }

    const [wallet, penalties] = await Promise.all([
      fastapiPublicRequest(`/registrations/${encodeURIComponent(customerId)}/wallet`),
      fastapiPublicRequest(`/rentals/penalties/${encodeURIComponent(customerId)}`),
    ]);

    const outstandingPenalties = Array.isArray(penalties)
      ? penalties
          .filter((item: { status?: string }) => item.status === 'outstanding')
          .reduce((sum: number, item: { amount_ngn?: number }) => sum + Number(item.amount_ngn || 0), 0)
      : 0;

    return NextResponse.json({
      wallet,
      outstandingPenalties,
    });
  } catch (error) {
    return toErrorResponse(error);
  }
}
