import { NextRequest, NextResponse } from 'next/server';
import { getRequestSession } from '@/lib/auth';

export async function GET(request: NextRequest) {
  const session = await getRequestSession(request);
  if (!session) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  return NextResponse.json({ email: session.email, role: session.role });
}
