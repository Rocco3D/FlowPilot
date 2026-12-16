import fs from "node:fs";
import path from "node:path";
import { createInterface } from "node:readline/promises";
import { Option, type Command } from "commander";
import { FlowPilotError } from "../../core/errors.js";
import type { Job, JobRequestInput, JobType } from "../../core/schemas.js";
import { t } from "../../i18n/index.js";
import { connect, show, type Ctx, type JsonOpt } from "../context.js";
import { acceptCost, generationCost, type CostRange } from "../cost.js";

interface GenerateOpts extends JsonOpt {
  prompt?: string;
  promptFile?: string;
  model?: string;
  ratio?: string;
  duration?: number;
  resolution?: string;
  thinking?: string;
  outputs?: number;
  startFrame?: string;
  endFrame?: string;
  ingredient?: string[];
  character?: string[];
  characterProject?: string;
  project?: string;
  newProject?: true | string;
  out?: string;
  upscale?: "original" | "1080p" | "4k";
  yes?: boolean;
  renameInFlow?: boolean;
  wait: boolean;
}

const TERMINAL = new Set(["done", "failed", "cancelled", "interrupted"]);

export function number(value: string): number {
  const n = Number(value);
  if (!Number.isFinite(n))
    throw new FlowPilotError("invalid_number", "cli.error.invalidNumber", { value });
  return n;
}

export function absolute(p: string | undefined): string | undefined {
  return p === undefined ? undefined : path.resolve(p);
}

export function readPrompt(opts: Pick<GenerateOpts, "prompt" | "promptFile">): string {
  if ((opts.prompt === undefined) === (opts.promptFile === undefined)) {
    throw new FlowPilotError("invalid_prompt", "cli.generate.promptExactlyOne");
  }
  if (opts.promptFile === undefined) return opts.prompt as string;
  try {
    return fs.readFileSync(path.resolve(opts.promptFile), "utf8");
  } catch (err) {
    throw new FlowPilotError("prompt_file_unreadable", "cli.generate.promptFileUnreadable", {
      path: path.resolve(opts.promptFile),
      reason: (err as Error).message,
    });
  }
}

function buildRequest(type: JobType, opts: GenerateOpts): JobRequestInput {
  const video = type === "video";
  return {
    type,
    prompt: readPrompt(opts),
    model: opts.model,
    ratio: opts.ratio,
    duration: video ? opts.duration : undefined,
    resolution: video ? opts.resolution : undefined,
    thinking:
      !video && opts.thinking !== undefined
        ? (opts.thinking.toLowerCase() as JobRequestInput["thinking"])
        : undefined,
    outputs: opts.outputs,
    startFrame: absolute(opts.startFrame),
    endFrame: video ? absolute(opts.endFrame) : undefined,
    ingredients: opts.ingredient?.map((p) => path.resolve(p)),
    characters: opts.character,
    characterProject: opts.characterProject,
    project: opts.project,
    newProject: opts.newProject,
    outDir: absolute(opts.out),
    upscale: opts.upscale,
    renameInFlow: opts.renameInFlow,
  };
}

/**
 * In a terminal, a job with neither --project nor --new-project asks whether to continue the most recent project or
 * start a new one. Enter continues, as a script without a terminal does.
 */
export async function askProject(
  client: Awaited<ReturnType<typeof connect>>,
  opts: Pick<GenerateOpts, "project" | "newProject">,
): Promise<true | string | undefined> {
  if (opts.project !== undefined || opts.newProject !== undefined) return undefined;
  if (!process.stdin.isTTY || !process.stdout.isTTY) return undefined;
  let recent: string | undefined;
  try {
    const projects = await client.listProjects();
    // With no project yet the job creates one anyway.
    if (projects.length === 0) return undefined;
    recent = projects[0]?.name;
  } catch (error) {
    // A running job holds the page: ask without the name.
    if (!(error instanceof FlowPilotError) || error.code !== "job_running") throw error;
  }
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  try {
    const answer = await rl.question(
      recent === undefined
        ? t("cli.generate.askProjectRecent")
        : t("cli.generate.askProject", { name: recent }),
    );
    if (!/^n/i.test(answer.trim())) return undefined;
    const name = (await rl.question(t("cli.generate.askProjectName"))).trim();
    return name === "" ? true : name;
  } finally {
    rl.close();
  }
}

async function waitForJob(
  client: Awaited<ReturnType<typeof connect>>,
  job: Job,
  opts: JsonOpt,
  ctx: Ctx,
): Promise<Job> {
  let last = "";
  for (;;) {
    if (job.status !== last) {
      last = job.status;
      if (!opts.json) console.log(t("cli.generate.status", { status: job.status }));
    }
    if (TERMINAL.has(job.status)) return job;
    await new Promise((r) => setTimeout(r, ctx.pollMs));
    job = await client.getJob(job.id);
  }
}

function register(program: Command, type: JobType, ctx: Ctx): void {
  const video = type === "video";
  const cmd = program
    .command(type)
    .description(t(`cli.${type}.description`))
    .option("--prompt <text>", t("cli.generate.promptOption"))
    .option("--prompt-file <path>", t("cli.generate.promptFileOption"))
    .option("--model <name>", t("cli.generate.modelOption"))
    .option("--ratio <ratio>", t("cli.generate.ratioOption"));
  if (video) {
    cmd
      .option("--duration <seconds>", t("cli.generate.durationOption"), number)
      .option("--resolution <resolution>", t("cli.generate.resolutionOption"));
  } else {
    cmd.option("--thinking <level>", t("cli.generate.thinkingOption"));
  }
  cmd
    .option("--outputs <n>", t("cli.generate.outputsOption"), number)
    .option("--start-frame <path>", t("cli.generate.startFrameOption"));
  if (video) cmd.option("--end-frame <path>", t("cli.generate.endFrameOption"));
  cmd
    .option("--ingredient <paths...>", t("cli.generate.ingredientOption"))
    .option("--character <names...>", t("cli.generate.characterOption"))
    .option("--character-project <name>", t("cli.generate.characterProjectOption"))
    .option("--project <name>", t("cli.generate.projectOption"))
    .option("--new-project [name]", t("cli.generate.newProjectOption"))
    .option("--out <dir>", t("cli.generate.outOption"))
    .option("--upscale <resolution>", t("cli.generate.upscaleOption"))
    .option("--yes", t("cli.cost.yesOption"))
    .option("--rename-in-flow", t("cli.generate.renameInFlowOption"))
    .addOption(new Option("--wait", t("cli.generate.waitOption")).default(true))
    .option("--no-wait", t("cli.generate.noWaitOption"))
    .option("--json", t("cli.jsonOption"))
    .action(async (opts: GenerateOpts, command: Command) => {
      const request = buildRequest(type, opts);
      const client = await connect(command);
      const newProject = await askProject(client, opts);
      if (newProject !== undefined) request.newProject = newProject;
      if (!(await acceptCost(await generationCost(client, request), opts.yes))) return;
      const job = await client.createJob(request);
      if (!opts.wait) {
        show(opts, job, () => t("cli.generate.queued", { id: job.id }));
        return;
      }
      await finishJob(client, job, opts, ctx);
    });
}

/** Waits for the job, then prints its files, or fails with its error. */
export async function finishJob(
  client: Awaited<ReturnType<typeof connect>>,
  job: Job,
  opts: JsonOpt,
  ctx: Ctx,
): Promise<void> {
  job = await waitForJob(client, job, opts, ctx);
  if (job.status !== "done") {
    throw new FlowPilotError(job.error?.code ?? job.status, "cli.generate.failed", {
      id: job.id,
      message: job.error?.message ?? job.status,
    });
  }
  show(opts, job, () =>
    [
      ...(job.note ? [job.note] : []),
      ...(job.sceneId ? [t("cli.generate.scene", { id: job.sceneId })] : []),
      ...job.results.map((r) => r.path),
    ].join("\n"),
  );
}

export function registerGenerate(program: Command, ctx: Ctx): void {
  register(program, "video", ctx);
  register(program, "image", ctx);
  program
    .command("retry")
    .description(t("cli.retry.description"))
    .argument("<id>", t("cli.job.idArgument"))
    .option("--yes", t("cli.cost.yesOption"))
    .addOption(new Option("--wait", t("cli.generate.waitOption")).default(true))
    .option("--no-wait", t("cli.generate.noWaitOption"))
    .option("--json", t("cli.jsonOption"))
    .action(
      async (id: string, opts: JsonOpt & { wait: boolean; yes?: boolean }, command: Command) => {
        const client = await connect(command);
        const [cost, text] = await retryCost(client, id);
        if (!(await acceptCost(cost, opts.yes, text))) return;
        const job = await client.retryJob(id);
        if (!opts.json) {
          const key = job.request.type === "download" ? "cli.retry.queued" : "cli.retry.spends";
          console.log(t(key, { id: job.id, of: id }));
        }
        if (!opts.wait) {
          if (opts.json) show(opts, job, () => "");
          return;
        }
        await finishJob(client, job, opts, ctx);
      },
    );
}

/**
 * What the retry of a failed job will cost: Flow's estimate recorded by the failed job when it got that far, else the
 * cost from the models; a download, a character or a change to a scene costs nothing, an edit or an extension has its own question.
 */
async function retryCost(
  client: Awaited<ReturnType<typeof connect>>,
  id: string,
): Promise<[CostRange | undefined, string?]> {
  const { request, credits } = await client.getJob(id);
  if (
    request.type === "download" ||
    request.type === "character" ||
    request.type === "add-clip" ||
    request.type === "scene-new" ||
    request.type === "scene-edit"
  ) {
    return [{ min: 0, max: 0 }];
  }
  if (request.type === "edit" || request.type === "extend") {
    return [undefined, t(`cli.${request.type}.ask`)];
  }
  if (credits !== undefined) return [{ min: credits, max: credits }];
  return [
    await generationCost(
      client,
      request.type === "continue" ? { ...request, type: "video", outputs: 1 } : request,
    ),
  ];
}
