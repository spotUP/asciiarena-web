import { pasteBytes } from "@/lib/paste";
import { getPaste } from "@/lib/pasteDb";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const paste = await getPaste((await params).slug);
  if (!paste) return new Response("Not found", { status: 404 });
  const ansi = paste.art.kind === "ansi";
  return new Response(pasteBytes(paste.art), {
    headers: {
      "Content-Type": ansi ? "application/octet-stream" : "text/plain; charset=utf-8",
      "Content-Disposition": `attachment; filename="${paste.slug}.${ansi ? "ans" : "txt"}"`,
      "X-Content-Type-Options": "nosniff",
      "X-Robots-Tag": "noindex",
    },
  });
}
