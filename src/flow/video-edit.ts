import fs from "node:fs";
import path from "node:path";
import type { Locator, Page } from "playwright-core";
import { FlowPilotError } from "../core/errors.js";
import { assertSaved, leaveViewer, viewerShown } from "./download.js";
import { clickRobust, dismissOverlays } from "./overlays.js";
import { fillPrompt } from "./prompt.js";
import { type UploadOptions, answerRights } from "./references.js";
import { readFailure } from "./results.js";
import {
  EDIT_PATH_RE,
  EDIT_PROGRESS_CSS,
  EDIT_PROMPT_LABEL,
  EXTEND_PROMPT_LABEL,
  GRID_MEDIA_CSS,
  HISTORY_STEP_CSS,
  PLAYER_CLOCK_RE,
  PROGRESS_RE,
  SCENE_PATH_RE,
  TIMELINE_CLIP_CSS,
  clipPicker,
  clipPickerOptions,
  mediaUrl,
  resultByMediaId,
  sceneUrl,
  selectors,
} from "./selectors.js";

/**
 * What an edit and an extension cost on the owner's plan (Google AI Pro), measured from the balance in October 2026:
 * Flow shows no cost before either. The edit was of a 4 s clip; the extension adds 8 s of Veo 3.1 Lite.
 */
export const EDIT_CREDITS = 20;
export const EXTEND_CREDITS = 10;

const TIMEOUT_MS = 15 * 60_000;
const POLL_MS = 1500;
const READY_TIMEOUT_MS = 15000;

const historySteps = (page: Page) => page.locator(HISTORY_STEP_CSS);
const normalized = (text: string) => text.replace(/\s+/g, " ").trim();

/** Opens a video of the project in the viewer and returns its title; an image is refused. */
export async function openVideo(
  page: Page,
  project: { id: string; name: string },
  mediaId: string,
): Promise<string> {
  await page.goto(mediaUrl(project.id, mediaId), { waitUntil: "domcontentloaded" });
  if (!(await viewerShown(page))) {
    throw new FlowPilotError("media_not_found", "flow.download.mediaNotFound", {
      id: mediaId,
      project: project.name,
    });
  }
  // Only a video has "Save frame".
  const video = await selectors.saveFrameButton
    .locate(page)
    .first()
    .waitFor({ state: "visible", timeout: 10000 })
    .then(
      () => true,
      () => false,
    );
  if (!video) throw new FlowPilotError("not_a_video", "flow.edit.notAVideo", { id: mediaId });
  // In the viewer the title field holds the title of the media.
  return selectors.projectTitle
    .locate(page)
    .first()
    .inputValue({ timeout: 5000 })
    .catch(() => "");
}

/** Types the prompt in the viewer's edit composer, whose box is named `label`, and starts the generation. */
async function submit(page: Page, label: string, prompt: string): Promise<void> {
  const box = page
    .locator(
      `flow-edit-video-prompt-box [contenteditable="true"][aria-label=${JSON.stringify(label)}]`,
    )
    .first();
  await box.waitFor({ state: "visible", timeout: 10000 }).catch(() => {
    throw new FlowPilotError("edit_composer_missing", "flow.edit.composerMissing");
  });
  await fillPrompt(page, prompt, box);
  const button = selectors.editSubmitButton.locate(page).first();
  const deadline = Date.now() + READY_TIMEOUT_MS;
  while (!(await button.isEnabled().catch(() => false))) {
    if (Date.now() > deadline) {
      throw new FlowPilotError("submit_not_ready", "flow.gen.submitNotReady");
    }
    await page.waitForTimeout(500);
  }
  await clickRobust(button);
}

/** Fails on a failure banner that was not on the page before the submit. */
async function assertNoNewFailure(page: Page, before: string | undefined): Promise<void> {
  const failure = await readFailure(page);
  if (failure && failure.code !== before) throw new FlowPilotError(failure.code, failure.key);
}

/**
 * Edits the video open in the viewer. Flow adds the result to the video's history as a new version, with no cost
 * shown first; `onSubmitted` is called right after the submit.
 */
export async function editVideo(
  page: Page,
  prompt: string,
  onSubmitted: () => void,
): Promise<void> {
  const before = await historySteps(page).count();
  const failure = (await readFailure(page))?.code;
  await submit(page, EDIT_PROMPT_LABEL, prompt);
  onSubmitted();
  // The progress shows as "NN%" and goes away when the new version is in the history.
  const deadline = Date.now() + TIMEOUT_MS;
  let seen = false;
  while (Date.now() < deadline) {
    if ((await page.locator(EDIT_PROGRESS_CSS).count()) > 0) seen = true;
    else if (seen && (await historySteps(page).count()) > before) return;
    await assertNoNewFailure(page, failure);
    await page.waitForTimeout(POLL_MS);
  }
  throw new FlowPilotError("generation_timeout", "flow.gen.timeout", {
    minutes: Math.round(TIMEOUT_MS / 60_000),
  });
}

/** The prompts of the versions of the media open in the viewer, oldest first. */
const versionPrompts = (page: Page) =>
  historySteps(page)
    .locator(".prompt-text")
    .evaluateAll((els) => els.map((el) => (el as HTMLElement).innerText));

/**
 * Saves the newest version of the media open in the viewer as a media of its own ("Save to projects") and returns
 * its id. The copy is the newest media of the project, so the first of the grid; it is recognised by its only
 * version, whose prompt is the edit's.
 */
export async function saveNewestVersion(
  page: Page,
  sourceId: string,
  prompt: string,
): Promise<string> {
  const step = historySteps(page).last();
  // The version's buttons show only with the mouse on its video.
  await step.locator("flow-video-tile").first().hover({ timeout: 5000 });
  await clickRobust(step.locator('button[aria-label="More options"]'));
  await clickRobust(selectors.saveToProjectsMenuItem.locate(page).first());
  await leaveViewer(page);
  for (let i = 0; i < 10; i += 1) {
    await page.waitForTimeout(2000);
    await clickRobust(page.locator(GRID_MEDIA_CSS).first());
    await page.waitForURL(EDIT_PATH_RE, { timeout: 15000 }).catch(() => undefined);
    const id = EDIT_PATH_RE.exec(page.url())?.[1];
    if (id && id !== sourceId) {
      await historySteps(page)
        .first()
        .waitFor({ state: "visible", timeout: 10000 })
        .catch(() => undefined);
      const prompts = await versionPrompts(page);
      if (prompts.length === 1 && normalized(prompts[0] ?? "") === normalized(prompt)) {
        await leaveViewer(page);
        return id;
      }
    }
    await leaveViewer(page);
  }
  throw new FlowPilotError("edit_not_saved", "flow.edit.notSaved");
}

/** The clips of the timeline of the video or the scene open in the viewer, in order. */
export const clips = (page: Page): Locator => page.locator(TIMELINE_CLIP_CSS);

/**
 * Opens a scene of the project, or else the video with that id in the viewer. A scene shows its clips on the
 * timeline; a video's id opened as a scene makes Flow show "Something went wrong".
 */
export async function openSceneOrVideo(
  page: Page,
  project: { id: string; name: string },
  id: string,
): Promise<{ scene: boolean }> {
  if (await openScene(page, project.id, id)) return { scene: true };
  await openVideo(page, project, id);
  return { scene: false };
}

/** Opens the scene with this id; false when the id is not a scene of the project. */
export async function openScene(page: Page, projectId: string, id: string): Promise<boolean> {
  await page.goto(sceneUrl(projectId, id), { waitUntil: "domcontentloaded" });
  const scene = clips(page)
    .first()
    .waitFor({ state: "attached", timeout: 20000 })
    .then(
      () => true,
      () => false,
    );
  const notScene = page
    .getByText(/something went wrong/i)
    .first()
    .waitFor({ state: "visible", timeout: 20000 })
    .then(
      () => false,
      () => false,
    );
  return Promise.race([scene, notScene]);
}

/**
 * Waits for the timeline to draw the frames of every clip: it draws its clips again while it loads them, and a click
 * meanwhile lands on another clip.
 */
export const timelineReady = (page: Page) =>
  page
    .waitForFunction(
      (css) =>
        [...document.querySelectorAll(css)].every((c) =>
          c.querySelector("flow-thumbnail-strip img"),
        ),
      TIMELINE_CLIP_CSS,
      { timeout: 30000 },
    )
    .then(
      () => undefined,
      () => undefined,
    );

/** Selects clip `n` (from 1) of the timeline and waits for Flow to show it selected. */
export async function selectClip(page: Page, n: number): Promise<void> {
  await timelineReady(page);
  await clips(page)
    .nth(n - 1)
    .locator(".clip-body")
    .click({ timeout: 10000 });
  await page
    .waitForFunction(
      ({ css, i }) => document.querySelectorAll(css)[i]?.classList.contains("selected") === true,
      { css: TIMELINE_CLIP_CSS, i: n - 1 },
      { timeout: 10000 },
    )
    .catch(() => {
      throw new FlowPilotError("clip_not_found", "flow.edit.clipNotSelected", { n });
    });
}

/** Selects clip `n` (from 1) of the timeline and opens its "+" menu ("Add clip", "Extend"), shown on it only. */
async function openClipMenu(page: Page, n: number): Promise<void> {
  await selectClip(page, n);
  const add = clips(page)
    .nth(n - 1)
    .locator('button[aria-label="Add clip"]');
  await add.waitFor({ state: "visible", timeout: 10000 });
  await add.click({ timeout: 10000 });
}

/** Opens the extension after the last clip of the timeline; Flow extends clips made with Veo only. */
async function openExtend(page: Page): Promise<void> {
  await openClipMenu(page, await clips(page).count());
  const item = selectors.extendMenuItem.locate(page).first();
  await item.waitFor({ state: "visible", timeout: 5000 }).catch(() => {
    throw new FlowPilotError("extend_unavailable", "flow.edit.extendMenuMissing");
  });
  if (await item.isDisabled()) {
    // Flow says why in the item's tooltip, e.g. "Only Veo-generated videos can be extended".
    const reason = await item.evaluate(
      (el) =>
        document.getElementById(el.getAttribute("aria-describedby") ?? "")?.textContent?.trim() ??
        "",
    );
    await dismissOverlays(page);
    throw new FlowPilotError("extend_unavailable", "flow.edit.extendUnavailable", { reason });
  }
  await clickMenuItem(item);
}

/**
 * Clicks an item of a clip's "+" menu. A mouse click on it also reaches the timeline under the menu and selects
 * another clip, which the new clip would then follow: the item is clicked in the page instead.
 */
export const clickMenuItem = (item: Locator) => item.evaluate((el) => (el as HTMLElement).click());

/** Whether clip `n` (from 1) is the selected one, the clip a new clip goes after. */
const isSelected = (page: Page, n: number) =>
  clips(page)
    .nth(n - 1)
    .evaluate((el) => el.classList.contains("selected"));

/**
 * Extends the video or the scene open in the viewer with a new clip after its last one. A video becomes a scene of
 * the video and the clip, which Flow opens; a scene gets the clip at its end. Flow shows no cost first; `onSubmitted`
 * is called right after the submit. Returns the id of the scene.
 */
export async function extendVideo(
  page: Page,
  prompt: string,
  onSubmitted: () => void,
): Promise<string> {
  const failure = (await readFailure(page))?.code;
  const inScene = SCENE_PATH_RE.test(page.url());
  const before = await clips(page).count();
  await openExtend(page);
  await submit(page, EXTEND_PROMPT_LABEL, prompt);
  onSubmitted();
  if (!inScene) {
    await page.waitForURL(SCENE_PATH_RE, { timeout: 60000 }).catch(() => {
      throw new FlowPilotError("extend_not_started", "flow.edit.extendNotStarted");
    });
  }
  const sceneId = SCENE_PATH_RE.exec(page.url())?.[1] ?? "";
  // The new clip is the last one of the scene; it is done when it shows its frames and no progress is left.
  const deadline = Date.now() + TIMEOUT_MS;
  while (Date.now() < deadline) {
    const progress =
      (await page.locator(EDIT_PROGRESS_CSS).count()) > 0 ||
      (await page.locator("main").getByText(PROGRESS_RE).count()) > 0;
    const added = !inScene || (await clips(page).count()) > before;
    const clip = clips(page).last();
    // While Flow generates it, the clip is a "pending-placeholder" with no frames.
    const pending = await clip.evaluate((el) => el.classList.contains("pending-placeholder"));
    const frames = await clip.locator("flow-thumbnail-strip img").count();
    if (added && !progress && !pending && frames > 0) return sceneId;
    await assertNoNewFailure(page, failure);
    await page.waitForTimeout(POLL_MS);
  }
  throw new FlowPilotError("generation_timeout", "flow.gen.timeout", {
    minutes: Math.round(TIMEOUT_MS / 60_000),
  });
}

/**
 * The id of the thumbnail of the media open in the viewer: Flow's "Select media" dialog plays a video from that id,
 * the only way to tell apart videos that share a title there.
 */
export async function viewerThumbnail(page: Page): Promise<string> {
  // The rail draws the thumbnail a few seconds after the viewer, from Flow's or Google's storage host.
  const thumbnail = page
    .locator('flow-navigation-rail-thumbnail button[aria-current="true"] img')
    .and(page.locator('img[src*="/image/"], img[src*="/video/"]'))
    .first();
  const src = await thumbnail
    .waitFor({ state: "attached", timeout: 20000 })
    .then(() => thumbnail.getAttribute("src"))
    .catch(() => null);
  const id = /\/(?:image|video)\/([0-9a-f-]{36})/i.exec(src ?? "")?.[1];
  if (!id) throw new FlowPilotError("clip_not_found", "flow.edit.noThumbnail");
  return id;
}

/** Whether the preview of the "Select media" dialog plays the video with this thumbnail id. */
const previewShows = (page: Page, thumbnail: string) =>
  clipPicker(page)
    .locator(`video[src*=${JSON.stringify(`/video/${thumbnail}`)}]`)
    .first()
    .waitFor({ state: "attached", timeout: 5000 })
    .then(
      () => true,
      () => false,
    );

/**
 * Selects in the open "Select media" dialog the video with this title and thumbnail id. A click selects a video and
 * a second click on the selected one adds it at once, so the selected video is only checked, never clicked.
 */
async function pickVideo(page: Page, video: { title: string; thumbnail: string }): Promise<void> {
  await clipPicker(page)
    .getByRole("textbox", { name: /search assets/i })
    .fill(video.title)
    .catch(() => undefined);
  await page.waitForTimeout(1500);
  const options = clipPickerOptions(page);
  const count = await options.count();
  for (let i = 0; i < count; i += 1) {
    const option = options.nth(i);
    if ((await option.getAttribute("aria-selected")) !== "true") await clickRobust(option);
    if (await previewShows(page, video.thumbnail)) return;
  }
  throw new FlowPilotError("clip_not_found", "flow.edit.clipNotInPicker", { title: video.title });
}

const escapeRe = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Selects a file in the open "Select media" dialog: the upload of the project named like the file, without its
 * extension, else the file uploaded now. Flow lists an upload at once as "Uploading", and a clip added before it is
 * done never reaches the scene; the upload is not selected by itself.
 */
async function pickUpload(page: Page, file: string, opts: UploadOptions): Promise<void> {
  const name = path.parse(file).name;
  await clipPicker(page)
    .getByRole("textbox", { name: /search assets/i })
    .fill(name)
    .catch(() => undefined);
  await page.waitForTimeout(1500);
  const option = clipPickerOptions(page)
    .filter({
      has: page.locator(".asset-title", { hasText: new RegExp(`^\\s*${escapeRe(name)}\\s*$`) }),
    })
    .filter({ hasNotText: /uploading/i })
    .first();
  if (!(await option.isVisible().catch(() => false))) {
    const [chooser] = await Promise.all([
      page.waitForEvent("filechooser", { timeout: 15000 }),
      // A file chooser opens only for a real click.
      clickRobust(clipPicker(page).getByRole("button", { name: /upload media/i })),
    ]);
    await chooser.setFiles(file);
    await answerRights(page, file, opts);
    await option.waitFor({ state: "visible", timeout: 180000 }).catch(() => {
      throw new FlowPilotError("references_not_attached", "flow.refs.uploadFailed", { path: file });
    });
  }
  if ((await option.getAttribute("aria-selected")) !== "true") await clickRobust(option);
}

/**
 * Adds a clip after clip `after` (from 1; left out, the last) of the video or the scene open in the viewer: a video of
 * the project, or a file uploaded now. A video becomes a scene of the video and the clip, which Flow opens after a few
 * seconds. Returns the id of the scene.
 */
export async function addClip(
  page: Page,
  clip: { video?: { title: string; thumbnail: string }; file?: string; after?: number },
  opts: UploadOptions,
): Promise<string> {
  const count = await clips(page).count();
  const after = clip.after ?? count;
  if (after < 1 || after > count) {
    throw new FlowPilotError("clip_not_found", "flow.edit.noSuchClip", { n: after, count });
  }
  const inScene = SCENE_PATH_RE.test(page.url());
  await openClipMenu(page, after);
  const item = page.locator("flow-menu-item.add-clip-option button").first();
  await item.waitFor({ state: "visible", timeout: 5000 }).catch(() => {
    throw new FlowPilotError("clip_not_added", "flow.edit.pickerNotOpened");
  });
  await clickMenuItem(item);
  await clipPicker(page)
    .waitFor({ state: "visible", timeout: 15000 })
    .catch(() => {
      throw new FlowPilotError("clip_not_added", "flow.edit.pickerNotOpened");
    });
  // The clip goes after the selected clip: with another one selected, nothing is added.
  if (!(await isSelected(page, after))) {
    await page.keyboard.press("Escape");
    throw new FlowPilotError("clip_not_added", "flow.edit.wrongClip", { n: after });
  }
  if (clip.file !== undefined) await pickUpload(page, clip.file, opts);
  else if (clip.video) await pickVideo(page, clip.video);
  await clickRobust(clipPicker(page).getByRole("button", { name: /add media/i }));
  await clipPicker(page)
    .waitFor({ state: "hidden", timeout: 15000 })
    .catch(() => undefined);
  if (!inScene) {
    await page.waitForURL(SCENE_PATH_RE, { timeout: 60000 }).catch(() => {
      throw new FlowPilotError("clip_not_added", "flow.edit.clipNotAdded");
    });
  }
  // The new clip comes right after clip `after`, and shows its frames once Flow has it.
  const added = await page
    .waitForFunction(
      ({ css, total }) => document.querySelectorAll(css).length > total,
      { css: TIMELINE_CLIP_CSS, total: inScene ? count : 1 },
      { timeout: 60000 },
    )
    .then(
      () => true,
      () => false,
    );
  if (!added) throw new FlowPilotError("clip_not_added", "flow.edit.clipNotAdded");
  await clips(page)
    .nth(after)
    .locator("flow-thumbnail-strip img")
    .first()
    .waitFor({ state: "attached", timeout: 120000 })
    .catch(() => undefined);
  return SCENE_PATH_RE.exec(page.url())?.[1] ?? "";
}

/**
 * Downloads a saved frame as it is and returns the file. It is opened from the grid: opened from its address right
 * after it is saved, Flow keeps its download disabled. Its viewer has "Download" in the "More options" menu of its
 * only version, shown with the mouse on the version's image.
 */
export async function downloadFrame(
  page: Page,
  frameId: string,
  basePath: string,
): Promise<string> {
  await clickRobust(resultByMediaId(page, frameId).first());
  await page.waitForURL(EDIT_PATH_RE, { timeout: 15000 }).catch(() => {
    throw new FlowPilotError("viewer_not_opened", "flow.download.viewerNotOpened");
  });
  try {
    const step = historySteps(page).last();
    await step.locator("flow-image-tile").first().hover({ timeout: 15000 });
    const more = step.locator('button[aria-label="More options"]');
    fs.mkdirSync(path.dirname(basePath), { recursive: true });
    const [download] = await Promise.all([
      page.waitForEvent("download", { timeout: 60000 }).catch(() => {
        throw new FlowPilotError("download_timeout", "flow.download.timeout", {
          quality: "original",
        });
      }),
      clickRobust(more).then(() =>
        clickRobust(page.locator("[role=menuitem]:visible").filter({ hasText: /download/i })),
      ),
    ]);
    const file = basePath + (path.extname(download.suggestedFilename()) || ".png");
    await download.saveAs(file);
    return assertSaved(file);
  } finally {
    await leaveViewer(page);
  }
}

/** Parks the player of the open video on its last frame. */
async function goToEnd(page: Page): Promise<void> {
  for (let i = 0; i < 3; i += 1) {
    const clock = PLAYER_CLOCK_RE.exec(await page.locator("main").innerText());
    if (clock && clock[1] === clock[2] && clock[1] !== "00:00:00") return;
    await clickRobust(selectors.skipToEndButton.locate(page).first());
    await page.waitForTimeout(1500);
  }
  throw new FlowPilotError("frame_not_saved", "flow.edit.notAtEnd");
}

/**
 * Saves the last frame of the video open in the viewer with Flow's "Save frame" and returns the id of the image
 * Flow makes of it, "Saved frame from <title>": the newest media, so the first of the grid with that title.
 */
export async function saveLastFrame(page: Page, title: string): Promise<string> {
  await goToEnd(page);
  await clickRobust(selectors.saveFrameButton.locate(page).first());
  const saving = page.getByText(/saving frame/i).first();
  await saving.waitFor({ state: "visible", timeout: 5000 }).catch(() => undefined);
  await saving.waitFor({ state: "hidden", timeout: 30000 }).catch(() => undefined);
  await leaveViewer(page);
  const image = page
    .locator(`flow-grid-tile-container[aria-label=${JSON.stringify(`Saved frame from ${title}`)}]`)
    .first()
    .locator("img[data-media-id]");
  await image.waitFor({ state: "attached", timeout: 30000 }).catch(() => {
    throw new FlowPilotError("frame_not_saved", "flow.edit.frameNotSaved");
  });
  return (await image.getAttribute("data-media-id")) ?? "";
}
