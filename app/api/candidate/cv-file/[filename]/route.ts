import { NextRequest, NextResponse } from 'next/server';
import fs from 'fs/promises';
import path from 'path';
import { requireActivePlatformMember } from '@/src/lib/auth-server.ts';

const SAFE_CV_FILENAME_RE =
  /^(\d+)-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(pdf|png|jpg|webp)$/i;

const EXT_TO_MIME: Record<string, string> = {
  pdf: 'application/pdf',
  png: 'image/png',
  jpg: 'image/jpeg',
  webp: 'image/webp',
};

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ filename: string }> },
) {
  const { ctx, errorStatus, errorMessage } = await requireActivePlatformMember(req, {
    allowCandidate: true,
  });
  if (!ctx) {
    return NextResponse.json({ error: errorMessage }, { status: errorStatus ?? 401 });
  }

  const { filename } = await context.params;
  const match = SAFE_CV_FILENAME_RE.exec(filename);
  if (!match) {
    return NextResponse.json({ error: 'Ficheiro de CV inválido.' }, { status: 400 });
  }

  const ownerUserId = Number(match[1]);
  const ext = match[2].toLowerCase();

  if (ctx.user.role !== 'admin' && ctx.user.id !== ownerUserId) {
    return NextResponse.json(
      { error: 'Sem permissão para aceder ao CV de outro candidato.' },
      { status: 403 },
    );
  }

  try {
    const uploadDir = path.join(process.cwd(), 'storage', 'uploads', 'cvs');
    const resolved = path.resolve(uploadDir, filename);
    if (!resolved.startsWith(uploadDir + path.sep)) {
      return NextResponse.json({ error: 'Caminho inválido.' }, { status: 400 });
    }

    const fileBytes = await fs.readFile(resolved);
    const mime = EXT_TO_MIME[ext] ?? 'application/octet-stream';

    return new NextResponse(fileBytes, {
      status: 200,
      headers: {
        'Content-Type': mime,
        'Content-Disposition': `inline; filename="cv-${ownerUserId}.${ext}"`,
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'private, no-store',
      },
    });
  } catch {
    return NextResponse.json({ error: 'Ficheiro de CV não encontrado.' }, { status: 404 });
  }
}
