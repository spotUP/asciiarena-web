import Link from "next/link";
import { redirect } from "next/navigation";
import SiteLayout from "@/components/layout/SiteLayout";
import PasteForm from "@/components/paste/PasteForm";
import { listOwnPastes, pasteDate } from "@/lib/pasteDb";
import { getSession } from "@/lib/session";

export const dynamic = "force-dynamic";
export const metadata = { title: "Paste | aSCIIaRENA" };

export default async function PastePage() {
  const session = await getSession();
  if (!session?.user?.id) redirect(`/login?callbackUrl=${encodeURIComponent("/paste")}`);
  const own = await listOwnPastes(Number(session.user.id));

  return (
    <SiteLayout title="Paste">
      <PasteForm />
      {own.length > 0 && (
        <>
          <div className="header bg-header ap-1">YOUR PASTES</div>
          <div className="bg-secondary ap-1 amb-1">
            {own.map(p => (
              <div key={p.slug}>
                <span className="lightgrey">{pasteDate(p.created_at)}</span>{" "}
                <Link prefetch={false} href={`/paste/${p.slug}`} className="yellow">
                  {p.title}
                </Link>
              </div>
            ))}
          </div>
        </>
      )}
    </SiteLayout>
  );
}
