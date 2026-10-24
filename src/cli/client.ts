import fs from "node:fs";
import path from "node:path";
import { loadConfig, type Config } from "../core/config.js";
import { FlowPilotError } from "../core/errors.js";
import { configDir } from "../core/paths.js";
import type {
  AddClipFields,
  CharacterList,
  CharacterRequest,
  ContinueRequest,
  ExtendFields,
  FlowBalance,
  Job,
  JobRequestInput,
  MediaDownloadRequest,
  MediaList,
  ModelInfo,
  ProjectInfo,
  SceneEditFields,
  SceneNewFields,
  SelftestReport,
  SessionStatus,
  VideoEditFields,
} from "../core/schemas.js";

export interface Credits {
  /** Spent this month: what the Flow balance says when it is known, else the estimate. */
  monthTotal: number;
  /** The estimates of this month's jobs alone. */
  monthEstimate: number;
  /** Real Google Flow balance, when the service could read it. */
  flowBalance?: FlowBalance;
}

/** Requests that only read the service answer in moments. */
const DEFAULT_TIMEOUT_MS = 60_000;
/** Requests that drive the browser (doctor, selftest, models) and file downloads take longer. */
const LONG_TIMEOUT_MS = 300_000;
/** The media and character lists wait for a running job, and a video job can take up to 30 minutes. */
const MEDIA_LIST_TIMEOUT_MS = 45 * 60_000;

export interface ClientOptions {
  /** Timeout of the plain requests; for tests. */
  timeoutMs?: number;
  /** Timeout of the browser-driven requests and of the file downloads; for tests. */
  longTimeoutMs?: number;
}

export function resolvePort(port?: number): number {
  return port ?? loadConfig().port;
}

function readToken(): string | undefined {
  try {
    return fs.readFileSync(path.join(configDir(), "token"), "utf8").trim() || undefined;
  } catch {
    return undefined;
  }
}

export class Client {
  constructor(
    readonly port: number,
    private readonly options: ClientOptions = {},
  ) {}

  private get defaultTimeoutMs(): number {
    return this.options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  }

  private get longTimeoutMs(): number {
    return this.options.longTimeoutMs ?? LONG_TIMEOUT_MS;
  }

  private async request(
    method: string,
    route: string,
    body?: unknown,
    timeoutMs: number = this.defaultTimeoutMs,
  ): Promise<Response> {
    const headers: Record<string, string> = {};
    const token = readToken();
    if (token) headers.Authorization = `Bearer ${token}`;
    if (body !== undefined) headers["Content-Type"] = "application/json";
    let res: Response;
    try {
      res = await fetch(`http://127.0.0.1:${this.port}${route}`, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (err) {
      // A service that never answers must not leave the command waiting forever.
      const name = err instanceof Error ? err.name : "";
      if (name === "TimeoutError" || name === "AbortError") {
        throw new FlowPilotError("service_timeout", "cli.error.serviceTimeout", {
          port: this.port,
          seconds: Math.round(timeoutMs / 1000),
        });
      }
      throw new FlowPilotError("service_unreachable", "cli.error.serviceUnreachable", {
        port: this.port,
      });
    }
    if (!res.ok) {
      const data = (await res.json().catch(() => undefined)) as
        { error?: { code?: string; message?: string } } | undefined;
      throw new FlowPilotError(data?.error?.code ?? "http_error", "cli.error.server", {
        message: data?.error?.message ?? `HTTP ${res.status}`,
      });
    }
    return res;
  }

  private async json<T>(
    method: string,
    route: string,
    body?: unknown,
    timeoutMs?: number,
  ): Promise<T> {
    return (await (await this.request(method, route, body, timeoutMs)).json()) as T;
  }

  health = () => this.json<{ ok: boolean; version: string }>("GET", "/health");
  doctor = () => this.json<SessionStatus>("POST", "/doctor", undefined, this.longTimeoutMs);
  selftest = () => this.json<SelftestReport>("POST", "/selftest", undefined, this.longTimeoutMs);
  models = () => this.json<ModelInfo[]>("GET", "/models", undefined, this.longTimeoutMs);
  createJob = (req: JobRequestInput) => this.json<Job>("POST", "/jobs", req);
  listJobs = () => this.json<Job[]>("GET", "/jobs");
  getJob = (id: string) => this.json<Job>("GET", `/jobs/${encodeURIComponent(id)}`);
  cancelJob = (id: string) => this.json<Job>("DELETE", `/jobs/${encodeURIComponent(id)}`);
  retryJob = (id: string) => this.json<Job>("POST", `/jobs/${encodeURIComponent(id)}/retry`);
  listProjects = () => this.json<ProjectInfo[]>("GET", "/projects", undefined, this.longTimeoutMs);
  deleteProject = (ref: string) =>
    this.json<ProjectInfo>(
      "DELETE",
      `/projects/${encodeURIComponent(ref)}`,
      { confirm: true },
      this.longTimeoutMs,
    );
  listMedia = (project?: string) =>
    this.json<MediaList>(
      "GET",
      project === undefined ? "/media" : `/media?project=${encodeURIComponent(project)}`,
      undefined,
      MEDIA_LIST_TIMEOUT_MS,
    );
  downloadMedia = (req: Omit<MediaDownloadRequest, "type">) =>
    this.json<Job>("POST", "/media/download", req);
  editVideo = (req: VideoEditFields) => this.json<Job>("POST", "/media/edit", req);
  extendVideo = (req: ExtendFields) => this.json<Job>("POST", "/media/extend", req);
  addClip = (req: AddClipFields) => this.json<Job>("POST", "/media/add-clip", req);
  createScene = (req: SceneNewFields) => this.json<Job>("POST", "/scenes", req);
  editScene = ({ sceneId, ...change }: SceneEditFields) =>
    this.json<Job>("PATCH", `/scenes/${encodeURIComponent(sceneId)}`, change);
  continueVideo = (req: Omit<ContinueRequest, "type" | "modelFromConfig">) =>
    this.json<Job>("POST", "/media/continue", req);
  createCharacter = (req: Omit<CharacterRequest, "type">) =>
    this.json<Job>("POST", "/characters", req);
  listCharacters = (project?: string) =>
    this.json<CharacterList>(
      "GET",
      project === undefined ? "/characters" : `/characters?project=${encodeURIComponent(project)}`,
      undefined,
      MEDIA_LIST_TIMEOUT_MS,
    );
  credits = () => this.json<Credits>("GET", "/credits");
  getConfig = () => this.json<Config>("GET", "/config");
  setConfig = (key: string, value: string) =>
    this.json<Config>("PUT", `/config/${encodeURIComponent(key)}`, { value });
  shutdown = () => this.json<{ ok: true }>("POST", "/shutdown");

  async jobFile(id: string, index: number): Promise<Buffer> {
    const res = await this.request(
      "GET",
      `/jobs/${encodeURIComponent(id)}/files/${index}`,
      undefined,
      this.longTimeoutMs,
    );
    return Buffer.from(await res.arrayBuffer());
  }
}
