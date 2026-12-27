import { NextResponse } from 'next/server';
import { getItemBySlug } from '../../../../lib/querys';

export async function GET(
  _request: Request,
  props: { params: Promise<{ id: string }> }
) {
  const params = await props.params;
  const slug = params.id?.trim() ?? '';
  if (!slug || slug.length > 128 || !/^[A-Za-z0-9_-]+$/.test(slug)) {
    return NextResponse.json({ error: 'Invalid item slug' }, { status: 400 });
  }

  const item = await getItemBySlug(slug);
  if (!item) {
    return NextResponse.json({ error: 'Item not found' }, { status: 404 });
  }

  return NextResponse.json(item);
}