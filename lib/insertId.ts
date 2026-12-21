import { prisma } from "@/lib/db";
import type { Prisma } from "@/lib/generated/prisma/client";

/**
 * Run an INSERT and return the id it generated.
 *
 * LAST_INSERT_ID() is per connection, and outside a transaction every query
 * takes the next idle connection from the pool. Asking for it in a second,
 * separate query therefore reads another connection's last insert: 0, or the
 * id of an unrelated row. The transaction pins both queries to one connection.
 */
export async function insertReturningId(insert: Prisma.Sql): Promise<number> {
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw(insert);
    const rows = await tx.$queryRaw<{ id: number | bigint }[]>`SELECT LAST_INSERT_ID() AS id`;
    const id = Number(rows[0]?.id ?? 0);
    if (!id) throw new Error("LAST_INSERT_ID returned 0");
    return id;
  });
}
