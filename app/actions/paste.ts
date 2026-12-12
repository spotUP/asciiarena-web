"use server";

import { randomBytes } from "crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { getSession } from "@/lib/session";
import { checkRateLimit } from "@/lib/rateLimit";
import { normalizeMessageText } from "@/lib/normalizeText";
import { FONTS } from "@/lib/ansilove";
import { canModerate } from "@/lib/forum/rules";
import { MAX_ANSI_B64_LEN } from "@/lib/forum/types";
import { MAX_PASTE_TITLE, pasteProblem, type PasteArt } from "@/lib/paste";
import { sameUserId } from "@/lib/userId";

type Result = { success: boolean; error?: string; slug?: string };

const input = z.object({
  title: z.string().trim().max(MAX_PASTE_TITLE).transform(normalizeMessageText),
  font: z.string().refine(f => FONTS.some(o => o.value === f)).nullable(),
  art: z.discriminatedUnion("kind", [
    z.object({
      kind: z.literal("ascii"),
      // Tabs and line feeds are the only control characters text art needs.
      content: z.string().max(MAX_ANSI_B64_LEN).transform(s => s.replace(/[\x00-\x08\x0b-\x1f\x7f]/g, "")),
    }),
    z.object({
      kind: z.literal("ansi"),
      content: z.string().max(MAX_ANSI_B64_LEN + 4).regex(/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/),
    }),
  ]),
});

export async function createPaste(title: string, font: string | null, art: PasteArt): Promise<Result> {
  const session = await getSession();
  if (!session?.user?.id) return { success: false, error: "Log in to paste." };
  const userId = Number(session.user.id);

  const parsed = input.safeParse({ title, font, art });
  if (!parsed.success) return { success: false, error: "The art could not be read. Check the title and the size." };
  const problem = pasteProblem(parsed.data.art);
  if (problem) return { success: false, error: problem };

  if (!checkRateLimit(`paste:${userId}`, 10, 10 * 60_000)) {
    return { success: false, error: "Too many pastes. Wait a few minutes." };
  }

  // Hex, not base64url: the column's collation ignores case.
  const slug = randomBytes(8).toString("hex");
  await prisma.pastes.create({
    data: {
      slug,
      user_id: userId,
      title: parsed.data.title || "Untitled",
      kind: parsed.data.art.kind,
      content: parsed.data.art.content,
      font: parsed.data.font,
      created_at: Math.floor(Date.now() / 1000),
    },
  });
  return { success: true, slug };
}

export async function deletePaste(slug: string): Promise<Result> {
  const session = await getSession();
  if (!session?.user?.id) return { success: false, error: "Log in first." };
  const parsed = z.string().regex(/^[0-9a-f]{16}$/).safeParse(slug);
  if (!parsed.success) return { success: false, error: "Paste not found." };

  const userId = Number(session.user.id);
  const paste = await prisma.pastes.findFirst({
    where: { slug: parsed.data, deleted_at: null },
    select: { id: true, user_id: true },
  });
  if (!paste) return { success: false, error: "Paste not found." };
  if (!sameUserId(paste.user_id, userId) && !canModerate({ userId, rank: session.user.rank ?? null })) {
    return { success: false, error: "You can only delete your own pastes." };
  }

  await prisma.pastes.update({
    where: { id: paste.id },
    data: { deleted_at: Math.floor(Date.now() / 1000), deleted_by_id: userId },
  });
  revalidatePath(`/paste/${parsed.data}`);
  return { success: true };
}
