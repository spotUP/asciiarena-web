import { z } from "zod";
import { NextRequest } from "next/server";
import { revalidateTag } from "next/cache";
import { unlinkSync, existsSync } from "fs";
import path from "path";
import { prisma } from "@/lib/db";
import { auth } from "@/lib/auth";
import { apiError, apiOk } from "@/lib/utils";
import { broadcast } from "@/lib/live";
import { writeLogoEdit } from "@/lib/collyLogoWrite";
import { collyPatchSchema } from "@/lib/adminCollyPatch";

const deleteSchema = z.object({
  id: z.number().int().positive(),
});


interface CollyRow {
  id: number;
  filename: string;
  name: string | null;
  year: number | null;
  month: number | null;
  day: number | null;
  type: string | null;
  file_id: string | null;
  artists: string | null;
  crews: string | null;
  broken: number | null;
  broken_comment: string | null;
  uploader: string | null;
  render_font: string | null;
  render_fg: string | null;
  render_bg: string | null;
  soundtrack: string | null;
  total_count: bigint;
}

export async function GET(request: NextRequest) {
  const session = await auth();
  if ((session?.user as { rank?: string } | undefined)?.rank !== "Admin") return apiError("Forbidden", 403);

  const { searchParams } = request.nextUrl;
  const q = searchParams.get("q") ?? "";
  const broken = searchParams.get("broken") === "1";

  // Saved logo map for one colly (manual rows) -> the visual editor seeds from this.
  const logosId = Number(searchParams.get("logos") ?? "");
  if (Number.isFinite(logosId) && logosId > 0) {
    const rows = await prisma.colly_logos.findMany({
      where: { colly_id: logosId, manual: 1 },
      orderBy: { position: "asc" },
      select: { start_line: true, end_line: true, label: true },
    });
    return apiOk(rows.map((r) => ({
      line: r.start_line + 1,
      end: r.end_line != null ? r.end_line + 1 : undefined,
      caption: r.label,
    })));
  }

  let rows: CollyRow[];

  if (broken) {
    rows = await prisma.$queryRaw<CollyRow[]>`
      SELECT id, filename, name, year, month, day, type, file_id, broken, broken_comment, uploader,
             render_font, render_fg, render_bg, soundtrack,
             (SELECT GROUP_CONCAT(a.nick ORDER BY a.nick SEPARATOR ', ')
              FROM artists_collys ac JOIN artists a ON a.id = ac.artist_id
              WHERE ac.colly_id = collys.id) AS artists,
             (SELECT GROUP_CONCAT(cr.name ORDER BY cr.name SEPARATOR ', ')
              FROM collys_crews cc JOIN crews cr ON cr.id = cc.crew_id
              WHERE cc.colly_id = collys.id) AS crews,
             COUNT(*) OVER() AS total_count
      FROM collys WHERE broken > 0 ORDER BY broken DESC LIMIT 100
    `;
  } else if (q) {
    const like = `%${q}%`;
    rows = await prisma.$queryRaw<CollyRow[]>`
      SELECT id, filename, name, year, month, day, type, file_id, broken, broken_comment, uploader,
             render_font, render_fg, render_bg, soundtrack,
             (SELECT GROUP_CONCAT(a.nick ORDER BY a.nick SEPARATOR ', ')
              FROM artists_collys ac JOIN artists a ON a.id = ac.artist_id
              WHERE ac.colly_id = c.id) AS artists,
             (SELECT GROUP_CONCAT(cr.name ORDER BY cr.name SEPARATOR ', ')
              FROM collys_crews cc JOIN crews cr ON cr.id = cc.crew_id
              WHERE cc.colly_id = c.id) AS crews,
             COUNT(*) OVER() AS total_count
      FROM collys c WHERE filename LIKE ${like} OR name LIKE ${like}
      ORDER BY filename ASC LIMIT 50
    `;
  } else {
    return apiOk([]);
  }

  return apiOk(rows.map(r => ({ ...r, total_count: Number(r.total_count) })));
}

export async function PATCH(request: NextRequest) {
  const session = await auth();
  if ((session?.user as { rank?: string } | undefined)?.rank !== "Admin") return apiError("Forbidden", 403);

  const rawPatchBody = await request.json().catch(() => ({}));
  const patchParsed = collyPatchSchema.safeParse(rawPatchBody);
  if (!patchParsed.success) return apiError("Invalid request: " + patchParsed.error.issues[0]?.message, 400);
  const { id, filename, name, year, month, day, type, file_id, artistNames, crewNames, broken, broken_comment, render_font, render_fg, render_bg, soundtrack, logos } = patchParsed.data;

  // A logo edit is attributed to whoever made it, admin included, so the id has
  // to be known before anything is written -- checked here rather than mid-PATCH
  // so a session without one cannot leave the colly half-updated.
  const adminUserId = Number((session?.user as { id?: string } | undefined)?.id);
  if (logos && (!Number.isFinite(adminUserId) || adminUserId <= 0)) return apiError("Unauthorized", 401);

  await prisma.$executeRaw`
    UPDATE collys SET
      filename = COALESCE(${filename ?? null}, filename),
      name = COALESCE(${name ?? null}, name),
      year = COALESCE(${year ?? null}, year),
      month = COALESCE(${month ?? null}, month),
      day = COALESCE(${day ?? null}, day),
      type = COALESCE(${type ?? null}, type),
      file_id = COALESCE(${file_id ?? null}, file_id),
      broken = COALESCE(${broken ?? null}, broken),
      broken_comment = ${broken_comment ?? null}
    WHERE id = ${id}
  `;

  // Render fields are direct-assigned, so an empty value clears the per-colly
  // override (falls back to viewer/default). Only touched when the field is
  // present in the payload, so partial PATCHes (e.g. the broken toggle) never
  // wipe them. "" -> null = cleared.
  if (render_font !== undefined) await prisma.$executeRaw`UPDATE collys SET render_font = ${render_font || null} WHERE id = ${id}`;
  if (render_fg !== undefined) await prisma.$executeRaw`UPDATE collys SET render_fg = ${render_fg || null} WHERE id = ${id}`;
  if (render_bg !== undefined) await prisma.$executeRaw`UPDATE collys SET render_bg = ${render_bg || null} WHERE id = ${id}`;
  if (soundtrack !== undefined) await prisma.$executeRaw`UPDATE collys SET soundtrack = ${soundtrack || null} WHERE id = ${id}`;

  // Logo map: the same write the public tagging route makes, so an admin's
  // re-curation is snapshotted like anyone else's edit and attributed to them.
  //
  // Writing `colly_logos` directly here instead would leave the catalog ahead
  // of the newest snapshot: the tagging panel seeds from that snapshot, so the
  // next member save would silently overwrite the admin's map with a stale one
  // and preserve nothing. (The baseline snapshot cannot catch it -- a colly
  // that already has snapshots never takes another baseline.) The public
  // endpoint's rate limit lives in that route, not in `writeLogoEdit`, so an
  // admin edit is not throttled.
  if (logos) await writeLogoEdit(id, adminUserId, logos);

  if (artistNames) {
    await prisma.$executeRaw`DELETE FROM artists_collys WHERE colly_id = ${id}`;
    for (const artistName of artistNames) {
      await prisma.$executeRaw`
        INSERT IGNORE INTO artists_collys (artist_id, colly_id)
        SELECT artists.id, ${id} FROM artists WHERE artists.nick = ${artistName}
      `;
    }
  }

  if (crewNames) {
    await prisma.$executeRaw`DELETE FROM collys_crews WHERE colly_id = ${id}`;
    for (const crewName of crewNames) {
      await prisma.$executeRaw`
        INSERT IGNORE INTO collys_crews (colly_id, crew_id)
        SELECT ${id}, crews.id FROM crews WHERE crews.name = ${crewName}
      `;
    }
  }

  // Whenever broken state could have changed, ping the moderation badge so
  // it re-fetches its count. Cheap signal — receivers just re-poll.
  if (broken !== undefined) {
    broadcast("site:moderation", { type: "broken-changed", collyId: id, broken });
  }
  return apiOk({ status: true });
}

export async function DELETE(request: NextRequest) {
  const session = await auth();
  if ((session?.user as { rank?: string } | undefined)?.rank !== "Admin") return apiError("Forbidden", 403);

  const rawDeleteBody = await request.json().catch(() => ({}));
  const deleteParsed = deleteSchema.safeParse(rawDeleteBody);
  if (!deleteParsed.success) return apiError("Invalid request: " + deleteParsed.error.issues[0]?.message, 400);
  const body = deleteParsed.data;

  const rows = await prisma.$queryRaw<{ filename: string; uploader_id: number | null; filesize: number | null }[]>`
    SELECT filename, uploader_id, filesize FROM collys WHERE id = ${body.id}
  `;
  if (!rows[0]) return apiError("Not found", 404);

  const { filename, uploader_id, filesize } = rows[0];
  const collectionsPath = process.env.COLLECTIONS_PATH ?? path.join(process.cwd(), "collections");
  const dirname = filename.replace(/\.[^.]+$/, "");
  const filePath = path.join(collectionsPath, dirname, filename);
  const dizPath = `${filePath}.diz`;

  for (const f of [filePath, dizPath]) {
    try { if (existsSync(f)) unlinkSync(f); } catch { /* ignore */ }
  }

  await prisma.$executeRaw`DELETE FROM comments WHERE colly_id = ${body.id}`;
  await prisma.$executeRaw`DELETE FROM artists_collys WHERE colly_id = ${body.id}`;
  await prisma.$executeRaw`DELETE FROM collys_crews WHERE colly_id = ${body.id}`;
  await prisma.$executeRaw`DELETE FROM favourites WHERE colly_id = ${body.id}`;
  await prisma.$executeRaw`DELETE FROM collys WHERE id = ${body.id}`;

  if (uploader_id && filesize) {
    await prisma.$executeRaw`
      UPDATE users SET uploaded = GREATEST(0, uploaded - ${filesize}) WHERE id = ${uploader_id}
    `;
  }

  // Expire at once: the "default" profile would serve the deleted colly one
  // more time, to exactly the refresh the broadcast triggers.
  for (const tag of ["latest-collys", "site:stats", "site:top-uploaders", "site:most-viewed"]) {
    revalidateTag(tag, { expire: 0 });
  }
  broadcast("site:releases", { type: "deleted" });

  return apiOk({ status: true });
}
