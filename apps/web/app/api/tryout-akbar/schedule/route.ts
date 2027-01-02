import { nestFetchInternal } from '@/lib/nest-api';
import { proxyJson } from '@/lib/nest-proxy';
import { NextRequest, NextResponse } from 'next/server';

/** Terbuka tanpa login: dibaca beranda. */
export async function GET() {
  const { status, body } = await nestFetchInternal<Record<string, unknown>>('/tryout-akbar/schedule');
  if (status !== 200 || !body) return NextResponse.json({ success: false, error: 'Jadwal belum dapat dimuat.' }, { status: 502 });
  return NextResponse.json({ success: true, ...body });
}

export function PUT(request: NextRequest) { return proxyJson(request, '/tryout-akbar/admin/schedule', 'PUT'); }
