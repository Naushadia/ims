import { NextResponse } from 'next/server';
import { AppError } from './movements';

export function handleApiError(error: unknown) {
  if (error instanceof AppError) {
    return NextResponse.json({ error: error.message }, { status: error.status });
  }
  console.error('[IMS API Error]', error);
  const message = error instanceof Error ? error.message : 'Something went wrong.';
  return NextResponse.json({ error: message }, { status: 500 });
}
