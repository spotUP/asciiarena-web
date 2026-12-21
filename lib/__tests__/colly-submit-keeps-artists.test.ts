// Reported 2026-12-21: a colly was uploaded with an artist, and the artist was
// gone afterwards. The upload read LAST_INSERT_ID() in a separate query, which
// the pool runs on another connection, so the artist was linked to the wrong id.
//
// This drives the real POST route against a fake database that behaves like the
// mariadb pool: every query outside a transaction takes the next connection,
// and LAST_INSERT_ID() is remembered per connection.

import { mkdtempSync, rmSync } from "fs";
import { tmpdir } from "os";
import path from "path";
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => {
  // Stale ids left behind by earlier, unrelated inserts on each connection.
  const connections = [{ last: 11 }, { last: 22 }, { last: 33 }, { last: 44 }];
  const state = {
    turn: 0,
    nextId: 5000,
    artists: new Map<string, number>(),
    crews: new Map<string, number>(),
    collys: new Map<string, number>(),
    artistLinks: [] as unknown[][],
    crewLinks: [] as unknown[][],
  };
  type Query = { sql: string; values: unknown[] };
  const parse = (query: unknown, rest: unknown[]): Query =>
    Array.isArray(query)
      ? { sql: (query as string[]).join("?"), values: rest }
      : (query as Query);

  const run = (conn: { last: number }, { sql, values }: Query): unknown => {
    const insert = (table: Map<string, number>, key: unknown) => {
      conn.last = state.nextId++;
      table.set(String(key), conn.last);
      return 1;
    };
    const find = (table: Map<string, number>) => {
      const id = table.get(String(values[0]));
      return id ? [{ id }] : [];
    };
    if (sql.includes("LAST_INSERT_ID()")) return [{ id: conn.last, rowid: conn.last }];
    if (sql.includes("INTO artists_collys")) return state.artistLinks.push(values);
    if (sql.includes("INTO collys_crews")) return state.crewLinks.push(values);
    if (sql.includes("INSERT INTO collys")) return insert(state.collys, values[1]);
    if (sql.includes("INSERT INTO artists")) return insert(state.artists, values[0]);
    if (sql.includes("INSERT INTO crews")) return insert(state.crews, values[0]);
    if (sql.includes("FROM artists")) return find(state.artists);
    if (sql.includes("FROM crews")) return find(state.crews);
    if (sql.includes("count(*)")) return [{ cnt: 0 }];
    return 1;
  };
  const client = (pick: () => { last: number }) => {
    const query = async (q: unknown, ...rest: unknown[]) => run(pick(), parse(q, rest));
    return { $queryRaw: query, $executeRaw: query };
  };
  const nextConnection = () => connections[state.turn++ % connections.length];
  const prisma = {
    ...client(nextConnection),
    $transaction: async (fn: (tx: unknown) => Promise<unknown>) => {
      const pinned = nextConnection();
      return fn(client(() => pinned));
    },
  };
  return { state, prisma };
});

vi.mock("@/lib/db", () => ({ prisma: db.prisma }));
vi.mock("@/lib/auth", () => ({ auth: async () => ({ user: { id: "1", name: "Spot" } }) }));
vi.mock("next/cache", () => ({ revalidateTag: vi.fn() }));
vi.mock("@/lib/live", () => ({ broadcast: vi.fn() }));
vi.mock("@/lib/activity", () => ({ broadcastActivityIfAllowed: vi.fn() }));
vi.mock("@/lib/collyLogoIndex", () => ({ indexColly: vi.fn(), loadEntityDicts: vi.fn() }));
vi.mock("@/lib/utils", async (original) => ({
  ...(await original<typeof import("@/lib/utils")>()),
  notifyDiscord: vi.fn(),
}));

import { POST } from "@/app/api/collys/route";

let dir: string;

beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), "colly-submit-"));
  vi.stubEnv("COLLECTIONS_PATH", dir);
  const { state } = db;
  state.turn = 0;
  for (const table of [state.artists, state.crews, state.collys]) table.clear();
  state.artistLinks.length = 0;
  state.crewLinks.length = 0;
});

afterEach(() => {
  vi.unstubAllEnvs();
  rmSync(dir, { recursive: true, force: true });
});

async function upload(artists: string[], crews: string[]) {
  const form = new FormData();
  form.append("filename", new File(["ascii art"], "TEST-1.TXT"));
  form.append("name", "Test colly");
  artists.forEach((a) => form.append("artistname[]", a));
  crews.forEach((c) => form.append("crewname[]", c));
  const request = new NextRequest("http://localhost/api/collys", { method: "POST" });
  request.formData = async () => form;
  return POST(request);
}

describe("uploading a colly", () => {
  it("links an existing artist and crew to the new colly", async () => {
    db.state.artists.set("Mortimer Twang", 700);
    db.state.crews.set("Divine Stylers", 800);

    expect((await upload(["Mortimer Twang"], ["Divine Stylers"])).status).toBe(201);

    const collyId = db.state.collys.get("TEST-1.TXT");
    expect(db.state.artistLinks).toEqual([[collyId, 700]]);
    expect(db.state.crewLinks).toEqual([[collyId, 800]]);
  });

  it("links artists and crews created by the upload itself", async () => {
    expect((await upload(["New One", "New Two"], ["New Crew"])).status).toBe(201);

    const { state } = db;
    const collyId = state.collys.get("TEST-1.TXT");
    expect(state.artistLinks).toEqual([
      [collyId, state.artists.get("New One")],
      [collyId, state.artists.get("New Two")],
    ]);
    expect(state.crewLinks).toEqual([[collyId, state.crews.get("New Crew")]]);
  });
});
