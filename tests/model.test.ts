import { expect, test } from "vitest";
import { adjacent, guest, slugify, draft, local, date } from "../src/model";
const row = Array.from({ length: 6 }, (_, i) => ({
  kind: "seat",
  section: "A",
  key: "A" + (i + 1),
  x: i * 43,
  y: 50,
  extra: 0,
  angle: 0,
  blocked: i === 1,
  accessible: false,
}));
test("skips blocked and held seats", () =>
  expect(adjacent(row, { A3: "held" }, 3)).toEqual(["A4", "A5", "A6"]));
test("never recommends a group across an aisle", () =>
  expect(adjacent(row, { A4: "confirmed" }, 3)).toEqual([]));
test("cannot merge adjacent sections", () =>
  expect(
    adjacent(
      row.map((s, i) => (i === 4 ? { ...s, section: "B" } : s)),
      {},
      3,
    ),
  ).toEqual([]));
test("rejects malformed contact records", () =>
  expect(
    guest.safeParse({ name: "    ", email: "xx", consent: true, seat: "" })
      .success,
  ).toBe(false));
test("new drafts require full attendance and no grace", () =>
  expect(draft("org").settings).toMatchObject({
    threshold: 100,
    grace: 0,
    certify: true,
  }));
test("canonical slugs", () =>
  expect(slugify("  Tech & Design 2027!")).toBe("tech-design-2027"));
test("local date input round trip", () =>
  expect(local(date("2027-02-03T13:40"))).toBe("2027-02-03T13:40"));
