import fs from "node:fs";
import path from "node:path";
import type { Locator, Page } from "playwright-core";
import { FlowPilotError } from "../core/errors.js";
import { assertSaved, leaveViewer, viewerShown } from "./download.js";
import { clickRobust, dismissOverlays } from "./overlays.js";
import { fillPrompt } from "./prompt.js";
import { type UploadOptions, answerRights, attachProjectIngredient } from "./references.js";
import { readFailure } from "./results.js";
import { openSettings, parseCredits } from "./settings-read.js";
import {
  EDIT_PATH_RE,
  EDIT_PROGRESS_CSS,
  EDIT_PROMPT_LABEL,
  EXTEND_PROMPT_LABEL,
  HISTORY_STEP_CSS,
  PLAYER_CLOCK_RE,
  PROGRESS_RE,
  SCENE_PATH_RE,
  SELECTED_CLASS,
  TIMELINE_CLIP_CSS,
  clipPicker,
  clipPickerOptions,
  framePanel,
  framePanelConfirm,
  framePanelSearch,
  historyStepSelectedTile,
  historyStepThumbnail,
  historyStepTile,
  mediaUrl,
  resultByMediaId,
  sceneUrl,
  selectors,
} from "./selectors.js";

/** The longest segment of a video Flow edits at once. */
export const EDIT_MAX_SECONDS = 10;
/** The model Flow edits videos with. */
export const EDIT_MODEL = "Omni 1.1 Flash";

const TIMEOUT_MS = 15 * 60_000;
const POLL_MS = 1500;
const READY_TIMEOUT_MS = 15000;

const historySteps = (page: Page) => page.locator(HISTORY_STEP_CSS);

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

/**
 * Types the prompt in the viewer's edit composer, whose box is named `label`, reads the cost Flow shows and starts the
 * generation. Returns the cost.
 */
async function submit(page: Page, label: string, prompt: string): Promise<number> {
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
  // Flow shows the cost in a tooltip of the button, with the mouse on it: "Generating will use N credits".
  await button.hover({ timeout: 5000 });
  const text = await page
    .locator(".credit-cost-tooltip")
    .first()
    .textContent({ timeout: 5000 })
    .catch(() => null);
  const cost = parseCredits(text ?? "");
  if (cost === undefined)
    throw new FlowPilotError("credits_unreadable", "flow.gen.creditsUnreadable");
  await clickRobust(button);
  return cost;
}

/** Fails on a failure banner that was not on the page before the submit. */
async function assertNoNewFailure(page: Page, before: string | undefined): Promise<void> {
  const failure = await readFailure(page);
  if (failure && failure.code !== before) throw new FlowPilotError(failure.code, failure.key);
}

/** The cost Flow shows for the prompt box as it is, in its settings: "Generating will use N credits". */
export async function readShownCost(page: Page): Promise<number> {
  await openSettings(page);
  const text = await selectors.creditLine
    .locate(page)
    .first()
    .textContent({ timeout: 3000 })
    .catch(() => null);
  await dismissOverlays(page);
  const cost = parseCredits(text ?? "");
  if (cost === undefined)
    throw new FlowPilotError("credits_unreadable", "flow.gen.creditsUnreadable");
  return cost;
}

/** Start and end, in seconds of the video, of the segment the trimming window keeps, and the video's length. */
async function readTrim(trimmer: Locator, scale: number) {
  const box = await trimmer.locator(".timeline-trim-box").boundingBox();
  const strip = await trimmer.locator(".timeline-clip-strip").boundingBox();
  if (!box || !strip) throw new FlowPilotError("segment_not_set", "flow.edit.segmentNotSet");
  // The box stays at the left of the window; the strip of frames moves under it as the start moves.
  const start = (box.x - strip.x) / scale;
  return { start, end: start + box.width / scale, length: strip.width / scale };
}

/** "00:10:00" of the trimming window's player: minutes, seconds and frames. */
const clockSeconds = (text: string) => {
  const [m = 0, s = 0] = text.trim().split(":").map(Number);
  return m * 60 + s;
};

/**
 * Keeps the segment from `from` to `to` seconds in the open trimming window, with its start and end handles. The
 * window opens on the first 10 s of the video, or all of a shorter one; left out, `from` is 0 and `to` is 10 s after
 * `from` or the end. A video longer than 10 s needs a segment.
 */
async function trimSegment(page: Page, from?: number, to?: number): Promise<void> {
  const trimmer = framePanel(page).locator("flow-video-trimmer-timeline");
  await trimmer.waitFor({ state: "visible", timeout: 15000 }).catch(() => {
    throw new FlowPilotError("segment_not_set", "flow.edit.segmentNotSet");
  });
  // The scale comes from the window as it opens: its player shows the window's length last.
  const clocks = await framePanel(page)
    .getByText(/^\s*\d\d:\d\d:\d\d\s*$/)
    .allTextContents();
  const opened = clockSeconds(clocks[clocks.length - 1] ?? "");
  const box = await trimmer.locator(".timeline-trim-box").boundingBox();
  if (!opened || !box) throw new FlowPilotError("segment_not_set", "flow.edit.segmentNotSet");
  const scale = box.width / opened;
  const { length } = await readTrim(trimmer, scale);
  if (from === undefined && to === undefined) {
    if (length > EDIT_MAX_SECONDS + 0.1) {
      throw new FlowPilotError("edit_too_long", "flow.edit.tooLong", { max: EDIT_MAX_SECONDS });
    }
    return;
  }
  const start = from ?? 0;
  const end = to ?? Math.min(length, start + EDIT_MAX_SECONDS);
  if (end <= start || end - start > EDIT_MAX_SECONDS || end > length + 0.1) {
    throw new FlowPilotError("segment_invalid", "flow.edit.segmentInvalid", {
      from: start,
      to: Math.round(end * 10) / 10,
      length: Math.round(length * 10) / 10,
      max: EDIT_MAX_SECONDS,
    });
  }
  const drag = async (side: "start" | "end", seconds: number) => {
    const b = await trimmer.locator(`.timeline-handle-${side}`).boundingBox();
    if (!b) throw new FlowPilotError("segment_not_set", "flow.edit.segmentNotSet");
    const at = { x: b.x + b.width / 2, y: b.y + b.height / 2 };
    await page.mouse.move(at.x, at.y);
    await page.mouse.down();
    await page.mouse.move(at.x + seconds * scale, at.y, { steps: 20 });
    await page.mouse.up();
    await page.waitForTimeout(500);
  };
  const near = (a: number, b: number) => Math.abs(a - b) < 0.15;
  // The window keeps at most 10 s: the start moves as far as the end allows, then the end follows, in turns.
  for (let i = 0; i < 6; i += 1) {
    let now = await readTrim(trimmer, scale);
    if (near(now.start, start) && near(now.end, end)) return;
    if (!near(now.start, start)) await drag("start", Math.min(start, now.end - 1) - now.start);
    now = await readTrim(trimmer, scale);
    if (!near(now.end, end)) {
      await drag("end", Math.min(end, now.start + EDIT_MAX_SECONDS) - now.end);
    }
  }
  throw new FlowPilotError("segment_not_set", "flow.edit.segmentNotSet");
}

/**
 * Adds a video of the project to the prompt box as Flow's help says: "+", the video in the panel, its segment in the
 * trimming window, "Add to prompt". The panel shows titles only: the video is the one whose preview plays its
 * thumbnail id; a click selects an option and a click on the selected one adds it untrimmed.
 */
export async function attachVideo(
  page: Page,
  video: { title: string; thumbnail: string },
  from?: number,
  to?: number,
): Promise<void> {
  const chips = await selectors.ingredientChips.locate(page).count();
  await clickRobust(selectors.addIngredientsButton.locate(page));
  const panel = framePanel(page);
  await panel.waitFor({ state: "visible", timeout: 10000 }).catch(() => {
    throw new FlowPilotError("references_not_attached", "flow.refs.framePanelNotOpen");
  });
  try {
    await framePanelSearch(page)
      .first()
      .fill(video.title)
      .catch(() => undefined);
    const options = panel.getByRole("option").filter({ hasText: video.title });
    await options
      .first()
      .waitFor({ state: "visible", timeout: 15000 })
      .catch(() => undefined);
    const preview = panel.locator(`video[src*=${JSON.stringify(`/video/${video.thumbnail}`)}]`);
    let found = false;
    for (let i = 0, count = await options.count(); i < count && !found; i += 1) {
      const option = options.nth(i);
      // A click on the active option adds it at once, with no trimming: it is only checked.
      const active = await option.evaluate((el) => el.classList.contains("asset-item-active"));
      if (!active) await clickRobust(option);
      found = await preview
        .first()
        .waitFor({ state: "attached", timeout: 5000 })
        .then(
          () => true,
          () => false,
        );
    }
    if (!found) {
      throw new FlowPilotError("clip_not_found", "flow.edit.videoNotInPanel", {
        title: video.title,
      });
    }
    await trimSegment(page, from, to);
    await clickRobust(framePanelConfirm(page).first());
    await panel.waitFor({ state: "hidden", timeout: 10000 });
  } catch (error) {
    await page.keyboard.press("Escape");
    throw error;
  }
  for (let i = 0; i < 10; i += 1) {
    if ((await selectors.ingredientChips.locate(page).count()) > chips) return;
    await page.waitForTimeout(500);
  }
  throw new FlowPilotError("references_not_attached", "flow.refs.notAttached", {
    expected: 1,
    found: 0,
  });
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
 * the video and the clip, which Flow opens; a scene gets the clip at its end. `onSubmitted` is called right after the
 * submit with the cost Flow showed. Returns the id of the scene.
 */
export async function extendVideo(
  page: Page,
  prompt: string,
  onSubmitted: (cost: number) => void,
): Promise<string> {
  const failure = (await readFailure(page))?.code;
  const inScene = SCENE_PATH_RE.test(page.url());
  const before = await clips(page).count();
  await openExtend(page);
  onSubmitted(await submit(page, EXTEND_PROMPT_LABEL, prompt));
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
 * Edits a video in the viewer with Omni 1.1 Flash, optionally attaching ingredients from "+"
 * and continuing from the last turn of the history when `followUp` is true. `onSubmitted` is
 * called with the cost Flow showed. Returns the mediaId of the edited video.
 */
export async function editVideo(
  page: Page,
  request: {
    prompt: string;
    ingredients?: string[];
    followUp?: boolean;
  },
  onSubmitted: (cost: number) => void,
): Promise<string> {
  const failure = (await readFailure(page))?.code;
  const before = await historySteps(page).count();
  if (request.followUp) {
    if (before === 0) {
      throw new FlowPilotError("no_history", "flow.edit.noHistory");
    }
    const lastStep = historySteps(page).last();
    const lastTile = historyStepTile(lastStep);
    await clickRobust(lastTile);
    const isSelected =
      (await historyStepSelectedTile(lastStep).count()) > 0 ||
      (await lastTile
        .evaluate((el, sel) => el.classList.contains(sel), SELECTED_CLASS)
        .catch(() => false));
    if (!isSelected) {
      throw new FlowPilotError("follow_up_not_selected", "flow.edit.followUpNotSelected");
    }
  }
  if (request.ingredients) {
    for (const nameOrId of request.ingredients) {
      await attachProjectIngredient(page, nameOrId);
    }
  }
  onSubmitted(await submit(page, EDIT_PROMPT_LABEL, request.prompt));
  const deadline = Date.now() + TIMEOUT_MS;
  while (Date.now() < deadline) {
    const progress =
      (await page.locator(EDIT_PROGRESS_CSS).count()) > 0 ||
      (await page.locator("main").getByText(PROGRESS_RE).count()) > 0;
    const added = (await historySteps(page).count()) > before;
    const step = historySteps(page).last();
    const hasThumb = (await historyStepThumbnail(step).count()) > 0;
    if (added && !progress && hasThumb) {
      const mediaId = EDIT_PATH_RE.exec(page.url())?.[1];
      if (!mediaId) {
        throw new FlowPilotError("media_id_missing", "flow.edit.mediaIdMissing");
      }
      return mediaId;
    }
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
