import { NextRequest, NextResponse } from 'next/server';
import { listAuditLogs, requireStaffAccess } from '@/lib/staff-auth';
import { toErrorResponse } from '@/app/api/_utils';

function safeJsonParse(raw: string | null) {
  if (!raw) {
    return null;
  }
  try {
    return JSON.parse(raw) as Record<string, unknown>;
  } catch {
    return { raw };
  }
}

export async function GET(req: NextRequest) {
  try {
    await requireStaffAccess('audit.view');
    const limitRaw = req.nextUrl.searchParams.get('limit');
    const limit = limitRaw ? Number(limitRaw) : 100;
    const logs = await listAuditLogs(Number.isFinite(limit) ? limit : 100);

    return NextResponse.json({
      logs: logs.map((item: {
        id: string;
        actor_user_id: string | null;
        actor_email: string;
        action: string;
        entity_type: string;
        entity_id: string | null;
        details: string | null;
        created_at: string;
      }) => ({
        ...item,
        details: safeJsonParse(item.details),
      })),
    });
  } catch (error) {
    return toErrorResponse(error);
  }
}
