import { createRequire } from "node:module";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { Client, resolvePort } from "../cli/client.js";
import { ensureServiceRunning } from "../cli/service-control.js";
import { FlowPilotError } from "../core/errors.js";
import {
  CharacterRequest,
  JobRequest,
  SceneEditFields,
  Upscale,
  type Job,
} from "../core/schemas.js";

const { version } = createRequire(import.meta.url)("../../package.json") as { version: string };

const POLL_MS = 3000;
/**
 * Clients give up on a tool call well before a long generation ends, and the job keeps running in the service, so
 * holding the call risks the assistant reading a timeout as a failure and paying for the same work twice. A call that
 * reaches this limit answers `still_running` instead of an error, and the assistant asks again.
 */
const MAX_WAIT_MS = 45_000;
const TERMINAL = new Set(["done", "failed", "cancelled", "interrupted"]);

const COSTS =
  "Jobs run one at a time on the user's Google Flow account. Videos spend the user's Google Flow credits " +
  "(Veo 3.1 Lite 10, Fast 20, Quality 100, Omni 1.1 Flash 4-15 depending on resolution and duration). " +
  "Images with Nano Banana models cost 0 credits on the owner's plan.";
const CONFIRM =
  "Before any job that spends credits, tell the user what it costs (list_models gives the cost per model, " +
  "resolution and duration, times the outputs) and call the tool only after a clear yes. FlowPilot has no credit " +
  "limit of its own: the Google Flow balance is the only cap.";
const PROJECT =
  "Before the first generation of a conversation, ask the user whether to continue an existing Flow project " +
  "(list_projects) or start a new one, then pass `project` (a name or id) or `newProject` (true, or the name to " +
  "give it); with neither, the job runs in the most recent project.";
const RENAME =
  "renameInFlow: true renames each result in Flow to <project>-<file>, the name of its file without the extension; " +
  "it writes to the user's project, so pass it only when the user asks. A rename that fails leaves the file " +
  "downloaded and is reported in `note`.";
const WAIT =
  `wait (default true) polls until the job finishes, for at most ${MAX_WAIT_MS / 1000} seconds, and returns the ` +
  "result file paths; if the job is still running it returns { still_running: true, id, status } with no error, " +
  "because the job is still going: call get_job in a minute, or pass wait=false to only get the job id back.";

const common = JobRequest.omit({ type: true, modelFromConfig: true });
// `outputs` loses the schema default on purpose: the SDK fills defaults in before we see the arguments, and a filled
// in 1 would hide the configured `outputs` from the service.
const generateTail = {
  outputs: z.number().int().min(1).max(4).optional(),
  wait: z.boolean().default(true),
};
const videoShape = { ...common.omit({ thinking: true }).shape, ...generateTail };
const imageShape = { ...common.shape, ...generateTail };

/** The only settings an assistant may write: `port` and the API token are not there. */
const WRITABLE_KEYS = ["defaultVideoModel", "defaultImageModel", "outputs", "locale"] as const;

type ToolResult = { content: { type: "text"; text: string }[]; isError?: boolean };

const ok = (value: unknown): ToolResult => ({
  content: [{ type: "text", text: JSON.stringify(value, null, 2) }],
});

const fail = (code: string, message: string): ToolResult => ({
  content: [{ type: "text", text: `${code}: ${message}` }],
  isError: true,
});

export function createMcpServer(
  client: Client,
  pollMs = POLL_MS,
  maxWaitMs = MAX_WAIT_MS,
): McpServer {
  const server = new McpServer({ name: "flowpilot", version });
  let ready: Promise<void> | undefined;

  const ensureRunning = async (): Promise<void> => {
    ready ??= ensureServiceRunning(client);
    await ready.catch((err: unknown) => {
      ready = undefined;
      throw err;
    });
  };

  const handle = async (fn: () => Promise<unknown>): Promise<ToolResult> => {
    for (let attempt = 0; ; attempt += 1) {
      try {
        await ensureRunning();
        return ok(await fn());
      } catch (err) {
        // The service can stop on its own, with an idle shutdown or `flowpilot service stop`. The memoised start
        // is then stale, so drop it and try once: the next ensureRunning re-checks health and starts the service
        // again.
        if (attempt === 0 && err instanceof FlowPilotError && err.code === "service_unreachable") {
          ready = undefined;
          continue;
        }
        if (err instanceof FlowPilotError) return fail(err.code, err.message);
        return fail("internal_error", err instanceof Error ? err.message : String(err));
      }
    }
  };

  const tool = <S extends z.ZodRawShape>(
    name: string,
    description: string,
    shape: S,
    fn: (args: z.infer<z.ZodObject<S>>) => Promise<unknown>,
  ): void => {
    server.registerTool(name, { description, inputSchema: shape }, ((
      args: z.infer<z.ZodObject<S>>,
    ) => handle(() => fn(args))) as never);
  };

  /**
   * A tool without parameters. The protocol lets a client omit `arguments`, which an object schema rejects, so the
   * schema is made optional: the published schema stays an empty object and both `{}` and a missing `arguments`
   * are accepted. Wrapping the tools that have parameters would strip `properties` from what clients see.
   */
  const toolNoArgs = (name: string, description: string, fn: () => Promise<unknown>): void => {
    server.registerTool(name, { description, inputSchema: z.object({}).optional() }, (() =>
      handle(fn)) as never);
  };

  const finish = async (job: Job, wait: boolean): Promise<unknown> => {
    if (!wait) return { id: job.id, status: job.status };
    const deadline = Date.now() + maxWaitMs;
    while (!TERMINAL.has(job.status)) {
      if (Date.now() > deadline) {
        // Nothing failed: the job is still running in the service and will finish on its own. Saying so, instead of
        // reporting a timeout, keeps the assistant from paying for the same generation twice.
        return {
          still_running: true,
          id: job.id,
          status: job.status,
          hint: `Job ${job.id} is still ${job.status} and keeps running in FlowPilot. Call get_job with id "${job.id}" in about a minute to read the result file paths. Do not generate it again: the job is not lost, and generating it again would spend the credits a second time.`,
        };
      }
      await new Promise((r) => setTimeout(r, pollMs));
      job = await client.getJob(job.id);
    }
    if (job.status === "failed" && job.error) {
      throw new FlowPilotError(job.error.code, "cli.error.server", { message: job.error.message });
    }
    return job;
  };

  tool(
    "generate_video",
    `Generate a video with Google Flow. ${COSTS} ${CONFIRM} ${PROJECT} ${RENAME} ${WAIT}`,
    videoShape,
    async ({ wait, ...req }) =>
      finish(await client.createJob(JobRequest.parse({ ...req, type: "video" })), wait),
  );

  tool(
    "generate_image",
    `Generate an image with Google Flow. \`thinking\` ("low", "medium", or "high") sets the thinking level on image models that offer it (e.g. Nano Banana 3). ${COSTS} ${PROJECT} ${RENAME} ${WAIT}`,
    imageShape,
    async ({ wait, ...req }) =>
      finish(await client.createJob(JobRequest.parse({ ...req, type: "image" })), wait),
  );

  toolNoArgs(
    "list_projects",
    "List the Google Flow projects, most recent first, with id and name, so the user can choose which one to " +
      "continue. It spends no credits. While a job is running it fails with job_running.",
    () => client.listProjects(),
  );

  tool(
    "delete_project",
    "Permanently delete a Google Flow project with all its media: it cannot be undone. `project` is the exact name " +
      "or the id from list_projects; a partial name never matches, and a name two projects share is refused with " +
      "their ids. Always ask the user to confirm first, naming the project and its id, and call it only after a " +
      "clear yes. While a job is running it fails with job_running.",
    { project: z.string() },
    ({ project }) => client.deleteProject(project),
  );

  tool(
    "list_media",
    "List the images and videos already in a Google Flow project, with id, type and title. `project` is a project " +
      "name or id; left out, the most recent project. It spends no credits. When a job is running, the list waits " +
      "for it to finish and `queued` is true.",
    { project: z.string().optional() },
    ({ project }) => client.listMedia(project),
  );

  tool(
    "download_media",
    "Download an image, a video or a scene already in a Google Flow project, by its id from list_media, from a " +
      "job (`sceneId` for a scene) or from the error of a failed job. A scene comes as one video, in the only " +
      "quality Flow exports it in. It generates nothing: use it instead of generating the same media again. On Google AI Pro the " +
      "download costs no credits, upscale included (measured October 2026); other plans have not been checked. " +
      '`upscale` is "original", "1080p" (2K for images) or "4k"; left out, the best the plan of the user offers: ' +
      "4K, else the 1080p/2K upscale, else the original. The file is saved " +
      `as <project>-media-<id>. ${WAIT}`,
    {
      mediaId: z.string(),
      project: z.string().optional(),
      outDir: z.string().optional(),
      upscale: Upscale.optional(),
      wait: z.boolean().default(true),
    },
    async ({ wait, ...req }) => finish(await client.downloadMedia(req), wait),
  );

  // Flow exports a scene in one quality only: an extension has no upscale to choose.
  const extendShape = {
    mediaId: z.string(),
    prompt: z.string(),
    project: z.string().optional(),
    outDir: z.string().optional(),
    wait: z.boolean().default(true),
  };
  tool(
    "edit_video",
    "Change a video already in a Google Flow project with Omni 1.1 Flash, by its id from list_media or from a " +
      "job's results; `prompt` says what to change. Flow makes a new video of the project, whose id is in the " +
      "job's results; pass download: true to download it at the end (download_media downloads a video by id at any time). " +
      "`ingredients` attaches up to 3 images already in the project, by name or id; `followUp: true` edits from the newest " +
      "turn of the video's edit history, without `from` and `to`. " +
      "Flow edits at most 10 s: for a longer video, pass the segment to edit with `from` and `to`, in seconds from its " +
      "beginning (without them it fails with edit_too_long). Flow shows the cost only once the video is in its prompt " +
      "box, during the job, which records it in `credits`: tell the user that the edit spends credits and call it only " +
      `after a clear yes. ${WAIT}`,
    {
      ...extendShape,
      upscale: Upscale.optional(),
      from: z.number().min(0).optional(),
      to: z.number().positive().optional(),
      ingredients: z.array(z.string()).max(3).optional(),
      followUp: z.boolean().optional(),
      download: z.boolean().optional(),
    },
    async ({ wait, ...req }) => finish(await client.editVideo(req), wait),
  );
  tool(
    "extend_video",
    "Extend a video or a scene already in a Google Flow project with a new 8 s clip made by Veo 3.1 Lite, by its " +
      "id; `prompt` says what happens next. Flow extends only clips made with Veo, and fails with " +
      "extend_unavailable for the others: use continue_video for those. A video becomes a scene of the video and the " +
      "new clip, downloaded as one video; a scene gets the clip at its end, so call it again on the job's `sceneId` " +
      "to keep extending, and pass download: true only for the last one (download_media downloads a scene by id at " +
      "any time). Flow shows the cost only in its extension composer, during the job, which records it in " +
      "`credits`: tell the user that the extension spends credits (Flow's help gives 10 for Veo 3.1 Lite, 5 on " +
      `Ultra plans) and call it only after a clear yes. ${WAIT}`,
    { ...extendShape, download: z.boolean().optional() },
    async ({ wait, ...req }) => finish(await client.extendVideo(req), wait),
  );
  tool(
    "add_clip",
    "Add a clip to a video already in a Google Flow project, making a scene of the two, or to a scene (`mediaId`): " +
      "exactly one of `media` (the id of a video of the project) or `file` (a video file path, uploaded to the " +
      "project). `after` (from 1) puts the clip after that clip of the scene; left out, at the end. It costs no " +
      "credits. The job's `sceneId` is the scene: call it again to keep adding, and pass download: true only when " +
      `the user wants the scene as a file (download_media downloads a scene by id at any time). ${WAIT}`,
    {
      mediaId: z.string(),
      media: z.string().optional(),
      file: z.string().optional(),
      after: z.number().int().min(1).optional(),
      project: z.string().optional(),
      outDir: z.string().optional(),
      download: z.boolean().optional(),
      wait: z.boolean().default(true),
    },
    async ({ wait, ...req }) => finish(await client.addClip(req), wait),
  );
  tool(
    "create_scene",
    "Make a scene of one video already in a Google Flow project (`mediaId`, the video's id). It costs no " +
      "credits. The job's `sceneId` is the scene, for add_clip, extend_video, edit_scene and download_media. " +
      WAIT,
    { mediaId: z.string(), project: z.string().optional(), wait: z.boolean().default(true) },
    async ({ wait, ...req }) => finish(await client.createScene(req), wait),
  );
  tool(
    "edit_scene",
    "Change a scene of a Google Flow project (`sceneId`): `trim` cuts `start` and `end` seconds from clip " +
      "`clip`, `move` moves clip `from` to position `to`, `remove` removes a clip, then `title` renames the scene " +
      "and `ratio` sets it to 16:9 or 9:16. Clips are numbered from 1, as the scene is at each step, in this " +
      "order. It costs no credits; it changes the user's scene, so do it only when the user asks. " +
      WAIT,
    { ...SceneEditFields.shape, wait: z.boolean().default(true) },
    async ({ wait, ...req }) => finish(await client.editScene(req), wait),
  );
  tool(
    "continue_video",
    "Continue a video already in a Google Flow project, by its id: its last frame is saved in the project " +
      '("Saved frame from <title>") and becomes the start frame of a new video generated from `prompt`, with any ' +
      "video model. It works for every video. It costs what a video with that model costs, shown by Flow before " +
      `the submit. ${CONFIRM} ${WAIT}`,
    {
      mediaId: z.string(),
      ...JobRequest.pick({
        prompt: true,
        model: true,
        ratio: true,
        duration: true,
        resolution: true,
        project: true,
        outDir: true,
        upscale: true,
      }).shape,
      wait: z.boolean().default(true),
    },
    async ({ wait, ...req }) => finish(await client.continueVideo(req), wait),
  );

  const characterShape = {
    ...CharacterRequest.omit({ type: true }).shape,
    wait: z.boolean().default(true),
  };
  const CHARACTER =
    "On the owner's plan (Google AI Pro) characters cost 0 credits (measured October 2026); Flow shows no cost " +
    "for them, and the job records what the Flow balance says it spent. A generated portrait or body is always " +
    "16:9. `change` edits the current portrait, `body` generates the body or edits it, `info` is Flow's " +
    "Character info (how the character acts, used by Flow's agent), `voice` is a voice of Flow's list or a custom " +
    "voice of the project; voiceLine (at most 120 characters) or voiceStyle make a custom voice from `voice`, " +
    'saved as "<voice> custom". The job downloads the portrait and the body, and the character is then used ' +
    "by name with `characters` in generate_image and generate_video.";
  tool(
    "create_character",
    "Create a Google Flow character from exactly one of `description` (a generated portrait), `image` (a file " +
      "path) or `fromMedia` (the exact title of an image of the project, from list_media); the file or image " +
      `becomes the portrait as it is. ${CHARACTER} ${PROJECT} ${WAIT}`,
    characterShape,
    async ({ wait, ...req }) => finish(await client.createCharacter(req), wait),
  );
  tool(
    "update_character",
    "Change an existing Google Flow character, found by its exact `name` in `project` (left out, the most recent " +
      `project): pass at least one of change, body, info and voice. ${CHARACTER} It writes to the user's ` +
      `character: ask the user first. ${WAIT}`,
    {
      ...CharacterRequest.omit({
        type: true,
        description: true,
        image: true,
        fromMedia: true,
        newProject: true,
      }).shape,
      wait: z.boolean().default(true),
    },
    async ({ wait, ...req }) => finish(await client.createCharacter(req), wait),
  );
  tool(
    "list_characters",
    "List the characters of a Google Flow project, by name. `project` is a project name or id; left out, the most " +
      "recent project. It spends no credits. When a job is running, the list waits for it to finish and `queued` " +
      "is true.",
    { project: z.string().optional() },
    ({ project }) => client.listCharacters(project),
  );

  const idShape = { id: z.string() };
  tool("get_job", "Get the status and results of a FlowPilot job by id.", idShape, ({ id }) =>
    client.getJob(id),
  );
  tool(
    "list_jobs",
    "List the most recent FlowPilot jobs.",
    { limit: z.number().int().positive().default(20) },
    async ({ limit }) => (await client.listJobs()).slice(0, limit),
  );
  tool(
    "cancel_job",
    "Cancel a queued FlowPilot job by id. Running jobs cannot be cancelled.",
    idShape,
    ({ id }) => client.cancelJob(id),
  );
  tool(
    "retry_job",
    "Retry a failed FlowPilot job by id: it queues a new job with the same request, whose `retryOf` is the id of " +
      "the failed one. Only a failed job can be retried. It spends the credits again, like a new job. " +
      `${CONFIRM} ${WAIT}`,
    { id: z.string(), wait: z.boolean().default(true) },
    async ({ id, wait }) => finish(await client.retryJob(id), wait),
  );
  toolNoArgs(
    "list_models",
    `List the available models with ratios, durations and credit costs. ${COSTS}`,
    () => client.models(),
  );
  toolNoArgs(
    "get_credits",
    "Show the Google Flow credits spent this month through FlowPilot and the balance of the account. " +
      "`monthTotal` counts what the Flow balance says each job spent when it is known, else " +
      "Flow's estimate; `monthEstimate` counts the estimates alone. `flowBalance.credits` is the real balance of " +
      "the Google Flow account, read from Flow.",
    () => client.credits(),
  );
  toolNoArgs("selftest", "Run the FlowPilot service self-test.", () => client.selftest());
  toolNoArgs(
    "doctor",
    "Check that Chrome is running and signed in to Google Flow. When a newer FlowPilot version " +
      "exists, the result has an `update` field: tell the user its message.",
    () => client.doctor(),
  );
  toolNoArgs(
    "get_config",
    "Show the FlowPilot configuration: default models, outputs per job, language and where " +
      "results are saved. A default model or a language that is not set is null.",
    async () => {
      const config = await client.getConfig();
      // A setting that is not set disappears from the JSON, and "not set" is something an assistant has to be
      // able to see: it is what makes a job use the model already selected in Flow.
      return {
        ...config,
        defaultVideoModel: config.defaultVideoModel ?? null,
        defaultImageModel: config.defaultImageModel ?? null,
        locale: config.locale ?? null,
      };
    },
  );
  tool(
    "set_config",
    `Change one FlowPilot setting. Only ${WRITABLE_KEYS.join(", ")} can be changed. The default models and ` +
      "outputs take effect on the next job; locale takes effect the next time the service starts.",
    { key: z.enum(WRITABLE_KEYS), value: z.string() },
    async ({ key, value }) => {
      const updated = await client.setConfig(key, value);
      return { [key]: updated[key] };
    },
  );

  return server;
}

/** Serves MCP over stdio. stdout is reserved for the protocol. */
export async function startMcpServer(port?: number): Promise<void> {
  const server = createMcpServer(new Client(resolvePort(port)));
  await server.connect(new StdioServerTransport());
}
