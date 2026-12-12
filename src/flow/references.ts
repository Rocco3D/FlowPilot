import fs from "node:fs";
import path from "node:path";
import type { Locator, Page } from "playwright-core";
import { FlowPilotError } from "../core/errors.js";
import type { Logger } from "../core/logger.js";
import type { JobRequest } from "../core/schemas.js";
import { clickRobust, dismissOverlays } from "./overlays.js";
import { optionNotAvailable } from "./settings-apply.js";
import {
  assetForFile,
  assetOption,
  frameSlot,
  framePanel,
  framePanelAsset,
  framePanelAssetItems,
  framePanelClose,
  framePanelConfirm,
  framePanelOptions,
  framePanelProject,
  framePanelSearch,
  framePanelTab,
  framePanelUpload,
  framePanelUploading,
  selectors,
} from "./selectors.js";

type Slot = "Start" | "End";
type RefInput = Pick<
  JobRequest,
  "type" | "startFrame" | "endFrame" | "ingredients" | "characters" | "characterProject"
>;

export interface ReferencePlan {
  frames: { slot: Slot; file: string }[];
  /** Files uploaded through the ingredients button. */
  ingredients: string[];
  characters: string[];
  /** The project the characters are taken from; left out, the open one. */
  characterProject?: string;
}

const invalid = (key: string) => new FlowPilotError("invalid_input", key);

/** Decides which slots and uploads a request needs. Throws on invalid combinations. */
export function planReferences(request: RefInput): ReferencePlan {
  const frames: ReferencePlan["frames"] = [];
  if (request.startFrame) frames.push({ slot: "Start", file: request.startFrame });
  if (request.endFrame) frames.push({ slot: "End", file: request.endFrame });
  const ingredients = request.ingredients ?? [];
  const characters = request.characters ?? [];
  if (frames.length > 0 && request.type !== "video") throw invalid("flow.refs.framesVideoOnly");
  if (frames.length > 0 && (ingredients.length > 0 || characters.length > 0)) {
    throw invalid("flow.refs.framesExclusive");
  }
  return {
    frames,
    ingredients,
    characters,
    ...(request.characterProject ? { characterProject: request.characterProject } : {}),
  };
}

/** Number of new references the prompt area must show, given which frame slots were skipped. */
export function expectedNewReferences(plan: ReferencePlan, filledSlots: Slot[] = []): number {
  return (
    plan.frames.filter((f) => !filledSlots.includes(f.slot)).length +
    plan.ingredients.length +
    plan.characters.length
  );
}

/** Throws `input_file_not_found` for the first missing file. Run before touching Flow. */
export function assertFilesExist(
  plan: ReferencePlan,
  exists: (file: string) => boolean = fs.existsSync,
): void {
  for (const file of [...plan.frames.map((f) => f.file), ...plan.ingredients]) {
    if (!exists(file)) {
      throw new FlowPilotError("input_file_not_found", "flow.refs.fileNotFound", { path: file });
    }
  }
}

async function waitDialog(page: Page): Promise<Locator> {
  const d = selectors.mediaDialog.locate(page).first();
  await d.waitFor({ state: "visible", timeout: 10_000 }).catch(() => {
    throw new FlowPilotError("references_not_attached", "flow.refs.dialogNotOpen");
  });
  await selectors.mediaDialogLoading
    .locate(page)
    .first()
    .waitFor({ state: "hidden", timeout: 15_000 })
    .catch(() => undefined);
  return d;
}

/** Clicks the confirm button only if the dialog has one, then closes the dialog if still open. */
async function finishDialog(page: Page, d: Locator): Promise<void> {
  const confirm = selectors.mediaDialogConfirm.locate(page).first();
  if (await confirm.isVisible().catch(() => false)) await clickRobust(confirm);
  await d.waitFor({ state: "hidden", timeout: 3000 }).catch(async () => {
    await clickRobust(selectors.mediaDialogClose.locate(page)).catch(() => undefined);
    await d.waitFor({ state: "hidden", timeout: 5000 });
  });
}

export interface UploadOptions {
  acceptUploadRights: boolean;
  log?: Logger;
}

/** Answers the rights dialog Flow shows after an upload, if it appears. */
export async function answerRights(page: Page, file: string, opts: UploadOptions): Promise<void> {
  const rights = selectors.rightsDialog.locate(page).first();
  const shown = await rights
    .waitFor({ state: "visible", timeout: 10_000 })
    .then(() => true)
    .catch(() => false);
  if (!shown) return;
  if (!opts.acceptUploadRights) {
    await clickRobust(selectors.rightsCancel.locate(page)).catch(() => undefined);
    throw new FlowPilotError("upload_rights_not_accepted", "flow.refs.rightsNotAccepted", {
      path: file,
    });
  }
  await clickRobust(selectors.rightsAgree.locate(page));
  await rights.waitFor({ state: "hidden", timeout: 10_000 }).catch(() => undefined);
  opts.log?.info(`accepted Flow upload rights dialog for ${file}`);
}

/**
 * Attaches a file through the open dialog: reuses the project asset with the same base name, else
 * uploads it. Flow may attach the upload and close the dialog by itself; otherwise the asset is
 * clicked. The dialog is closed at the end.
 */
async function uploadAndConfirm(
  page: Page,
  d: Locator,
  file: string,
  opts: UploadOptions,
): Promise<void> {
  const asset = assetForFile(page, path.parse(file).name).first();
  if (!(await asset.isVisible().catch(() => false))) {
    const [chooser] = await Promise.all([
      page.waitForEvent("filechooser", { timeout: 15_000 }),
      clickRobust(selectors.mediaDialogUpload.locate(page)),
    ]);
    await chooser.setFiles(file);
    await answerRights(page, file, opts);
  }
  for (let i = 0; i < 60 && (await d.isVisible().catch(() => false)); i += 1) {
    if (await asset.isVisible().catch(() => false)) {
      await clickRobust(asset);
      break;
    }
    await page.waitForTimeout(500);
  }
  await d.waitFor({ state: "hidden", timeout: 8000 }).catch(async () => {
    await clickRobust(selectors.mediaDialogClose.locate(page)).catch(() => undefined);
    await d.waitFor({ state: "hidden", timeout: 5000 }).catch(() => undefined);
  });
}

/** Fills a frame slot; returns false when the slot is already filled (its label is gone). */
async function fillFrame(
  page: Page,
  slot: Slot,
  file: string,
  opts: UploadOptions,
): Promise<boolean> {
  const target = frameSlot(page, slot).first();
  if ((await target.count()) === 0) return false;
  const chipsBefore = await selectors.ingredientChips.locate(page).count();
  await clickRobust(target);
  try {
    await pickFrame(page, file, opts);
    const filled = async () =>
      (await frameSlot(page, slot).count()) === 0 ||
      (await selectors.ingredientChips.locate(page).count()) > chipsBefore;
    for (let i = 0; i < 10 && !(await filled()); i += 1) await page.waitForTimeout(500);
    if (!(await filled())) {
      throw new FlowPilotError("references_not_attached", "flow.refs.frameNotFilled", { slot });
    }
  } catch (error) {
    await closeFramePanel(page);
    throw error;
  }
  return true;
}

async function closeFramePanel(page: Page): Promise<void> {
  const panel = framePanel(page);
  if (!(await panel.isVisible().catch(() => false))) return;
  // The ingredients panel has no Close button: Escape closes it.
  if (await framePanelClose(page).count()) {
    await clickRobust(framePanelClose(page)).catch(() => undefined);
  } else {
    await page.keyboard.press("Escape");
  }
  await panel.waitFor({ state: "hidden", timeout: 5000 }).catch(() => undefined);
}

/** In the open frame picker: selects the asset named like the file (uploading if needed), confirms. */
async function pickFrame(page: Page, file: string, opts: UploadOptions): Promise<void> {
  const panel = framePanel(page);
  await panel.waitFor({ state: "visible", timeout: 10_000 }).catch(() => {
    throw new FlowPilotError("references_not_attached", "flow.refs.framePanelNotOpen");
  });
  const base = path.parse(file).name;
  const asset = framePanelAsset(page, base).first();
  await framePanelSearch(page)
    .first()
    .fill(base)
    .catch(() => undefined);
  const existing = await asset
    .waitFor({ state: "visible", timeout: 3000 })
    .then(() => true)
    .catch(() => false);
  if (!existing) {
    const [chooser] = await Promise.all([
      page.waitForEvent("filechooser", { timeout: 15_000 }),
      clickRobust(framePanelUpload(page)),
    ]);
    await chooser.setFiles(file);
    await answerRights(page, file, opts);
    const tab = framePanelTab(page, "Uploads").first();
    const uploading = framePanelUploading(page, base).first();
    let found = false;
    // 30 s once Flow no longer shows the upload in progress, 3 minutes in all.
    for (let i = 0, idle = 0; idle < 60 && i < 360 && !found; i += 1) {
      found = await asset.isVisible().catch(() => false);
      if (!found) {
        if (!(await uploading.isVisible().catch(() => false))) idle += 1;
        if (i % 6 === 5 && (await tab.isVisible().catch(() => false))) {
          await clickRobust(tab).catch(() => undefined);
        }
        await page.waitForTimeout(500);
      }
    }
    if (!found) {
      throw new FlowPilotError("references_not_attached", "flow.refs.uploadFailed", {
        path: file,
      });
    }
  }
  await clickRobust(asset);
  // Selecting the asset usually attaches it and closes the panel by itself: "Add to prompt" only if it stays open.
  const closed = await panel
    .waitFor({ state: "hidden", timeout: 3000 })
    .then(() => true)
    .catch(() => false);
  if (!closed) {
    const confirm = framePanelConfirm(page).first();
    const shown = await confirm
      .waitFor({ state: "visible", timeout: 2000 })
      .then(() => true)
      .catch(() => false);
    // Flow can close the panel by itself between the check and the click: that is success, not an error.
    if (shown) await clickRobust(confirm).catch(() => undefined);
  }
  await panel.waitFor({ state: "hidden", timeout: 10_000 }).catch(() => {
    throw new FlowPilotError("references_not_attached", "flow.refs.framePanelNotOpen");
  });
}

/**
 * Attaches an ingredient with the add-ingredients button. Image mode opens the "Add assets"
 * dialog; video mode opens the same panel as the frame slots. Both are handled.
 */
async function addIngredient(page: Page, file: string, opts: UploadOptions): Promise<void> {
  await clickRobust(selectors.addIngredientsButton.locate(page));
  const panel = framePanel(page);
  const dialog = selectors.mediaDialog.locate(page).first();
  await panel
    .or(dialog)
    .first()
    .waitFor({ state: "visible", timeout: 10_000 })
    .catch(() => {
      throw new FlowPilotError("references_not_attached", "flow.refs.dialogNotOpen");
    });
  if (await panel.isVisible().catch(() => false)) {
    try {
      await pickFrame(page, file, opts);
    } catch (error) {
      await closeFramePanel(page);
      throw error;
    }
    return;
  }
  await selectors.mediaDialogLoading
    .locate(page)
    .first()
    .waitFor({ state: "hidden", timeout: 15_000 })
    .catch(() => undefined);
  await uploadAndConfirm(page, dialog, file, opts);
}

/**
 * Attaches an ingredient from the project assets panel: opens "+", searches the asset by name or id,
 * selects it and clicks "Add to prompt". Never uploads a file from disk.
 */
export async function attachProjectIngredient(page: Page, nameOrId: string): Promise<void> {
  const chipsBefore = await selectors.ingredientChips.locate(page).count();
  await clickRobust(selectors.addIngredientsButton.locate(page));
  const panel = framePanel(page);
  await panel.waitFor({ state: "visible", timeout: 10_000 }).catch(() => {
    throw new FlowPilotError("references_not_attached", "flow.refs.framePanelNotOpen");
  });
  try {
    const search = framePanelSearch(page).first();
    const canSearch = await search.isVisible().catch(() => false);
    if (!canSearch) {
      throw new FlowPilotError("asset_selection_unavailable", "flow.refs.framePanelNoSearch");
    }
    await search.fill(nameOrId).catch(() => {
      throw new FlowPilotError("search_fill_failed", "flow.refs.searchFillFailed");
    });
    await page.waitForTimeout(500);
    const escaped = nameOrId.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const options = framePanelOptions(page);
    const exact = options.filter({
      hasText: new RegExp(`^\\s*${escaped}\\b`, "i"),
    });
    const fallback = framePanelAsset(page, nameOrId);
    const tile = exact
      .or(fallback)
      .or(framePanelAssetItems(page).filter({ hasText: nameOrId }))
      .first();
    await tile.waitFor({ state: "visible", timeout: 8000 }).catch(() => {
      throw new FlowPilotError("asset_not_found", "flow.refs.assetNotFound", { name: nameOrId });
    });
    await clickRobust(tile);
    const confirm = framePanelConfirm(page).first();
    const hasConfirm = await confirm
      .waitFor({ state: "visible", timeout: 3000 })
      .then(() => true)
      .catch(() => false);
    if (hasConfirm) {
      await clickRobust(confirm);
    }
    await panel.waitFor({ state: "hidden", timeout: 10_000 }).catch(async () => {
      await closeFramePanel(page);
    });
    for (let i = 0; i < 10; i += 1) {
      if ((await selectors.ingredientChips.locate(page).count()) > chipsBefore) return;
      await page.waitForTimeout(500);
    }
    throw new FlowPilotError("references_not_attached", "flow.refs.notAttached", {
      expected: 1,
      found: 0,
    });
  } catch (error) {
    await closeFramePanel(page);
    throw error;
  }
}

/** Shows the assets of another project in the open panel, choosing it with the keyboard. */
async function pickPanelProject(page: Page, project: string): Promise<void> {
  const select = framePanelProject(page).first();
  const options = page.locator("mat-option:visible");
  const opened = () =>
    options
      .first()
      .waitFor({ state: "visible", timeout: 5000 })
      .then(
        () => true,
        () => false,
      );
  await clickRobust(select);
  if (!(await opened())) {
    await select.focus();
    await page.keyboard.press("Space");
    await opened();
  }
  const names = (await options.allTextContents()).map((n) => n.trim());
  const wanted = project.trim().toLowerCase();
  const index = names.findIndex((n) => n.toLowerCase() === wanted);
  if (index < 0) {
    await page.keyboard.press("Escape");
    throw new FlowPilotError("project_not_found", "flow.nav.projectNotFound", { project });
  }
  await page.keyboard.press("Home");
  for (let i = 0; i < index; i += 1) await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  const shown = async () => ((await select.textContent()) ?? "").trim().toLowerCase() === wanted;
  for (let i = 0; i < 10 && !(await shown()); i += 1) await page.waitForTimeout(500);
  if (!(await shown())) {
    throw new FlowPilotError("project_not_found", "flow.nav.projectNotFound", { project });
  }
  await page.waitForTimeout(1000);
}

/** Picks a saved character in the panel: Characters tab, search by name, exact match preferred. */
async function addCharacterInPanel(page: Page, name: string, project?: string): Promise<void> {
  const notFound = () =>
    new FlowPilotError("character_not_found", "flow.refs.characterNotFound", { name });
  const chipsBefore = await selectors.ingredientChips.locate(page).count();
  const attachedBefore = await countAttached(page);
  const attached = async () =>
    (await selectors.ingredientChips.locate(page).count()) > chipsBefore ||
    (await countAttached(page)) > attachedBefore;
  try {
    await clickRobust(framePanelTab(page, "Characters").first());
    await page.waitForTimeout(500);
    if (project) await pickPanelProject(page, project);
    await framePanelSearch(page)
      .first()
      .fill(name)
      .catch(() => undefined);
    const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const options = framePanel(page).getByRole("option");
    const exact = options.filter({
      hasText: new RegExp(`^\\s*${escaped}\\s*(Character|Image)?\\s*$`),
    });
    const starts = framePanelAsset(page, name);
    const tile = exact.or(starts).first();
    await tile.waitFor({ state: "visible", timeout: 8000 }).catch(() => {
      throw notFound();
    });
    await clickRobust(
      (await exact
        .first()
        .isVisible()
        .catch(() => false))
        ? exact.first()
        : tile,
    );
    const panel = framePanel(page);
    if (await panel.isVisible().catch(() => false)) {
      const confirm = framePanelConfirm(page).first();
      const shown = await confirm
        .waitFor({ state: "visible", timeout: 2000 })
        .then(() => true)
        .catch(() => false);
      if (shown) await clickRobust(confirm);
    }
    for (let i = 0; i < 10 && !(await attached()); i += 1) await page.waitForTimeout(500);
    if (!(await attached())) throw notFound();
  } catch (error) {
    await closeFramePanel(page);
    throw error;
  }
  await closeFramePanel(page);
}

/** Picks a saved character: category filter, search by name, click the matching asset. */
async function addCharacter(page: Page, name: string, project?: string): Promise<void> {
  await clickRobust(selectors.addIngredientsButton.locate(page));
  await framePanel(page)
    .or(selectors.mediaDialog.locate(page).first())
    .first()
    .waitFor({ state: "visible", timeout: 10_000 })
    .catch(() => {
      throw new FlowPilotError("references_not_attached", "flow.refs.dialogNotOpen");
    });
  if (
    await framePanel(page)
      .isVisible()
      .catch(() => false)
  ) {
    await addCharacterInPanel(page, name, project);
    return;
  }
  const d = await waitDialog(page);
  if (project) {
    // The add assets dialog shows the open project only.
    await clickRobust(selectors.mediaDialogClose.locate(page)).catch(() => undefined);
    throw optionNotAvailable("characterProject", project, []);
  }
  await clickRobust(selectors.mediaDialogCategory.locate(page)).catch(() => undefined);
  const category = selectors.mediaDialogCategoryOptions
    .locate(page)
    .filter({ hasText: /character/i });
  if (
    await category
      .first()
      .isVisible({ timeout: 2000 })
      .catch(() => false)
  ) {
    await clickRobust(category);
    await page.waitForTimeout(500);
  }
  await selectors.mediaDialogSearch
    .locate(page)
    .first()
    .fill(name)
    .catch(() => undefined);
  const tile = assetOption(page, name).first();
  try {
    await tile.waitFor({ state: "visible", timeout: 8000 });
  } catch {
    await clickRobust(selectors.mediaDialogClose.locate(page)).catch(() => undefined);
    await dismissOverlays(page);
    throw new FlowPilotError("character_not_found", "flow.refs.characterNotFound", { name });
  }
  await clickRobust(tile);
  await finishDialog(page, d);
}

const countAttached = (page: Page) => selectors.attachedReferences.locate(page).count();

/**
 * Attaches every reference and checks that the prompt area shows them.
 * Does nothing when the plan is empty.
 */
export async function attachReferences(
  page: Page,
  plan: ReferencePlan,
  opts: UploadOptions,
): Promise<void> {
  // The Frames/Ingredients input mode is chosen by applySettings, before resolution and duration.
  if (expectedNewReferences(plan) === 0) return;
  const before = await countAttached(page);
  const skipped: Slot[] = [];
  for (const { slot, file } of plan.frames) {
    if (!(await fillFrame(page, slot, file, opts))) skipped.push(slot);
  }
  for (const file of plan.ingredients) {
    await addIngredient(page, file, opts);
  }
  for (const name of plan.characters) await addCharacter(page, name, plan.characterProject);

  const expected = expectedNewReferences(plan, skipped);
  let found = 0;
  for (let i = 0; i < 30 && found < expected; i += 1) {
    found = (await countAttached(page)) - before;
    if (found < expected) await page.waitForTimeout(500);
  }
  if (found < expected) {
    throw new FlowPilotError("references_not_attached", "flow.refs.notAttached", {
      expected,
      found,
    });
  }
}
