import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import SiteLayout from "@/components/layout/SiteLayout";
import PasteActions from "@/components/paste/PasteActions";
import PasteArtView from "@/components/paste/PasteArtView";
import { canModerate } from "@/lib/forum/rules";
import { PREVIEW_SIZE } from "@/lib/paste";
import { getPaste, pasteDate } from "@/lib/pasteDb";
import { getSession } from "@/lib/session";
import { sameUserId } from "@/lib/userId";

export const dynamic = "force-dynamic";

interface PageProps {
  params: Promise<{ slug: string }>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const paste = await getPaste((await params).slug);
  const images = paste && [{ url: `/paste/${paste.slug}/image`, ...PREVIEW_SIZE, alt: paste.title }];
  const title = paste ? `${paste.title} by ${paste.nick ?? "unknown"} | aSCIIaRENA` : "Paste | aSCIIaRENA";
  // Unlisted: whoever has the link sees it, search engines do not.
  return {
    title,
    openGraph: { title, siteName: "aSCIIaRENA", ...(images && { images }) },
    ...(images && { twitter: { card: "summary_large_image", title, images } }),
    robots: { index: false },
  };
}

export default async function PasteViewPage({ params }: PageProps) {
  const paste = await getPaste((await params).slug);
  if (!paste) notFound();

  const session = await getSession();
  const userId = session?.user?.id ? Number(session.user.id) : null;
  const canDelete =
    userId != null && (sameUserId(paste.userId, userId) || canModerate({ userId, rank: session?.user?.rank ?? null }));

  return (
    <SiteLayout title={paste.title}>
      <div className="bg-secondary ap-1 d-flex" style={{ gap: "16px", alignItems: "center", flexWrap: "wrap" }}>
        <span className="lightgrey">
          by{" "}
          {paste.nick ? (
            <Link prefetch={false} href={`/member/${encodeURIComponent(paste.nick)}`} className="yellow">
              {paste.nick}
            </Link>
          ) : (
            "unknown"
          )}{" "}
          {pasteDate(paste.createdAt)}
        </span>
        <PasteActions slug={paste.slug} canDelete={canDelete} />
      </div>
      <PasteArtView art={paste.art} font={paste.font} />
    </SiteLayout>
  );
}
