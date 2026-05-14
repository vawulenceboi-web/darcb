import { NextResponse } from 'next/server';
import { getSessionUser, clearSessionCookie } from '@/lib/auth';
import { query } from '@/lib/db';

export async function DELETE() {
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  await query('delete from users where id = $1', [session.id]);
  await clearSessionCookie();
  return NextResponse.json({ ok: true });
}
