import { NextRequest, NextResponse } from "next/server";
import { existsSync, readFileSync } from "fs";
import { prisma } from "@/lib/db";
import { v1Error } from "@/lib/api-v1";
import { checkV1RateLimit, clientIp, v1RateHeaders } from "@/lib/api-v1-rate-limit";
import { collyFilePath } from "@/lib/collyText";

// GET /api/v1/collys/:id/raw — the colly file exactly as stored on disk
// (CP437/Latin-1 bytes, ANSI escapes, FILE_ID.DIZ and SAUCE trailer intact).
// For editors and viewers that render ANSI themselves; /text is the decoded,
// escape-stripped plaintext.
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
): Promise<NextResponse> {
  const rl = checkV1RateLimit(clientIp(request));
  if (!rl.allowed) {
    return NextResponse.json({ error: "Rate limit exceeded. Try again soon." }, { status: 429 });
  }
  const { id: raw } = await params;
  let id = raw;
  try { id = decodeURIComponent(raw); } catch { /* keep */ }

  try {
    const colly = /^\d+$/.test(id)
      ? await prisma.collys.findFirst({ where: { id: Number(id) } })
      : await prisma.collys.findFirst({ where: { filename: id } });
    if (!colly) return v1Error("Colly not found", 404);

    const filePath = collyFilePath(colly.filename);
    if (!filePath || !existsSync(filePath)) return v1Error("Colly file not found", 404);

    return new NextResponse(new Uint8Array(readFileSync(filePath)), {
      headers: {
        "Content-Type": "application/octet-stream",
        "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(colly.filename)}`,
        "Cache-Control": "public, max-age=300, stale-while-revalidate=600",
        ...v1RateHeaders(rl.remaining),
      },
    });
  } catch {
    return v1Error("Failed to load colly file", 500);
  }
}
