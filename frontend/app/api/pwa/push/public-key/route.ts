import { NextResponse } from 'next/server';
import { getPublicPushKey } from '@/lib/pwa-push';

export async function GET() {
  try {
    const publicKey = getPublicPushKey();
    return NextResponse.json({ publicKey });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Push key unavailable' },
      { status: 503 }
    );
  }
}
