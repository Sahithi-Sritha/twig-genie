import { NextResponse } from 'next/server';
import { readFileSync } from 'fs';
import { join } from 'path';

export const dynamic = 'force-dynamic';

export async function GET() {
  const filePath = join(process.cwd(), 'twiggy-genie.zip');
  const fileBuffer = readFileSync(filePath);
  return new NextResponse(fileBuffer, {
    headers: {
      'Content-Type': 'application/zip',
      'Content-Disposition': 'attachment; filename="twiggy-genie.zip"',
      'Content-Length': String(fileBuffer.length),
    },
  });
}
