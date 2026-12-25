// @vitest-environment jsdom
// The crew page reuses the artist release table without its Crew column.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import ArtistReleases from "@/app/artist/[nick]/ArtistReleases";

vi.mock("@/components/ui/ContentLink", () => ({
  default: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a>,
}));

const rows = [
  { colly_id: 1, filename: "aaa.txt", name: "A", year: 1996, crews: [], crew: null },
  { colly_id: 2, filename: "bbb.txt", name: "B", year: 1994, crews: [], crew: null },
  { colly_id: 3, filename: "ccc.txt", name: "C", year: 1999, crews: [], crew: null },
];

let root: Root;
const years = () =>
  [...document.querySelectorAll("span.lightgrey")].map((s) => s.textContent);
const header = (label: string) =>
  [...document.querySelectorAll("a.sort-header")].find((a) => a.textContent!.startsWith(label)) as HTMLAnchorElement;

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  document.body.innerHTML = '<div id="app"></div>';
  root = createRoot(document.getElementById("app")!);
  act(() =>
    root.render(
      <ArtistReleases rows={rows} acronym="" title="Releases" showCrew={false} initialSort="filename" initialOrder="asc" />,
    ),
  );
});
afterEach(() => act(() => root.unmount()));

it("sorts a crew's releases by year when the Release Date header is clicked", () => {
  expect(years()).toEqual(["1996", "1994", "1999"]);
  act(() => header("Release Date").click());
  expect(years()).toEqual(["1994", "1996", "1999"]);
  act(() => header("Release Date").click());
  expect(years()).toEqual(["1999", "1996", "1994"]);
});

it("has no Crew column and uses the given heading", () => {
  expect(header("Crew")).toBeUndefined();
  expect(document.querySelector("h2")!.textContent).toBe("Releases");
});
