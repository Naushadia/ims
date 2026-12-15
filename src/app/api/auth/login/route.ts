import bcrypt from 'bcryptjs';
import { NextRequest, NextResponse } from 'next/server';
import { SESSION_COOKIE_NAME, signSessionToken } from '@/lib/auth';
import { loginSchema } from '@/lib/validators';

export async function POST(request: NextRequest) {
  try {
    const body = await request.json().catch(() => null);
    const parsed = loginSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Enter email and password.' },
        { status: 400 }
      );
    }

    const expectedEmail = (process.env.ADMIN_EMAIL || '').trim().toLowerCase();
    const expectedHash = (process.env.ADMIN_PASSWORD_HASH || '').trim();

    if (!expectedEmail || !expectedHash) {
      return NextResponse.json(
        { error: 'Admin login is not configured on the server.' },
        { status: 500 }
      );
    }

    const emailMatch = parsed.data.email.trim().toLowerCase() === expectedEmail;
    const passwordMatch = emailMatch && bcrypt.compareSync(parsed.data.password, expectedHash);

    if (!passwordMatch) {
      return NextResponse.json({ error: 'Wrong email or password.' }, { status: 401 });
    }

    const token = await signSessionToken({ email: expectedEmail, role: 'admin' });
    const response = NextResponse.json({ ok: true, email: expectedEmail });
    response.cookies.set(SESSION_COOKIE_NAME, token, {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      path: '/',
      maxAge: 60 * 60 * 24 * 7,
    });
    return response;
  } catch (err) {
    console.error('[Auth Login Error]', err);
    return NextResponse.json({ error: 'Sign in failed.' }, { status: 500 });
  }
}
