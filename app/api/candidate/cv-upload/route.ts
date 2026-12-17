import { NextRequest, NextResponse } from 'next/server';
import crypto from 'crypto';
import fs from 'fs/promises';
import path from 'path';
import { requireActivePlatformMember } from '@/src/lib/auth-server.ts';

const MAX_CV_BYTES = 5 * 1024 * 1024; // 5 MB

function detectSafeCvExtension(buf: Buffer): { ext: string; mime: string } | null {
  if (buf.length < 12) return null;

  // PDF: %PDF-
  if (
    buf[0] === 0x25 &&
    buf[1] === 0x50 &&
    buf[2] === 0x44 &&
    buf[3] === 0x46 &&
    buf[4] === 0x2d
  ) {
    return { ext: '.pdf', mime: 'application/pdf' };
  }

  // PNG: 89 50 4E 47
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
    return { ext: '.png', mime: 'image/png' };
  }

  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return { ext: '.jpg', mime: 'image/jpeg' };
  }

  // WebP: RIFF....WEBP
  if (
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return { ext: '.webp', mime: 'image/webp' };
  }

  return null;
}

export async function POST(req: NextRequest) {
  const { ctx, errorStatus, errorMessage } = await requireActivePlatformMember(req, {
    allowCandidate: true,
  });
  if (!ctx) {
    return NextResponse.json({ error: errorMessage }, { status: errorStatus ?? 401 });
  }
  if (ctx.user.role !== 'candidate' && ctx.user.role !== 'admin') {
    return NextResponse.json(
      { error: 'Apenas candidatos a vagas podem carregar currículo nesta área.' },
      { status: 403 },
    );
  }

  try {
    const formData = await req.formData();
    const file = formData.get('file');
    if (!(file instanceof File)) {
      return NextResponse.json({ error: 'Ficheiro de CV não encontrado.' }, { status: 400 });
    }

    if (file.size === 0 || file.size > MAX_CV_BYTES) {
      return NextResponse.json(
        { error: 'O ficheiro de CV deve ter entre 1 byte e 5 MB.' },
        { status: 400 },
      );
    }

    const arrayBuf = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuf);
    const detected = detectSafeCvExtension(buffer);
    if (!detected) {
      return NextResponse.json(
        { error: 'Formato inválido. Carregue o seu CV em PDF, JPG, PNG ou WebP.' },
        { status: 400 },
      );
    }

    const uploadDir = path.join(process.cwd(), 'storage', 'uploads', 'cvs');
    await fs.mkdir(uploadDir, { recursive: true });

    const safeFilename = `${ctx.user.id}-${crypto.randomUUID()}${detected.ext}`;
    const targetPath = path.resolve(uploadDir, safeFilename);
    if (!targetPath.startsWith(uploadDir + path.sep)) {
      return NextResponse.json({ error: 'Caminho de ficheiro inválido.' }, { status: 400 });
    }

    await fs.writeFile(targetPath, buffer);

    const cleanOriginalName =
      file.name.replace(/[^\w.\-\sÀ-ÿ]/g, '').trim().slice(0, 140) || `CV${detected.ext}`;

    return NextResponse.json(
      {
        url: `/api/candidate/cv-file/${safeFilename}`,
        fileName: cleanOriginalName,
      },
      { status: 201 },
    );
  } catch (error) {
    console.error('POST /api/candidate/cv-upload failed:', error);
    return NextResponse.json(
      { error: 'Erro ao carregar ficheiro de CV.' },
      { status: 500 },
    );
  }
}
