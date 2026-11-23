import { Option, type Command } from "commander";
import type { Upscale } from "../../core/schemas.js";
import { FlowPilotError } from "../../core/errors.js";
import { t } from "../../i18n/index.js";
import { connect, show, type Ctx, type JsonOpt } from "../context.js";
import { acceptCost, generationCost } from "../cost.js";
import { absolute, finishJob, number, readPrompt } from "./generate.js";

interface EditOpts extends JsonOpt {
  prompt?: string;
  promptFile?: string;
  project?: string;
  out?: string;
  upscale?: Upscale;
  from?: number;
  to?: number;
  ingredient?: string[];
  followUp?: boolean;
  download?: boolean;
  yes?: boolean;
  wait: boolean;
}

interface AddClipOpts extends JsonOpt {
  media?: string;
  file?: string;
  after?: number;
  project?: string;
  out?: string;
  download?: boolean;
  wait: boolean;
}

interface SceneOpts extends JsonOpt {
  trim?: number;
  start?: number;
  end?: number;
  move?: number;
  to?: number;
  remove?: number;
  title?: string;
  ratio?: "16:9" | "9:16";
  project?: string;
  wait: boolean;
}

interface ContinueOpts extends EditOpts {
  model?: string;
  ratio?: string;
  duration?: number;
  resolution?: string;
}

/** The options every command of this file shares. */
function common(cmd: Command): Command {
  return cmd
    .argument("<id>", t("cli.videoEdit.idArgument"))
    .option("--prompt <text>", t("cli.generate.promptOption"))
    .option("--prompt-file <path>", t("cli.generate.promptFileOption"))
    .option("--project <name>", t("cli.videoEdit.projectOption"))
    .option("--out <dir>", t("cli.generate.outOption"))
    .option("--yes", t("cli.cost.yesOption"));
}

function finishing(cmd: Command): Command {
  return cmd
    .addOption(new Option("--wait", t("cli.generate.waitOption")).default(true))
    .option("--no-wait", t("cli.generate.noWaitOption"))
    .option("--json", t("cli.jsonOption"));
}

export function registerVideoEdit(program: Command, ctx: Ctx): void {
  for (const kind of ["edit", "extend"] as const) {
    const cmd = common(program.command(kind).description(t(`cli.${kind}.description`)));
    // Flow exports a scene in one quality only.
    if (kind === "edit") {
      cmd
        .option("--upscale <resolution>", t("cli.generate.upscaleOption"))
        .option("--from <seconds>", t("cli.edit.fromOption"), number)
        .option("--to <seconds>", t("cli.edit.toOption"), number)
        .option("--ingredient <name...>", t("cli.edit.ingredientOption"))
        .option("--follow-up", t("cli.edit.followUpOption"))
        .option("--download", t("cli.edit.downloadOption"));
    } else cmd.option("--download", t("cli.extend.downloadOption"));
    finishing(cmd).action(async (id: string, opts: EditOpts, command: Command) => {
      const prompt = readPrompt(opts);
      // Flow shows no cost before an edit or an extension: the question gives the known figures.
      if (!(await acceptCost(undefined, opts.yes, t(`cli.${kind}.ask`)))) return;
      const client = await connect(command);
      const request = { mediaId: id, prompt, project: opts.project, outDir: absolute(opts.out) };
      const job = await (kind === "edit"
        ? client.editVideo({
            ...request,
            upscale: opts.upscale,
            from: opts.from,
            to: opts.to,
            ingredients: opts.ingredient,
            followUp: opts.followUp,
            download: opts.download,
          })
        : client.extendVideo({ ...request, download: opts.download }));
      if (!opts.wait) {
        show(opts, job, () => t("cli.generate.queued", { id: job.id }));
        return;
      }
      await finishJob(client, job, opts, ctx);
    });
  }

  finishing(
    common(program.command("continue").description(t("cli.continue.description")))
      .option("--upscale <resolution>", t("cli.generate.upscaleOption"))
      .option("--model <name>", t("cli.generate.modelOption"))
      .option("--ratio <ratio>", t("cli.generate.ratioOption"))
      .option("--duration <seconds>", t("cli.generate.durationOption"), number)
      .option("--resolution <resolution>", t("cli.generate.resolutionOption")),
  ).action(async (id: string, opts: ContinueOpts, command: Command) => {
    const prompt = readPrompt(opts);
    const client = await connect(command);
    const cost = await generationCost(client, {
      type: "video",
      model: opts.model,
      resolution: opts.resolution,
      duration: opts.duration,
      outputs: 1,
    });
    if (!(await acceptCost(cost, opts.yes))) return;
    const job = await client.continueVideo({
      mediaId: id,
      prompt,
      model: opts.model,
      ratio: opts.ratio,
      duration: opts.duration,
      resolution: opts.resolution,
      project: opts.project,
      outDir: absolute(opts.out),
      upscale: opts.upscale,
    });
    if (!opts.wait) {
      show(opts, job, () => t("cli.generate.queued", { id: job.id }));
      return;
    }
    await finishJob(client, job, opts, ctx);
  });

  program
    .command("add-clip")
    .description(t("cli.addClip.description"))
    .argument("<id>", t("cli.addClip.idArgument"))
    .option("--media <id>", t("cli.addClip.mediaOption"))
    .option("--file <path>", t("cli.addClip.fileOption"))
    .option("--after <n>", t("cli.addClip.afterOption"), number)
    .option("--project <name>", t("cli.videoEdit.projectOption"))
    .option("--out <dir>", t("cli.generate.outOption"))
    .option("--download", t("cli.addClip.downloadOption"))
    .addOption(new Option("--wait", t("cli.generate.waitOption")).default(true))
    .option("--no-wait", t("cli.generate.noWaitOption"))
    .option("--json", t("cli.jsonOption"))
    .action(async (id: string, opts: AddClipOpts, command: Command) => {
      if ((opts.media === undefined) === (opts.file === undefined)) {
        throw new FlowPilotError("invalid_clip", "cli.addClip.oneSource");
      }
      // It costs nothing: no question.
      const client = await connect(command);
      const job = await client.addClip({
        mediaId: id,
        media: opts.media,
        file: absolute(opts.file),
        after: opts.after,
        project: opts.project,
        outDir: absolute(opts.out),
        download: opts.download,
      });
      if (!opts.wait) {
        show(opts, job, () => t("cli.generate.queued", { id: job.id }));
        return;
      }
      await finishJob(client, job, opts, ctx);
    });

  program
    .command("scene-new")
    .description(t("cli.sceneNew.description"))
    .argument("<id>", t("cli.sceneNew.idArgument"))
    .option("--project <name>", t("cli.videoEdit.projectOption"))
    .addOption(new Option("--wait", t("cli.generate.waitOption")).default(true))
    .option("--no-wait", t("cli.generate.noWaitOption"))
    .option("--json", t("cli.jsonOption"))
    .action(
      async (id: string, opts: JsonOpt & { project?: string; wait: boolean }, command: Command) => {
        const client = await connect(command);
        const job = await client.createScene({ mediaId: id, project: opts.project });
        if (!opts.wait) {
          show(opts, job, () => t("cli.generate.queued", { id: job.id }));
          return;
        }
        await finishJob(client, job, opts, ctx);
      },
    );

  program
    .command("scene")
    .description(t("cli.scene.description"))
    .argument("<id>", t("cli.scene.idArgument"))
    .option("--trim <n>", t("cli.scene.trimOption"), number)
    .option("--start <seconds>", t("cli.scene.startOption"), number)
    .option("--end <seconds>", t("cli.scene.endOption"), number)
    .option("--move <n>", t("cli.scene.moveOption"), number)
    .option("--to <n>", t("cli.scene.toOption"), number)
    .option("--remove <n>", t("cli.scene.removeOption"), number)
    .option("--title <text>", t("cli.scene.titleOption"))
    .option("--ratio <ratio>", t("cli.scene.ratioOption"))
    .option("--project <name>", t("cli.videoEdit.projectOption"))
    .addOption(new Option("--wait", t("cli.generate.waitOption")).default(true))
    .option("--no-wait", t("cli.generate.noWaitOption"))
    .option("--json", t("cli.jsonOption"))
    .action(async (id: string, opts: SceneOpts, command: Command) => {
      if ((opts.move === undefined) !== (opts.to === undefined)) {
        throw new FlowPilotError("invalid_scene", "cli.scene.moveTo");
      }
      if (opts.trim !== undefined && opts.start === undefined && opts.end === undefined) {
        throw new FlowPilotError("invalid_scene", "cli.scene.trimSeconds");
      }
      if (opts.ratio !== undefined && opts.ratio !== "16:9" && opts.ratio !== "9:16") {
        throw new FlowPilotError("invalid_scene", "cli.scene.ratio");
      }
      const client = await connect(command);
      const job = await client.editScene({
        sceneId: id,
        project: opts.project,
        ...(opts.trim !== undefined
          ? { trim: { clip: opts.trim, start: opts.start, end: opts.end } }
          : {}),
        ...(opts.move !== undefined && opts.to !== undefined
          ? { move: { from: opts.move, to: opts.to } }
          : {}),
        remove: opts.remove,
        title: opts.title,
        ratio: opts.ratio,
      });
      if (!opts.wait) {
        show(opts, job, () => t("cli.generate.queued", { id: job.id }));
        return;
      }
      await finishJob(client, job, opts, ctx);
    });
}
