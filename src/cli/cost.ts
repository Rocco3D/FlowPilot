import { createInterface } from "node:readline/promises";
import { FlowPilotError } from "../core/errors.js";
import type { JobType, ModelInfo } from "../core/schemas.js";
import { t } from "../i18n/index.js";
import type { Client } from "./client.js";

/** What a job will cost, in credits: one figure, or a range when Flow's own selection decides it. */
export interface CostRange {
  min: number;
  max: number;
}

const sameName = (a: string, b: string) =>
  a.replace(/\s+/g, " ").trim().toLowerCase() === b.replace(/\s+/g, " ").trim().toLowerCase();

/**
 * The cost of a generation from the models Flow offers, as `flowpilot models` lists them. What the request leaves out
 * (the model, the resolution, the duration) is what Flow has selected, which only Flow knows: the range covers every
 * choice it could be.
 */
export function estimateCost(
  models: ModelInfo[],
  request: {
    type: JobType;
    model?: string;
    resolution?: string;
    duration?: number;
    outputs: number;
  },
): CostRange | undefined {
  const named = request.model;
  const candidates = models.filter(
    (m) => m.kind === request.type && (named === undefined || sameName(m.name, named)),
  );
  const costs = candidates.flatMap((m) => {
    if (typeof m.credits === "number") return [m.credits];
    // Keyed like "720p-8s", "720p" or "8s".
    return Object.entries(m.credits)
      .filter(([key]) => {
        const parts = key.split("-");
        const res = parts.find((p) => p.endsWith("p"));
        const dur = parts.find((p) => p.endsWith("s"));
        return (
          (request.resolution === undefined || res === undefined || res === request.resolution) &&
          (request.duration === undefined || dur === undefined || dur === `${request.duration}s`)
        );
      })
      .map(([, cost]) => cost);
  });
  if (costs.length === 0) return undefined;
  return {
    min: Math.min(...costs) * request.outputs,
    max: Math.max(...costs) * request.outputs,
  };
}

/** The cost of a generation, or undefined when Flow cannot be read now (a job is using it). */
export async function generationCost(
  client: Client,
  request: {
    type: JobType;
    model?: string;
    resolution?: string;
    duration?: number;
    outputs?: number;
  },
): Promise<CostRange | undefined> {
  const config = await client.getConfig();
  try {
    return estimateCost(await client.models(), {
      ...request,
      model:
        request.model ??
        (request.type === "video" ? config.defaultVideoModel : config.defaultImageModel),
      outputs: request.outputs ?? config.outputs,
    });
  } catch (error) {
    if (error instanceof FlowPilotError && error.code === "job_running") return undefined;
    throw error;
  }
}

/**
 * Tells the user what the job will cost and asks to go ahead; a job that costs nothing goes ahead without a question.
 * `yes` accepts without asking, and is the only way without a terminal. `text` replaces the question, for a cost Flow
 * does not show. Returns false when the user says no.
 */
export async function acceptCost(
  cost: CostRange | undefined,
  yes: boolean | undefined,
  text?: string,
): Promise<boolean> {
  if (text === undefined && cost?.max === 0) return true;
  if (yes) return true;
  if (!process.stdin.isTTY || !process.stdout.isTTY) {
    throw new FlowPilotError("confirm_required", "cli.cost.confirmRequired");
  }
  const question =
    text ??
    (cost === undefined
      ? t("cli.cost.askUnknown")
      : cost.min === cost.max
        ? t("cli.cost.ask", { cost: cost.max })
        : t("cli.cost.askRange", { min: cost.min, max: cost.max }));
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const answer = await rl.question(question).finally(() => rl.close());
  if (/^(s|si|sì|y|yes)$/i.test(answer.trim())) return true;
  console.log(t("cli.cost.cancelled"));
  return false;
}
