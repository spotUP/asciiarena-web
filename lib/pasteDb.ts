import { cache } from "react";
import { prisma } from "@/lib/db";
import type { PasteArt } from "@/lib/paste";

/** Cached per request: the page and its metadata both need it. */
export const getPaste = cache(async (slug: string) => {
  if (!/^[0-9a-f]{16}$/.test(slug)) return null;
  const row = await prisma.pastes.findFirst({ where: { slug, deleted_at: null } });
  if (!row) return null;
  const author = await prisma.users.findUnique({ where: { id: row.user_id }, select: { nick: true } });
  const art: PasteArt = { kind: row.kind === "ansi" ? "ansi" : "ascii", content: row.content };
  return { slug, userId: row.user_id, nick: author?.nick ?? null, title: row.title, font: row.font, createdAt: row.created_at, art };
});

export function listOwnPastes(userId: number) {
  return prisma.pastes.findMany({
    where: { user_id: userId, deleted_at: null },
    orderBy: { id: "desc" },
    take: 50,
    select: { slug: true, title: true, created_at: true },
  });
}

export function pasteDate(unix: number): string {
  return new Date(unix * 1000).toISOString().slice(0, 16).replace("T", " ");
}
