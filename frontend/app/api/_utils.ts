import { NextResponse } from 'next/server';
import { StaffAuthError } from '@/lib/staff-auth';

export function toErrorResponse(error: unknown) {
  if (error instanceof StaffAuthError) {
    return NextResponse.json({ error: error.message }, { status: error.status });
  }

  if (error instanceof Error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ error: 'Unknown server error' }, { status: 500 });
}
