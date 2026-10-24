import fs from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import { ZodError } from "zod";
import { t } from "../i18n/index.js";
import type { FlowDriver } from "../flow/driver.js";
import { loadConfig, setConfigValue } from "../core/config.js";
import { monthEstimate, monthTotal } from "../core/credits.js";
import { FlowPilotError } from "../core/errors.js";
import type { Logger } from "../core/logger.js";
import type { JobStore } from "../core/jobs.js";
import type { JobQueue } from "../core/queue.js";
import {
  AddClipFields,
  CharacterRequest,
  ContinueRequest,
  ExtendFields,
  JobRequest,
  MediaDownloadRequest,
  SceneEditFields,
  SceneNewFields,
  type UpdateInfo,
  VideoEditFields,
} from "../core/schemas.js";
import { isAuthorized } from "./auth.js";

export interface HttpDeps {
  driver: FlowDriver;
  queue: JobQueue;
  store: JobStore;
  token: string;
  configDir?: string;
  dataDir?: string;
  version: string;
  /** Looks for a newer FlowPilot version; doctor reports it. */
  checkUpdate?: (installed: string) => Promise<UpdateInfo | undefined>;
  logger: Logger;
  /** Called after `POST /shutdown` has been answered. */
  onShutdown: () => void;
  /** Called for every request except `GET /health`. */
  onActivity: () => void;
}

const MAX_BODY = 1024 * 1024;

const CONTENT_TYPES: Record<string, string> = {
  ".mp4": "video/mp4",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
};

class HttpError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

const notFound = () => new HttpError(404, "not_found", t("server.http.notFound"));
const badRequest = (message: string) => new HttpError(400, "bad_request", message);
const badHost = () => new HttpError(403, "bad_host", t("server.http.badHost"));

/** Only the loopback names on the port the server actually listens on. */
function isLocalHost(host: string | undefined, port: number): boolean {
  if (!host) return false;
  const value = host.toLowerCase();
  return value === `127.0.0.1:${port}` || value === `localhost:${port}`;
}

function send(res: http.ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { "content-type": "application/json" });
  res.end(JSON.stringify(body));
}

async function readJson(req: http.IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    size += (chunk as Buffer).length;
    if (size > MAX_BODY) throw new HttpError(413, "bad_request", t("server.http.bodyTooLarge"));
    chunks.push(chunk as Buffer);
  }
  if (size === 0) return {};
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8")) as unknown;
  } catch {
    throw badRequest(t("server.http.badJson"));
  }
}

const STATUS_BY_CODE: Record<string, number> = {
  not_found: 404,
  project_not_found: 404,
  project_ambiguous: 409,
  job_not_found: 404,
  job_not_cancellable: 409,
  job_not_retryable: 409,
  job_running: 409,
  bad_request: 400,
  unauthorized: 401,
};

function toHttpError(err: unknown, logger: Logger): HttpError {
  if (err instanceof HttpError) return err;
  if (err instanceof ZodError) return badRequest(err.message);
  if (err instanceof FlowPilotError) {
    const status = STATUS_BY_CODE[err.code] ?? (err.code.startsWith("config_") ? 400 : 500);
    return new HttpError(status, err.code, err.message);
  }
  logger.error("unexpected error in HTTP handler", {
    error: err instanceof Error ? (err.stack ?? err.message) : String(err),
  });
  return new HttpError(500, "internal", t("core.error.internal"));
}

export function createHttpServer(deps: HttpDeps): http.Server {
  const { driver, queue, store } = deps;

  const requireJob = (id: string) => {
    const job = store.get(id);
    if (!job) throw new FlowPilotError("job_not_found", "core.jobs.notFound", { id });
    return job;
  };

  async function sendFile(res: http.ServerResponse, id: string, index: string): Promise<void> {
    const result = /^\d+$/.test(index) ? requireJob(id).results[Number(index)] : undefined;
    if (!result) throw notFound();
    const type =
      CONTENT_TYPES[path.extname(result.path).toLowerCase()] ?? "application/octet-stream";
    let size: number;
    try {
      size = (await fs.promises.stat(result.path)).size;
    } catch {
      throw notFound();
    }
    res.writeHead(200, { "content-type": type, "content-length": size });
    fs.createReadStream(result.path)
      .on("error", () => res.destroy())
      .pipe(res);
  }

  async function route(req: http.IncomingMessage, res: http.ServerResponse): Promise<void> {
    // Runs before the public route and the token check: a request aimed at another
    // Host is not for us, whatever it carries.
    const address = server.address() as AddressInfo | null;
    if (!address || !isLocalHost(req.headers.host, address.port)) throw badHost();

    const method = req.method ?? "GET";
    const url = new URL(req.url ?? "/", "http://localhost");
    const parts = url.pathname.split("/").filter(Boolean).map(decodeURIComponent);
    const [a, b, c, d] = parts;
    const is = (m: string, n: number, head: string) =>
      method === m && parts.length === n && a === head;

    if (is("GET", 1, "health")) return send(res, 200, { ok: true, version: deps.version });
    deps.onActivity();
    if (!isAuthorized(req.headers.authorization, deps.token)) {
      throw new HttpError(401, "unauthorized", t("server.http.unauthorized"));
    }

    if (is("POST", 1, "doctor")) {
      const [status, update] = await Promise.all([
        driver.doctor(),
        deps.checkUpdate?.(deps.version),
      ]);
      return send(res, 200, update ? { ...status, update } : status);
    }
    if (is("POST", 1, "selftest")) return send(res, 200, await driver.selftest());
    if (is("GET", 1, "models")) return send(res, 200, await driver.listModels());
    if (is("POST", 1, "jobs")) {
      const raw = (await readJson(req)) as { outputs?: number };
      const body = JobRequest.parse(raw);
      if (body.project !== undefined && body.newProject !== undefined) {
        throw badRequest(t("server.http.projectAndNewProject"));
      }
      const cfg = loadConfig(deps.configDir);
      const configured = body.type === "video" ? cfg.defaultVideoModel : cfg.defaultImageModel;
      // What the request leaves out comes from the configuration; `raw` is read too because the schema has already
      // filled `outputs` by the time the body is parsed.
      return send(
        res,
        201,
        queue.enqueue({
          ...body,
          model: body.model ?? configured,
          // Overwrites whatever the client sent: only the service knows where the model came from.
          modelFromConfig: body.model === undefined && configured !== undefined,
          outputs: raw.outputs ?? cfg.outputs,
          outDir: body.outDir ?? cfg.outputDir,
        }),
      );
    }
    if (is("GET", 1, "jobs")) return send(res, 200, store.list());
    if (is("GET", 2, "jobs")) return send(res, 200, requireJob(b!));
    if (is("DELETE", 2, "jobs")) return send(res, 200, queue.cancel(b!));
    if (is("POST", 3, "jobs") && c === "retry") return send(res, 201, queue.retry(b!));
    if (is("GET", 4, "jobs") && c === "files") return sendFile(res, b!, d!);
    if (is("GET", 1, "projects")) return send(res, 200, await driver.listProjects());
    if (is("DELETE", 2, "projects")) {
      // Deleting cannot be undone: the caller must say it is sure.
      const body = (await readJson(req)) as { confirm?: unknown } | null;
      if (body?.confirm !== true) throw badRequest(t("server.http.confirmRequired"));
      return send(res, 200, await driver.deleteProject(b!));
    }
    if (is("GET", 1, "media")) {
      // The list drives the Flow page, so it waits for a running job and says so.
      const project = url.searchParams.get("project") ?? undefined;
      const { value, queued } = await queue.exclusive(() => driver.listMedia(project));
      return send(res, 200, { ...value, queued });
    }
    if (is("POST", 2, "media") && b === "download") {
      const body = MediaDownloadRequest.omit({ type: true }).parse(await readJson(req));
      const outDir = body.outDir ?? loadConfig(deps.configDir).outputDir;
      return send(res, 201, queue.enqueue({ ...body, type: "download", outDir }));
    }
    if (is("POST", 2, "media") && b === "edit") {
      const body = VideoEditFields.parse(await readJson(req));
      const outDir = body.outDir ?? loadConfig(deps.configDir).outputDir;
      return send(res, 201, queue.enqueue({ ...body, type: "edit", outDir }));
    }
    if (is("POST", 2, "media") && b === "extend") {
      const raw = (await readJson(req)) as { upscale?: unknown } | null;
      // Flow exports a scene in one quality only.
      if (raw?.upscale !== undefined) throw badRequest(t("server.http.extendNoUpscale"));
      const body = ExtendFields.parse(raw);
      const outDir = body.outDir ?? loadConfig(deps.configDir).outputDir;
      return send(res, 201, queue.enqueue({ ...body, type: "extend", outDir }));
    }
    if (is("POST", 2, "media") && b === "add-clip") {
      const body = AddClipFields.parse(await readJson(req));
      if ((body.media === undefined) === (body.file === undefined)) {
        throw badRequest(t("server.http.addClipOneSource"));
      }
      const outDir = body.outDir ?? loadConfig(deps.configDir).outputDir;
      return send(res, 201, queue.enqueue({ ...body, type: "add-clip", outDir }));
    }
    if (is("POST", 1, "scenes")) {
      const body = SceneNewFields.parse(await readJson(req));
      return send(res, 201, queue.enqueue({ ...body, type: "scene-new" }));
    }
    if (is("PATCH", 2, "scenes")) {
      const body = SceneEditFields.omit({ sceneId: true }).parse(await readJson(req));
      const changes = [body.trim, body.move, body.remove, body.title, body.ratio];
      if (changes.every((c) => c === undefined)) throw badRequest(t("server.http.sceneNothing"));
      if (body.trim && !body.trim.start && !body.trim.end) {
        throw badRequest(t("server.http.sceneTrimNothing"));
      }
      return send(res, 201, queue.enqueue({ ...body, sceneId: b!, type: "scene-edit" }));
    }
    if (is("POST", 2, "media") && b === "continue") {
      const body = ContinueRequest.omit({ type: true, modelFromConfig: true }).parse(
        await readJson(req),
      );
      const cfg = loadConfig(deps.configDir);
      return send(
        res,
        201,
        queue.enqueue({
          ...body,
          type: "continue",
          model: body.model ?? cfg.defaultVideoModel,
          modelFromConfig: body.model === undefined && cfg.defaultVideoModel !== undefined,
          outDir: body.outDir ?? cfg.outputDir,
        }),
      );
    }
    if (is("POST", 1, "characters")) {
      const body = CharacterRequest.omit({ type: true }).parse(await readJson(req));
      const sources = [body.description, body.image, body.fromMedia].filter(
        (s) => s !== undefined,
      ).length;
      if (sources > 1) throw badRequest(t("server.http.characterOneSource"));
      if (body.project !== undefined && body.newProject !== undefined) {
        throw badRequest(t("server.http.projectAndNewProject"));
      }
      if (sources === 0 && body.newProject !== undefined) {
        throw badRequest(t("server.http.characterNewProject"));
      }
      const changes = [body.change, body.body, body.info, body.voice];
      if (sources === 0 && changes.every((c) => c === undefined)) {
        throw badRequest(t("server.http.characterNothing"));
      }
      if ((body.voiceLine !== undefined || body.voiceStyle !== undefined) && !body.voice) {
        throw badRequest(t("server.http.characterVoiceLine"));
      }
      const outDir = body.outDir ?? loadConfig(deps.configDir).outputDir;
      return send(res, 201, queue.enqueue({ ...body, type: "character", outDir }));
    }
    if (is("GET", 1, "characters")) {
      // The list drives the Flow page, so it waits for a running job and says so.
      const project = url.searchParams.get("project") ?? undefined;
      const { value, queued } = await queue.exclusive(() => driver.listCharacters(project));
      return send(res, 200, { ...value, queued });
    }
    if (is("GET", 1, "credits")) {
      // Reading Flow's balance can fail (Chrome closed, signed out); the local figures still answer.
      const flowBalance = await driver.balance?.().catch(() => undefined);
      return send(res, 200, {
        monthTotal: monthTotal(undefined, deps.dataDir),
        monthEstimate: monthEstimate(undefined, deps.dataDir),
        ...(flowBalance ? { flowBalance } : {}),
      });
    }
    if (is("GET", 1, "config")) return send(res, 200, loadConfig(deps.configDir));
    if (is("PUT", 2, "config")) {
      const body = (await readJson(req)) as { value?: unknown } | null;
      if (typeof body?.value !== "string") throw badRequest(t("server.http.valueRequired"));
      return send(res, 200, setConfigValue(b!, body.value, deps.configDir));
    }
    if (is("POST", 1, "shutdown")) {
      res.writeHead(200, { "content-type": "application/json", connection: "close" });
      res.end(JSON.stringify({ ok: true }), () => deps.onShutdown());
      return;
    }
    throw notFound();
  }

  const server = http.createServer((req, res) => {
    route(req, res).catch((err: unknown) => {
      const e = toHttpError(err, deps.logger);
      send(res, e.status, { error: { code: e.code, message: e.message } });
    });
  });
  return server;
}
