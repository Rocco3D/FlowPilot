import path from "node:path";
import { Option, type Command } from "commander";
import type { CharacterRequest } from "../../core/schemas.js";
import { t } from "../../i18n/index.js";
import { connect, show, type Ctx, type JsonOpt } from "../context.js";
import { askProject, finishJob } from "./generate.js";

interface CharacterOpts extends JsonOpt {
  description?: string;
  image?: string;
  fromMedia?: string;
  model?: string;
  change?: string;
  body?: string;
  info?: string;
  voice?: string;
  voiceLine?: string;
  voiceStyle?: string;
  project?: string;
  newProject?: true | string;
  out?: string;
  wait: boolean;
}

export function registerCharacters(program: Command, ctx: Ctx): void {
  program
    .command("character")
    .description(t("cli.character.description"))
    .argument("<name>", t("cli.character.nameArgument"))
    .option("--description <text>", t("cli.character.descriptionOption"))
    .option("--image <path>", t("cli.character.imageOption"))
    .option("--from-media <title>", t("cli.character.fromMediaOption"))
    .option("--model <name>", t("cli.character.modelOption"))
    .option("--change <text>", t("cli.character.changeOption"))
    .option("--body <text>", t("cli.character.bodyOption"))
    .option("--info <text>", t("cli.character.infoOption"))
    .option("--voice <name>", t("cli.character.voiceOption"))
    .option("--voice-line <text>", t("cli.character.voiceLineOption"))
    .option("--voice-style <text>", t("cli.character.voiceStyleOption"))
    .option("--project <name>", t("cli.generate.projectOption"))
    .option("--new-project [name]", t("cli.generate.newProjectOption"))
    .option("--out <dir>", t("cli.generate.outOption"))
    .addOption(new Option("--wait", t("cli.generate.waitOption")).default(true))
    .option("--no-wait", t("cli.generate.noWaitOption"))
    .option("--json", t("cli.jsonOption"))
    .action(async (name: string, opts: CharacterOpts, command: Command) => {
      const request: Omit<CharacterRequest, "type"> = {
        name,
        description: opts.description,
        image: opts.image === undefined ? undefined : path.resolve(opts.image),
        fromMedia: opts.fromMedia,
        model: opts.model,
        change: opts.change,
        body: opts.body,
        info: opts.info,
        voice: opts.voice,
        voiceLine: opts.voiceLine,
        voiceStyle: opts.voiceStyle,
        project: opts.project,
        newProject: opts.newProject,
        outDir: opts.out === undefined ? undefined : path.resolve(opts.out),
      };
      const client = await connect(command);
      // A new character goes in a project like a generation; a change finds the character in its project.
      const creates = [opts.description, opts.image, opts.fromMedia].some((s) => s !== undefined);
      if (creates) {
        const newProject = await askProject(client, opts);
        if (newProject !== undefined) request.newProject = newProject;
      }
      const job = await client.createCharacter(request);
      if (!opts.wait) {
        show(opts, job, () => t("cli.generate.queued", { id: job.id }));
        return;
      }
      await finishJob(client, job, opts, ctx);
    });

  program
    .command("characters")
    .description(t("cli.characters.description"))
    .option("--project <name>", t("cli.characters.projectOption"))
    .option("--json", t("cli.jsonOption"))
    .action(async (opts: JsonOpt & { project?: string }, command: Command) => {
      const list = await (await connect(command)).listCharacters(opts.project);
      show(opts, list, () =>
        list.characters.length
          ? list.characters.map((c) => c.name).join("\n")
          : t("cli.characters.empty", { project: list.project.name }),
      );
    });
}
