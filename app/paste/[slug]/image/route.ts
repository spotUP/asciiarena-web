import { getPaste } from "@/lib/pasteDb";
import { renderPastePreview } from "@/lib/pasteImage";
import { checkRateLimit } from "@/lib/rateLimit";

export const dynamic = "force-dynamic";

export async function GET(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0].trim() ?? "unknown";
  if (!checkRateLimit(`pasteimage:${ip}`, 60, 60_000)) return new Response("Slow down", { status: 429 });
  const paste = await getPaste((await params).slug);
  if (!paste) return new Response("Not found", { status: 404 });
  try {
    return new Response(await renderPastePreview(paste.art, paste.font), {
      headers: {
        "Content-Type": "image/png",
        "Cache-Control": "public, max-age=3600",
        "X-Robots-Tag": "noindex",
      },
    });
  } catch (error) {
    console.error(`paste preview ${paste.slug}:`, error);
    // The site's own picture is better than a broken card.
    return new Response(null, { status: 302, headers: { Location: "/assets/data/socialmedia.png" } });
  }
}
