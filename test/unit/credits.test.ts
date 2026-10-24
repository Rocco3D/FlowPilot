import fs from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { monthTotal, readLedger, recordSpend } from "../../src/core/credits.js";
import { setLocale } from "../../src/i18n/index.js";

let dir: string;
beforeEach(() => {
  setLocale("en");
  dir = path.join(process.cwd(), "temp", "tests", `credits-${process.pid}-${Date.now()}`);
  fs.mkdirSync(dir, { recursive: true });
});
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

const entry = (credits: number, at: Date) => ({
  jobId: "j",
  model: "m",
  credits,
  at: at.toISOString(),
});
describe("credits ledger", () => {
  it("appends and reads, skipping blank and corrupt lines", () => {
    const now = new Date(2026, 4, 10, 12);
    expect(readLedger(dir)).toEqual([]);
    recordSpend(entry(5, now), dir);
    fs.appendFileSync(path.join(dir, "credits.jsonl"), "\n{broken\n");
    recordSpend(entry(7, now), dir);
    expect(readLedger(dir).map((e) => e.credits)).toEqual([5, 7]);
  });

  it("sums only the same local month", () => {
    recordSpend(entry(5, new Date(2026, 4, 1, 12)), dir);
    recordSpend(entry(7, new Date(2026, 4, 28, 12)), dir);
    recordSpend(entry(100, new Date(2026, 3, 28, 12)), dir);
    recordSpend(entry(100, new Date(2025, 4, 15, 12)), dir);
    expect(monthTotal(new Date(2026, 4, 15), dir)).toBe(12);
  });
});
