import fs from "node:fs";
import path from "node:path";
import { FlowPilotError } from "./errors.js";
import { dataDir } from "./paths.js";

export interface LedgerEntry {
  jobId: string;
  model: string;
  /** The cost Flow showed before the submit. */
  credits: number;
  at: string;
  /** The Flow balance read after the job. */
  balance?: number;
  /** Credits actually spent: the balance before the job minus `balance`. */
  spent?: number;
}

export interface SpendLimits {
  maxCreditsPerJob: number;
  monthlyCreditLimit: number;
  confirm?: boolean;
  date?: Date;
  dir?: string;
}

function ledgerFile(dir: string): string {
  return path.join(dir, "credits.jsonl");
}

export function recordSpend(entry: LedgerEntry, dir: string = dataDir()): void {
  fs.mkdirSync(dir, { recursive: true });
  fs.appendFileSync(ledgerFile(dir), `${JSON.stringify(entry)}\n`);
}

/** Writes the balance seen after a job, and what it says was spent, next to the estimate of that job. */
export function annotateSpend(
  jobId: string,
  observed: { balance: number; spent?: number },
  dir: string = dataDir(),
): void {
  const entries = readLedger(dir).map((e) => (e.jobId === jobId ? { ...e, ...observed } : e));
  const tmp = `${ledgerFile(dir)}.tmp`;
  fs.writeFileSync(tmp, entries.map((e) => `${JSON.stringify(e)}\n`).join(""));
  fs.renameSync(tmp, ledgerFile(dir));
}

export function readLedger(dir: string = dataDir()): LedgerEntry[] {
  let raw: string;
  try {
    raw = fs.readFileSync(ledgerFile(dir), "utf8");
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw err;
  }
  const entries: LedgerEntry[] = [];
  for (const line of raw.split("\n")) {
    if (!line.trim()) continue;
    try {
      entries.push(JSON.parse(line) as LedgerEntry);
    } catch {
      // Skip a corrupt line.
    }
  }
  return entries;
}

function monthEntries(date: Date, dir?: string): LedgerEntry[] {
  return readLedger(dir).filter((e) => {
    const at = new Date(e.at);
    return at.getFullYear() === date.getFullYear() && at.getMonth() === date.getMonth();
  });
}

/** Credits spent this month: what the balance says when it is known, else the estimate. */
export function monthTotal(date: Date = new Date(), dir?: string): number {
  return monthEntries(date, dir).reduce((sum, e) => sum + (e.spent ?? e.credits), 0);
}

/** The estimates of this month's jobs alone, to compare with `monthTotal`. */
export function monthEstimate(date: Date = new Date(), dir?: string): number {
  return monthEntries(date, dir).reduce((sum, e) => sum + e.credits, 0);
}

/**
 * A per-job limit can only lower the configured one. Raising it past what the user configured needs
 * `confirm`, so a limit typed on the command line is never a way around the limit in `config.json`.
 */
export function jobLimit(configured: number, requested?: number): number {
  return requested === undefined ? configured : Math.min(requested, configured);
}

export function checkSpend(
  cost: number,
  { maxCreditsPerJob, monthlyCreditLimit, confirm = false, date, dir }: SpendLimits,
): { monthTotal: number; remaining: number } {
  if (cost > maxCreditsPerJob && !confirm) {
    throw new FlowPilotError("credits_over_job_limit", "core.credits.overJobLimit", {
      cost,
      limit: maxCreditsPerJob,
    });
  }
  const spent = monthTotal(date, dir);
  if (spent + cost > monthlyCreditLimit && !confirm) {
    throw new FlowPilotError("credits_over_monthly_limit", "core.credits.overMonthlyLimit", {
      spent,
      cost,
      limit: monthlyCreditLimit,
    });
  }
  return { monthTotal: spent, remaining: monthlyCreditLimit - spent - cost };
}
