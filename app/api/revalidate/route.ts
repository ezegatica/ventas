import { createHash, timingSafeEqual } from 'crypto';
import { revalidatePath } from 'next/cache';
import { NextRequest, NextResponse } from 'next/server';
import { get } from '@vercel/edge-config';

const RATE_WINDOW_MS = 60_000;
const RATE_MAX_REQUESTS = 20;
const MAX_TRACKED_IPS = 500;
const ipBuckets = new Map<string, number[]>();

function timingSafeEqualString(a: string, b: string): boolean {
  const hashA = createHash('sha256').update(a, 'utf8').digest();
  const hashB = createHash('sha256').update(b, 'utf8').digest();
  return timingSafeEqual(hashA, hashB);
}

function getClientIp(request: NextRequest): string {
  const forwarded = request.headers.get('x-forwarded-for');
  if (forwarded) {
    const first = forwarded.split(',')[0]?.trim();
    if (first) return first.slice(0, 64);
  }
  return request.headers.get('x-real-ip')?.trim().slice(0, 64) || 'unknown';
}

function checkRateLimit(ip: string): { allowed: true } | { allowed: false; retryAfter: number } {
  const now = Date.now();
  const cutoff = now - RATE_WINDOW_MS;

  if (ipBuckets.size > MAX_TRACKED_IPS) {
    ipBuckets.forEach((tsList, k) => {
      const alive = tsList.filter(ts => ts > cutoff);
      if (alive.length === 0) ipBuckets.delete(k);
      else ipBuckets.set(k, alive);
    });
    if (ipBuckets.size > MAX_TRACKED_IPS) {
      const oldestKey = ipBuckets.keys().next().value;
      if (oldestKey !== undefined) ipBuckets.delete(oldestKey);
    }
  }

  const recent = (ipBuckets.get(ip) ?? []).filter(ts => ts > cutoff);
  if (recent.length >= RATE_MAX_REQUESTS) {
    ipBuckets.set(ip, recent);
    return {
      allowed: false,
      retryAfter: Math.max(1, Math.ceil((recent[0] + RATE_WINDOW_MS - now) / 1000))
    };
  }

  recent.push(now);
  ipBuckets.set(ip, recent);
  return { allowed: true };
}

function isSafeRevalidatePath(raw: string): boolean {
  if (!raw || raw.length > 200) return false;
  if (!raw.startsWith('/') || raw.startsWith('//')) return false;
  if (raw.includes('\\') || raw.includes('..') || /[\u0000-\u001f\u007f]/.test(raw)) {
    return false;
  }
  return true;
}

export async function POST(request: NextRequest) {
  const rate = checkRateLimit(getClientIp(request));
  if (!rate.allowed) {
    return NextResponse.json(
      { message: 'Demasiados intentos. Reintentá más tarde.' },
      { status: 429, headers: { 'Retry-After': String(rate.retryAfter) } }
    );
  }

  const path = request.nextUrl.searchParams.get('path');
  const authHeader = request.headers.get('authorization');
  const bearer = authHeader?.toLowerCase().startsWith('bearer ')
    ? authHeader.slice(7).trim()
    : null;
  const headerSecret = request.headers.get('x-revalidate-secret')?.trim() || null;
  const querySecret = request.nextUrl.searchParams.get('secret')?.trim() || null;
  const secret = bearer || headerSecret || querySecret;

  if (!secret) {
    console.warn('Intento fallido de revalidacion (No secret)');
    return NextResponse.json(
      { message: 'No se ingresó un secret token' },
      { status: 401 }
    );
  }

  const secretDB = await get('secret');
  if (typeof secretDB !== 'string' || !secretDB.trim()) {
    console.error('Revalidate secret not configured in Edge Config');
    return NextResponse.json(
      { message: 'Revalidación no configurada' },
      { status: 503 }
    );
  }

  if (!timingSafeEqualString(secret, secretDB.trim())) {
    console.warn('Intento fallido de revalidacion (Secret incorrecto)');
    return NextResponse.json(
      { message: 'El secret token ingresado no es válido' },
      { status: 401 }
    );
  }

  if (path !== null) {
    if (!isSafeRevalidatePath(path)) {
      return NextResponse.json(
        { message: 'El path ingresado no es válido' },
        { status: 400 }
      );
    }
    revalidatePath(path);
    console.info(`Path '${path}' revalidado`);
  }

  revalidatePath('/');
  console.info('Path ROOT revalidado');

  return NextResponse.json({ revalidated: true, now: Date.now() });
}
