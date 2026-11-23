import fs from "node:fs";
import path from "node:path";
import type { Page } from "playwright-core";
import { BrowserSession } from "../browser/session.js";
import { loadConfig } from "../core/config.js";
import { FlowPilotError } from "../core/errors.js";
import { annotateSpend, recordSpend } from "../core/credits.js";
import { createLogger } from "../core/logger.js";
import {
  type CharacterRequest,
  type ContinueRequest,
  type FlowBalance,
  type Job,
  type JobResult,
  JobRequest,
  type JobStatus,
  type MediaDownloadRequest,
  type MediaInfo,
  type ModelInfo,
  type SelftestReport,
  type SessionStatus,
  type VideoEditRequest,
  type AddClipRequest,
  type SceneEditRequest,
  type SceneNewRequest,
} from "../core/schemas.js";
import { t } from "../i18n/index.js";
import { readBalance } from "./balance.js";
import {
  changePortrait,
  createCharacter,
  createsCharacter,
  downloadCharacter,
  finishCharacter,
  listCharacters,
  makeBody,
  openCharacter,
  setInfo,
  setName,
  setVoice,
  showAllMedia,
} from "./characters.js";
import { clearComposer } from "./cleanup.js";
import {
  downloadMedia,
  downloadResult,
  downloadScene,
  leaveViewer,
  mediaBaseName,
  resultBaseName,
  saveFromViewer,
  writeSummary,
} from "./download.js";
import type { FlowDriver, FlowJobResult } from "./driver.js";
import { discoverModels } from "./models.js";
import { listMedia } from "./media.js";
import {
  type ProjectRef,
  createProject,
  deleteProject,
  isSignedIn,
  listProjects,
  openHome,
  openProject,
} from "./navigation.js";
import { fillPrompt } from "./prompt.js";
import { renameResult } from "./rename.js";
import {
  assertFilesExist,
  attachProjectIngredient,
  attachReferences,
  planReferences,
} from "./references.js";
import { type ResultItem, snapshotResults, waitForResults } from "./results.js";
import { PROJECT_PATH_RE, SCENE_PATH_RE, projectUrl, selectors } from "./selectors.js";
import { runSelftest } from "./selftest.js";
import {
  applySettings,
  ensureClassicComposer,
  pickReplacement,
  sameModel as sameModelName,
} from "./settings-apply.js";
import { editScene, readState, removeClip, waitSaved } from "./scenes.js";
import { submitGeneration } from "./submit.js";
import {
  EDIT_MODEL,
  addClip,
  attachVideo,
  downloadFrame,
  editVideo,
  extendVideo,
  openScene,
  openSceneOrVideo,
  openVideo,
  readShownCost,
  saveLastFrame,
  viewerThumbnail,
} from "./video-edit.js";

const MODEL_CACHE_MS = 60 * 60_000;

/** Leaves the scene viewer for the project grid, if it is open. */
async function leaveScene(page: Page, projectId: string): Promise<void> {
  if (!SCENE_PATH_RE.test(new URL(page.url()).pathname)) return;
  await page.goto(projectUrl(projectId), { waitUntil: "domcontentloaded" });
}

export class RealFlowDriver implements FlowDriver {
  private models: { at: number; list: ModelInfo[] } | undefined;
  private lastBalance: FlowBalance | undefined;
  /** A job or the media list is using the page. */
  private running = false;
  private turn: Promise<unknown> = Promise.resolve();
  /** Sign-in state found by the last full doctor check. */
  private signedIn = false;

  constructor(
    private readonly session: BrowserSession = new BrowserSession({
      headed: loadConfig().showBrowser,
    }),
  ) {}

  /** Runs `fn` alone on the page: a job that arrives meanwhile waits for it, and the other way round. */
  private onPage<T>(fn: () => Promise<T>): Promise<T> {
    const result = this.turn.then(fn);
    this.turn = result.catch(() => undefined);
    return result;
  }

  /** Runs a job, or the media list, on the page: it counts as running from the moment it is asked for. */
  private asJob<T>(fn: () => Promise<T>): Promise<T> {
    this.running = true;
    return this.onPage(fn).finally(() => {
      this.running = false;
    });
  }

  private busy(): FlowPilotError {
    return new FlowPilotError("job_running", "flow.driver.jobRunning");
  }

  async doctor(): Promise<SessionStatus> {
    // Decided on arrival: a job asked for after this waits for the full check.
    const duringJob = this.running;
    const check = async (): Promise<SessionStatus> => {
      // Open the session like jobs do (launch or attach), so the sign-in check is real.
      let page: Page;
      try {
        page = await this.session.page();
      } catch (error) {
        if (!(error instanceof FlowPilotError)) throw error;
        return { ...(await this.session.status()), signedIn: false, message: error.message };
      }
      if (duringJob) {
        // A job is using the page: read it where it is, and leave the models for when the job ends. A project page
        // opens only when signed in; between pages, the last full check says.
        const signedIn =
          PROJECT_PATH_RE.test(new URL(page.url()).pathname) ||
          (await isSignedIn(page)) ||
          this.signedIn;
        const status = await this.session.status();
        return {
          ...status,
          signedIn,
          message: signedIn
            ? `${status.message} ${t("flow.driver.modelsCheckedLater")}`
            : t("flow.driver.notSignedIn"),
        };
      }
      await openHome(page);
      this.signedIn = await isSignedIn(page);
      const status = await this.session.status();
      return {
        ...status,
        signedIn: this.signedIn,
        message: this.signedIn ? status.message : t("flow.driver.notSignedIn"),
        ...(await this.checkConfiguredModels()),
      };
    };
    return duringJob ? check() : this.onPage(check);
  }

  /**
   * Compares the configured default models with what Flow offers, so a model that Flow retired shows up in
   * `doctor` before a job fails on it. Purely a report: nothing here changes the configuration.
   */
  private async checkConfiguredModels(): Promise<Pick<SessionStatus, "configuredModels">> {
    const config = loadConfig();
    const wanted = [
      { key: "defaultVideoModel", kind: "video", name: config.defaultVideoModel },
      { key: "defaultImageModel", kind: "image", name: config.defaultImageModel },
    ].filter((w): w is { key: string; kind: string; name: string } => Boolean(w.name));
    if (wanted.length === 0) return {};
    try {
      // Each default is compared with the models of its own mode: the menu lists only the mode in effect.
      const models = await this.readModels();
      const mismatched = wanted.flatMap((w) => {
        const names = models.filter((m) => m.kind === w.kind).map((m) => m.name);
        if (names.length === 0 || names.some((n) => sameModelName(n, w.name))) return [];
        const suggestion = pickReplacement(w.name, names);
        return [
          {
            key: w.key,
            configured: w.name,
            available: names,
            ...(suggestion ? { suggestion } : {}),
          },
        ];
      });
      return mismatched.length > 0 ? { configuredModels: mismatched } : {};
    } catch {
      return {};
    }
  }

  async selftest(): Promise<SelftestReport> {
    if (this.running) throw this.busy();
    return this.onPage(async () => runSelftest(await this.session.page()));
  }

  /** The model list; while a job is using the page, the one already read, if any. */
  async listModels(): Promise<ModelInfo[]> {
    if (this.running) {
      if (this.models) return this.models.list;
      throw this.busy();
    }
    return this.onPage(() => this.readModels());
  }

  private async readModels(): Promise<ModelInfo[]> {
    if (this.models && Date.now() - this.models.at < MODEL_CACHE_MS) return this.models.list;
    const page = await this.session.page();
    await this.openProjectFor(page, undefined);
    const list = await discoverModels(page);
    this.models = { at: Date.now(), list };
    return list;
  }

  async balance(): Promise<FlowBalance | undefined> {
    // Never touch the page while a job is using it.
    if (this.running) return this.lastBalance;
    return this.onPage(async () => {
      const page = await this.session.page();
      if (!/flow\.google\.com|labs\.google/.test(page.url())) await openHome(page);
      return this.remember(await readBalance(page));
    });
  }

  run(
    job: Job,
    onProgress?: (status: JobStatus) => void,
    onSpend?: (credits: number) => void,
  ): Promise<FlowJobResult> {
    return this.asJob(() => {
      const { request } = job;
      if (request.type === "download") return this.downloadMedia(request, onProgress);
      if (request.type === "character") return this.runCharacter(job, request, onProgress);
      if (request.type === "edit") return this.runEdit(job, request, onProgress, onSpend);
      if (request.type === "extend") return this.runVideoEdit(job, request, onProgress, onSpend);
      if (request.type === "continue") return this.runContinue(job, request, onProgress, onSpend);
      if (request.type === "add-clip") return this.runAddClip(job, request, onProgress);
      if (request.type === "scene-new") return this.runSceneNew(request);
      if (request.type === "scene-edit") return this.runSceneEdit(request);
      return this.runJob(job, request, onProgress, onSpend);
    });
  }

  private remember(credits: number): FlowBalance {
    this.lastBalance = { credits, readAt: new Date().toISOString() };
    return this.lastBalance;
  }

  /** The projects on the Flow home, most recent first. */
  async listProjects(): Promise<ProjectRef[]> {
    if (this.running) throw this.busy();
    return this.onPage(async () => {
      const page = await this.session.page();
      await openHome(page);
      return listProjects(page);
    });
  }

  /** Deletes a project, by id or exact name. */
  async deleteProject(ref: string): Promise<ProjectRef> {
    if (this.running) throw this.busy();
    return this.onPage(async () => deleteProject(await this.session.page(), ref));
  }

  listMedia(project?: string): Promise<{ project: ProjectRef; media: MediaInfo[] }> {
    return this.asJob(async () => {
      const page = await this.session.page();
      const opened = await this.openExistingProject(page, project);
      return { project: opened, media: await listMedia(page) };
    });
  }

  listCharacters(
    project?: string,
  ): Promise<{ project: ProjectRef; characters: { name: string }[] }> {
    return this.asJob(async () => {
      const page = await this.session.page();
      const opened = await this.openExistingProject(page, project);
      try {
        return { project: opened, characters: await listCharacters(page) };
      } finally {
        await showAllMedia(page).catch(() => undefined);
      }
    });
  }

  private async downloadMedia(
    request: MediaDownloadRequest,
    onProgress?: (status: JobStatus) => void,
  ): Promise<FlowJobResult> {
    const page = await this.session.page();
    const project = await this.openExistingProject(page, request.project);
    onProgress?.("downloading");
    if (await openScene(page, project.id, request.mediaId)) {
      // Flow exports a scene in one quality only.
      if (request.upscale !== undefined && request.upscale !== "original") {
        throw new FlowPilotError("upscale_unavailable", "flow.download.upscaleUnavailable", {
          quality: request.upscale,
          url: page.url(),
        });
      }
      try {
        const out = request.outDir ?? loadConfig().outputDir;
        const file = await downloadScene(
          page,
          path.join(out, mediaBaseName(project.name, request.mediaId)),
        );
        return { results: [{ path: file, type: "video", mediaId: request.mediaId }], credits: 0 };
      } finally {
        await leaveScene(page, project.id).catch(() => undefined);
      }
    }
    const { original, ...file } = await downloadMedia(page, project, request.mediaId, {
      upscale: request.upscale,
      outDir: request.outDir ?? loadConfig().outputDir,
    });
    return {
      results: [{ ...file, mediaId: request.mediaId }],
      credits: 0,
      ...(original
        ? { note: t("flow.download.originalInstead", { files: path.basename(file.path) }) }
        : {}),
    };
  }

  /**
   * Creates a character, or opens the one named, then applies what the request asks in the editor, downloads its
   * images and saves it with "Done".
   */
  private async runCharacter(
    job: Job,
    request: CharacterRequest,
    onProgress?: (status: JobStatus) => void,
  ): Promise<FlowJobResult> {
    if (request.image !== undefined && !fs.existsSync(request.image)) {
      throw new FlowPilotError("input_file_not_found", "flow.refs.fileNotFound", {
        path: request.image,
      });
    }
    const config = loadConfig();
    const balanceBefore = this.lastBalance?.credits;
    const page = await this.session.page();
    const creates = createsCharacter(request);
    let project: ProjectRef;
    if (creates) {
      await this.openProjectFor(page, request.project, request.newProject);
      project = await this.openedProject(page);
    } else {
      project = await this.openExistingProject(page, request.project);
    }
    // Flow shows no cost in the character pages: the ledger gets 0, and the balance says what was spent.
    recordSpend({
      jobId: job.id,
      model: request.model ?? "character",
      credits: 0,
      at: new Date().toISOString(),
    });
    try {
      if (creates) {
        await createCharacter(page, project.id, request, {
          acceptUploadRights: config.acceptUploadRights,
          log: createLogger({ level: config.logLevel }),
        });
        await setName(page, request.name);
      } else {
        await openCharacter(page, request.name);
      }
      if (request.info !== undefined) await setInfo(page, request.info);
      if (request.voice) {
        await setVoice(page, request.voice, {
          ...(request.voiceLine !== undefined ? { line: request.voiceLine } : {}),
          ...(request.voiceStyle !== undefined ? { style: request.voiceStyle } : {}),
        });
      }
      if (request.change) await changePortrait(page, request.change, request.model);
      if (request.body) await makeBody(page, request.body, request.model);
      onProgress?.("downloading");
      const files = await downloadCharacter(
        page,
        request.outDir ?? config.outputDir,
        project.name,
        request.name,
      );
      await finishCharacter(page, project.id, request.name);
      return {
        results: files.map((file) => ({ path: file, type: "image" as const })),
        credits: 0,
        ...(await this.readSpend(page, job.id, balanceBefore)),
      };
    } finally {
      await showAllMedia(page).catch(() => undefined);
    }
  }

  /**
   * Edits a video as Flow's help says: Omni 1.1 Flash in the project's prompt box, the video added from "+" with its
   * segment chosen in the trimming window, the prompt, Generate. Flow shows the cost once the video is in the prompt
   * box, and makes a new video of the project, downloaded like any other result.
   */
  private async runEdit(
    job: Job,
    request: Extract<VideoEditRequest, { type: "edit" }>,
    onProgress?: (status: JobStatus) => void,
    onSpend?: (credits: number) => void,
  ): Promise<FlowJobResult> {
    const config = loadConfig();
    const balanceBefore = this.lastBalance?.credits;
    const page = await this.session.page();
    const project = await this.openExistingProject(page, request.project);

    if (request.followUp) {
      if (request.from !== undefined || request.to !== undefined) {
        throw new FlowPilotError("invalid_options", "flow.edit.followUpNoSegment");
      }
      await openVideo(page, project, request.mediaId);
      const model = EDIT_MODEL;
      let cost = 0;
      let submitted = false;
      const spend = (shown: number) => {
        submitted = true;
        cost = shown;
        recordSpend({ jobId: job.id, model, credits: cost, at: new Date().toISOString() });
        onSpend?.(cost);
      };
      const outDir = request.outDir ?? config.outputDir;
      const name = resultBaseName(job.id, 1);
      try {
        const mediaId = await editVideo(page, request, spend);
        let filePath = "";
        if (request.download) {
          onProgress?.("downloading");
          const file = await saveFromViewer(page, path.join(outDir, name), request.upscale);
          filePath = file.path;
        }
        const result: JobResult = { path: filePath, type: "video", mediaId };
        return {
          results: [result],
          credits: cost,
          modelUsed: model,
          ...(await this.readSpend(page, job.id, balanceBefore)),
        };
      } catch (error) {
        if (!submitted) throw error;
        throw new FlowPilotError(
          error instanceof FlowPilotError ? error.code : "post_submit_failed",
          "flow.edit.failedAfterSubmit",
          { reason: error instanceof Error ? error.message : String(error), url: page.url() },
        );
      }
    }

    // The panel of "+" shows titles only: the video is told apart by its thumbnail id.
    const video = {
      title: await openVideo(page, project, request.mediaId),
      thumbnail: await viewerThumbnail(page),
    };
    await leaveViewer(page);
    await ensureClassicComposer(page);
    await clearComposer(page);
    const { model } = await applySettings(
      page,
      JobRequest.parse({ type: "video", prompt: request.prompt, model: EDIT_MODEL }),
    );
    await attachVideo(page, video, request.from, request.to);
    if (request.ingredients) {
      for (const ingredient of request.ingredients) {
        await attachProjectIngredient(page, ingredient);
      }
    }
    // The cost depends on the segment, so it is read with the video in the prompt box.
    const cost = await readShownCost(page);
    await fillPrompt(page, request.prompt);
    const before = await snapshotResults(page, "video");
    await submitGeneration(page);
    recordSpend({ jobId: job.id, model, credits: cost, at: new Date().toISOString() });
    onSpend?.(cost);
    const projectUrl = page.url();
    let items: ResultItem[] = [];
    try {
      items = await waitForResults(page, "video", before, 1);
      const mediaId = items[0]?.mediaId;
      if (!mediaId) {
        throw new FlowPilotError("media_id_missing", "flow.edit.mediaIdMissing");
      }
      let filePath = "";
      let note: string | undefined;
      if (request.download) {
        onProgress?.("downloading");
        const file = await downloadResult(page, items[0] as ResultItem, {
          type: "video",
          upscale: request.upscale,
          outDir: request.outDir ?? config.outputDir,
          jobId: job.id,
          n: 1,
        });
        filePath = file.path;
        if (file.original) {
          note = t("flow.download.originalInstead", { files: path.basename(file.path) });
        }
      }
      const result: JobResult = { path: filePath, type: "video", mediaId };
      return {
        results: [result],
        credits: cost,
        modelUsed: model,
        ...(await this.readSpend(page, job.id, balanceBefore)),
        ...(note ? { note } : {}),
      };
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      // The media Flow already made can be downloaded by id instead of generated again.
      const media = items.flatMap((item) => (item.mediaId ? [item.mediaId] : [])).join(", ");
      throw new FlowPilotError(
        error instanceof FlowPilotError ? error.code : "post_submit_failed",
        media ? "flow.gen.failedAfterSubmitMedia" : "flow.gen.failedAfterSubmit",
        { reason, url: projectUrl, media },
      );
    }
  }

  /**
   * Extends a video or a scene with a Veo clip, and downloads the scene. The ledger gets the cost Flow shows on the
   * button of the composer, and the balance says what was really spent.
   */
  private async runVideoEdit(
    job: Job,
    request: Extract<VideoEditRequest, { type: "extend" }>,
    onProgress?: (status: JobStatus) => void,
    onSpend?: (credits: number) => void,
  ): Promise<FlowJobResult> {
    const config = loadConfig();
    let cost = 0;
    const balanceBefore = this.lastBalance?.credits;
    const page = await this.session.page();
    const project = await this.openExistingProject(page, request.project);
    // An extension goes after a video or after the last clip of a scene.
    const inScene = (await openSceneOrVideo(page, project, request.mediaId)).scene;
    const model = "Veo 3.1 - Lite";
    let submitted = false;
    const spend = (shown: number) => {
      submitted = true;
      cost = shown;
      recordSpend({ jobId: job.id, model, credits: cost, at: new Date().toISOString() });
      onSpend?.(cost);
    };
    const outDir = request.outDir ?? config.outputDir;
    const name = resultBaseName(job.id, 1);
    try {
      let result: JobResult | undefined;
      const sceneId = await extendVideo(page, request.prompt, spend);
      // A scene growing clip by clip is downloaded only when asked; the extension of a video always is.
      if (!inScene || request.download) {
        onProgress?.("downloading");
        const file = await downloadScene(page, path.join(outDir, name));
        result = { path: file, type: "video", mediaId: sceneId };
      }
      // The balance cannot be read from the scene viewer.
      await leaveScene(page, project.id);
      return {
        results: result ? [result] : [],
        credits: cost,
        modelUsed: model,
        sceneId,
        ...(await this.readSpend(page, job.id, balanceBefore)),
      };
    } catch (error) {
      if (!submitted) throw error;
      // Whatever Flow made stays in the project, where download_media finds it instead of a second spend.
      throw new FlowPilotError(
        error instanceof FlowPilotError ? error.code : "post_submit_failed",
        "flow.edit.failedAfterSubmit",
        { reason: error instanceof Error ? error.message : String(error), url: page.url() },
      );
    } finally {
      await leaveViewer(page);
      await leaveScene(page, project.id).catch(() => undefined);
    }
  }

  /**
   * Adds a clip to a video, making a scene, or to a scene: a video of the project, found by its id, or a file uploaded
   * now. It costs nothing; the scene is downloaded only when asked.
   */
  private async runAddClip(
    job: Job,
    request: AddClipRequest,
    onProgress?: (status: JobStatus) => void,
  ): Promise<FlowJobResult> {
    if (request.file !== undefined && !fs.existsSync(request.file)) {
      throw new FlowPilotError("input_file_not_found", "flow.refs.fileNotFound", {
        path: request.file,
      });
    }
    const config = loadConfig();
    const page = await this.session.page();
    const project = await this.openExistingProject(page, request.project);
    try {
      // "Select media" shows titles only: the video is told apart by the thumbnail its viewer shows.
      let video: { title: string; thumbnail: string } | undefined;
      if (request.media !== undefined) {
        const title = await openVideo(page, project, request.media);
        video = { title, thumbnail: await viewerThumbnail(page) };
      }
      const { scene } = await openSceneOrVideo(page, project, request.mediaId);
      if (!scene && request.after !== undefined && request.after !== 1) {
        throw new FlowPilotError("clip_not_found", "flow.edit.noSuchClip", {
          n: request.after,
          count: 1,
        });
      }
      const sceneId = await addClip(
        page,
        {
          ...(video ? { video } : {}),
          ...(request.file !== undefined ? { file: request.file } : {}),
          ...(request.after !== undefined ? { after: request.after } : {}),
        },
        {
          acceptUploadRights: config.acceptUploadRights,
          log: createLogger({ level: config.logLevel }),
        },
      );
      const results: JobResult[] = [];
      if (request.download) {
        onProgress?.("downloading");
        const file = await downloadScene(
          page,
          path.join(request.outDir ?? config.outputDir, resultBaseName(job.id, 1)),
        );
        results.push({ path: file, type: "video", mediaId: sceneId });
      }
      return { results, credits: 0, sceneId };
    } finally {
      await leaveViewer(page);
      await leaveScene(page, project.id).catch(() => undefined);
    }
  }

  /**
   * Makes a scene of one video. Flow makes a scene from a video's viewer only with a second clip: the video is added
   * after itself, then the copy is removed.
   */
  private async runSceneNew(request: SceneNewRequest): Promise<FlowJobResult> {
    const config = loadConfig();
    const page = await this.session.page();
    const project = await this.openExistingProject(page, request.project);
    try {
      const title = await openVideo(page, project, request.mediaId);
      const video = { title, thumbnail: await viewerThumbnail(page) };
      const sceneId = await addClip(
        page,
        { video },
        {
          acceptUploadRights: config.acceptUploadRights,
          log: createLogger({ level: config.logLevel }),
        },
      );
      await removeClip(page, 2);
      await waitSaved(page, project.id, sceneId, await readState(page));
      return { results: [], credits: 0, sceneId };
    } finally {
      await leaveViewer(page);
      await leaveScene(page, project.id).catch(() => undefined);
    }
  }

  /** Changes a scene: trims, moves and removes clips, sets its title and ratio. It costs nothing. */
  private async runSceneEdit(request: SceneEditRequest): Promise<FlowJobResult> {
    const page = await this.session.page();
    const project = await this.openExistingProject(page, request.project);
    try {
      if (!(await openScene(page, project.id, request.sceneId))) {
        throw new FlowPilotError("media_not_found", "flow.scene.notFound", {
          id: request.sceneId,
          project: project.name,
        });
      }
      await editScene(page, project.id, request.sceneId, request);
      return { results: [], credits: 0, sceneId: request.sceneId };
    } finally {
      await leaveScene(page, project.id).catch(() => undefined);
    }
  }

  /**
   * Continues a video: its last frame, saved in the project, becomes the start frame of a new video, generated as a
   * job of its own with the cost Flow shows.
   */
  private async runContinue(
    job: Job,
    request: ContinueRequest,
    onProgress?: (status: JobStatus) => void,
    onSpend?: (credits: number) => void,
  ): Promise<FlowJobResult> {
    const config = loadConfig();
    const page = await this.session.page();
    const project = await this.openExistingProject(page, request.project);
    const title = await openVideo(page, project, request.mediaId);
    const frameId = await saveLastFrame(page, title);
    // The frame is uploaded again as the start frame: its file stays next to the results.
    const outDir = request.outDir ?? config.outputDir;
    const frame = await downloadFrame(page, frameId, path.join(outDir, `${job.id}-frame`));
    const video = JobRequest.parse({
      type: "video",
      prompt: request.prompt,
      model: request.model,
      ratio: request.ratio,
      duration: request.duration,
      resolution: request.resolution,
      startFrame: frame,
      project: project.id,
      outDir: request.outDir,
      upscale: request.upscale,
      modelFromConfig: request.modelFromConfig,
    });
    return this.runJob(job, video, onProgress, onSpend);
  }

  /** Reads the balance after a job, writes it in the ledger with what it says was spent, and returns both. */
  private async readSpend(
    page: Page,
    jobId: string,
    balanceBefore: number | undefined,
  ): Promise<{ balance?: number; spent?: number }> {
    // The balance is a bonus: a failed read never fails a finished job.
    const balance = await readBalance(page)
      .then((credits) => this.remember(credits).credits)
      .catch(() => undefined);
    // A balance that went up (monthly credits, a top-up) says nothing about this job.
    const spent =
      balance !== undefined && balanceBefore !== undefined && balanceBefore >= balance
        ? balanceBefore - balance
        : undefined;
    if (balance !== undefined) {
      annotateSpend(jobId, { balance, ...(spent !== undefined ? { spent } : {}) });
    }
    return {
      ...(balance !== undefined ? { balance } : {}),
      ...(spent !== undefined ? { spent } : {}),
    };
  }

  private async runJob(
    job: Job,
    request: JobRequest,
    onProgress?: (status: JobStatus) => void,
    onSpend?: (credits: number) => void,
  ): Promise<FlowJobResult> {
    const references = planReferences(request);
    assertFilesExist(references);
    const config = loadConfig();
    // The balance before the job is the last one read: reading it again would add seconds to every job.
    const balanceBefore = this.lastBalance?.credits;
    const page = await this.session.page();
    await this.openProjectFor(page, request.project, request.newProject);
    await ensureClassicComposer(page);
    await clearComposer(page);

    // Only the configured default may be swapped for its successor: a model asked for by name always fails.
    const { cost, model, modelReplaced } = await applySettings(page, request, {
      allowModelReplacement: request.modelFromConfig === true,
    });

    await attachReferences(page, references, {
      acceptUploadRights: config.acceptUploadRights,
      log: createLogger({ level: config.logLevel }),
    });
    await fillPrompt(page, request.prompt);
    const before = await snapshotResults(page, request.type);
    await submitGeneration(page);
    recordSpend({ jobId: job.id, model, credits: cost, at: new Date().toISOString() });
    onSpend?.(cost);
    const projectUrl = page.url();
    let items: ResultItem[] = [];
    try {
      items = await waitForResults(page, request.type, before, request.outputs);

      onProgress?.("downloading");
      const outDir = request.outDir ?? config.outputDir;
      const results: JobResult[] = [];
      const originals: string[] = [];
      for (const [i, item] of items.entries()) {
        const file = await downloadResult(page, item, {
          type: request.type,
          upscale: request.upscale,
          outDir,
          jobId: job.id,
          n: i + 1,
        });
        writeSummary(file.path, { jobId: job.id, request, model, cost, flowUrl: projectUrl });
        results.push({
          path: file.path,
          type: request.type,
          ...(file.mediaId ? { mediaId: file.mediaId } : {}),
        });
        if (file.original) originals.push(path.basename(file.path));
      }
      const renamed = request.renameInFlow
        ? await this.renameResults(page, job.id, items)
        : undefined;
      const note = [
        ...(originals.length > 0
          ? [t("flow.download.originalInstead", { files: originals.join(", ") })]
          : []),
        ...(renamed ? [renamed] : []),
      ].join(" ");
      return {
        results,
        credits: cost,
        modelUsed: model,
        ...(modelReplaced ? { modelReplaced } : {}),
        ...(await this.readSpend(page, job.id, balanceBefore)),
        ...(note ? { note } : {}),
      };
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      // The media Flow already made can be downloaded by id instead of generated again.
      const media = items.flatMap((item) => (item.mediaId ? [item.mediaId] : [])).join(", ");
      throw new FlowPilotError(
        error instanceof FlowPilotError ? error.code : "post_submit_failed",
        media ? "flow.gen.failedAfterSubmitMedia" : "flow.gen.failedAfterSubmit",
        { reason, url: projectUrl, media },
      );
    }
  }

  /** Renames each result in Flow to `<project>-<file>`; returns a note naming the ones Flow did not rename. */
  private async renameResults(
    page: Page,
    jobId: string,
    items: ResultItem[],
  ): Promise<string | undefined> {
    const project = await selectors.projectTitle
      .locate(page)
      .first()
      .inputValue({ timeout: 5000 })
      .catch(() => "");
    const log = createLogger({ level: loadConfig().logLevel });
    const failed: string[] = [];
    for (const [i, item] of items.entries()) {
      const name = `${project}-${resultBaseName(jobId, i + 1)}`;
      if (!project || !(await renameResult(page, item, name, log))) failed.push(name);
    }
    return failed.length > 0 ? t("flow.rename.failed", { names: failed.join(", ") }) : undefined;
  }

  async close(options: { closeBrowser?: boolean } = {}): Promise<void> {
    if (options.closeBrowser) await this.session.closeBrowser();
    else await this.session.close();
  }

  /** Opens the named project, else the most recent one; never creates one. */
  private async openExistingProject(page: Page, project: string | undefined): Promise<ProjectRef> {
    if (project) return openProject(page, project);
    await openHome(page);
    const first = (await listProjects(page))[0];
    if (!first) {
      throw new FlowPilotError("project_not_found", "flow.nav.noProjects");
    }
    return openProject(page, first.id);
  }

  /** The project open on the page: its id from the address, its name from the title field. */
  private async openedProject(page: Page): Promise<ProjectRef> {
    const id = PROJECT_PATH_RE.exec(new URL(page.url()).pathname)?.[1];
    if (!id) throw new FlowPilotError("project_not_opened", "flow.nav.projectNotOpened");
    const name = await selectors.projectTitle
      .locate(page)
      .first()
      .inputValue({ timeout: 5000 })
      .catch(() => "");
    return { id, name };
  }

  /** Opens a new project when asked, else the named project, else the most recent one, else a new one. */
  private async openProjectFor(
    page: Page,
    project: string | undefined,
    newProject?: true | string,
  ): Promise<void> {
    if (newProject !== undefined) {
      await openHome(page);
      await createProject(page, newProject === true ? undefined : newProject);
      return;
    }
    if (project) {
      await openProject(page, project);
      return;
    }
    await openHome(page);
    const first = (await listProjects(page))[0];
    if (first) await openProject(page, first.id);
    else await createProject(page);
  }
}
