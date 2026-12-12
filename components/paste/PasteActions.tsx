"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { deletePaste } from "@/app/actions/paste";
import { useToast } from "@/components/ui/ToastProvider";
import { actionErrorMessage } from "@/lib/staleDeployment";

export default function PasteActions({ slug, canDelete }: { slug: string; canDelete: boolean }) {
  const router = useRouter();
  const { toast } = useToast();
  const [busy, setBusy] = useState(false);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(`${location.origin}/paste/${slug}`);
      toast("[OK] Link copied.");
    } catch {
      toast("[!] Could not copy. Copy the link from the address bar.", "danger");
    }
  };

  const remove = async () => {
    if (busy || !confirm("Delete this paste? Its link stops working.")) return;
    setBusy(true);
    try {
      const r = await deletePaste(slug);
      if (r.success) {
        toast("[OK] Paste deleted.");
        router.push("/paste");
      } else {
        toast(`[!] ${r.error ?? "Could not delete the paste. Try again."}`, "danger");
      }
    } catch (err) {
      toast(`[!] ${actionErrorMessage(err, "Could not delete the paste. Try again.")}`, "danger");
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <button type="button" className="btn-secondary" onClick={copy}>
        COPY LINK
      </button>
      <a className="btn-secondary" href={`/paste/${slug}/raw`}>
        DOWNLOAD
      </a>
      {canDelete && (
        <button type="button" className="btn-secondary" onClick={remove} disabled={busy}>
          DELETE
        </button>
      )}
    </>
  );
}
