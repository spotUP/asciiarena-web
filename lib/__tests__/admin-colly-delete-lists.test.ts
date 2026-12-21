import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

const { cached, revalidateTag, broadcast, queryRaw } = vi.hoisted(() => ({
  cached: [] as string[][],
  revalidateTag: vi.fn(),
  broadcast: vi.fn(),
  queryRaw: vi.fn(),
}));

vi.mock("next/cache", () => ({
  revalidateTag,
  unstable_cache: (fn: unknown, _key: string[], options: { tags?: string[] }) => {
    cached.push(options.tags ?? []);
    return fn;
  },
}));
vi.mock("@/lib/live", () => ({ broadcast }));
vi.mock("@/lib/auth", () => ({ auth: async () => ({ user: { id: "1", rank: "Admin" } }) }));
vi.mock("@/lib/db", () => ({ prisma: { $queryRaw: queryRaw, $executeRaw: vi.fn() } }));
vi.mock("@/components/widgets/LiveRefresh", () => ({ default: () => null }));

import { DELETE } from "@/app/api/admin/collys/route";

const remove = () =>
  DELETE(new NextRequest("http://localhost/api/admin/collys", { method: "DELETE", body: JSON.stringify({ id: 7 }) }));

describe("deleting a colly", () => {
  beforeEach(() => vi.clearAllMocks());

  it("expires every cached colly list, then tells open pages to refresh", async () => {
    await import("@/components/widgets/LatestCollys");
    await import("@/components/widgets/TopCollys");
    await import("@/components/widgets/MostViewedCollys");
    await import("@/components/widgets/home/LatestReleasesStatic");
    queryRaw.mockResolvedValue([{ filename: "no-such-colly.txt", uploader_id: 1, filesize: 10 }]);

    expect((await remove()).status).toBe(200);

    const expired = revalidateTag.mock.calls.filter(c => c[1]?.expire === 0).map(c => c[0]);
    expect(cached).toHaveLength(4);
    for (const tags of cached) expect(tags.some(t => expired.includes(t))).toBe(true);
    expect(broadcast).toHaveBeenCalledWith("site:releases", { type: "deleted" });
    expect(broadcast.mock.invocationCallOrder[0]).toBeGreaterThan(revalidateTag.mock.invocationCallOrder.at(-1)!);
  });

  it("leaves the caches alone when the colly does not exist", async () => {
    queryRaw.mockResolvedValue([]);
    expect((await remove()).status).toBe(404);
    expect(revalidateTag).not.toHaveBeenCalled();
  });
});
