import fs from "node:fs";
import path from "node:path";
import type { Locator, Page } from "playwright-core";
import { FlowPilotError } from "../core/errors.js";
import type { CharacterRequest } from "../core/schemas.js";
import { t } from "../i18n/index.js";
import { assertSaved } from "./download.js";
import { clickRobust, dismissOverlays } from "./overlays.js";
import { fillPrompt } from "./prompt.js";
import { answerRights, type UploadOptions } from "./references.js";
import { readFailure } from "./results.js";
import {
  CHARACTER_PATH_RE,
  characterProgress,
  characterTab,
  characterTile,
  characterUrl,
  mediaPickerOption,
  projectUrl,
  selectors,
  voiceDialogButton,
  voiceOption,
} from "./selectors.js";
import { optionNotAvailable, sameModel } from "./settings-apply.js";
import { parseModelItem } from "./settings-read.js";

const GENERATION_TIMEOUT_MS = 5 * 60_000;
const POLL_MS = 1500;

/** Whether the request creates a character; otherwise it changes the character it names. */
export const createsCharacter = (
  request: Pick<CharacterRequest, "description" | "image" | "fromMedia">,
): boolean =>
  request.description !== undefined ||
  request.image !== undefined ||
  request.fromMedia !== undefined;

/** `<project>-character-<name>-<part>`, with the characters Windows does not allow in a file name turned into "-". */
export const characterBaseName = (project: string, name: string, part: "portrait" | "body") =>
  `${project}-character-${name}-${part}`.replace(/[\\/:*?"<>|]/g, "-");

const notOpened = () => new FlowPilotError("character_not_opened", "flow.character.notOpened");

/** Waits for the editor of a character; returns the character id in its address. */
async function waitEditor(page: Page): Promise<string> {
  await page.waitForURL(CHARACTER_PATH_RE, { timeout: 30000 }).catch(() => {
    throw notOpened();
  });
  await selectors.characterName
    .locate(page)
    .first()
    .waitFor({ state: "visible", timeout: 20000 })
    .catch(() => {
      throw notOpened();
    });
  return CHARACTER_PATH_RE.exec(new URL(page.url()).pathname)?.[1] ?? "";
}

/** The ids of the versions in the editor history of the tab shown, oldest first. */
const historyIds = (page: Page) =>
  selectors.characterHistory
    .locate(page)
    .evaluateAll((els) => els.map((el) => el.getAttribute("data-media-id") ?? ""));

/** Selects the image model in the character pages; Flow shows no cost for it. */
async function chooseModel(page: Page, wanted: string): Promise<void> {
  const button = selectors.characterModelButton.locate(page).first();
  const current = async () => parseModelItem((await button.textContent()) ?? "").name;
  if (sameModel(await current(), wanted)) return;
  await clickRobust(button);
  const items = page.locator("[role=menuitem]:visible");
  await items
    .first()
    .waitFor({ state: "visible", timeout: 5000 })
    .catch(() => {
      throw new FlowPilotError("model_menu_not_open", "flow.models.menuNotOpen");
    });
  const names = (await items.allTextContents()).map((text) => parseModelItem(text).name);
  const index = names.findIndex((name) => sameModel(name, wanted));
  if (index < 0) {
    await dismissOverlays(page);
    throw optionNotAvailable("model", wanted, names);
  }
  await clickRobust(items.nth(index));
  await page.waitForTimeout(500);
  const chosen = await current();
  if (!sameModel(chosen, wanted)) {
    throw new FlowPilotError("settings_not_applied", "flow.gen.settingsNotApplied", {
      details: t("flow.gen.settingsMismatch", { field: "model", wanted, actual: chosen }),
    });
  }
}

/** Writes `text` in `box`, starts the generation and waits for the new version; returns its id. */
async function generate(page: Page, box: Locator, text: string, model?: string): Promise<string> {
  await fillPrompt(page, text, box);
  if (model) await chooseModel(page, model);
  const before = new Set(await historyIds(page));
  const failureBefore = await readFailure(page);
  await clickRobust(selectors.submitButton.locate(page));
  const deadline = Date.now() + GENERATION_TIMEOUT_MS;
  while (Date.now() < deadline) {
    await page.waitForTimeout(POLL_MS);
    const fresh = (await historyIds(page)).filter((id) => id && !before.has(id));
    const busy = await characterProgress(page)
      .first()
      .isVisible()
      .catch(() => false);
    if (fresh.length > 0 && !busy) return fresh[fresh.length - 1] ?? "";
    const failure = await readFailure(page);
    if (failure && failure.code !== failureBefore?.code) {
      throw new FlowPilotError(failure.code, failure.key);
    }
  }
  throw new FlowPilotError("generation_timeout", "flow.gen.timeout", {
    minutes: GENERATION_TIMEOUT_MS / 60_000,
  });
}

/** Clicks the version `id` in the history of the tab open and waits until it is the image shown. */
async function clickVersion(page: Page, id: string): Promise<void> {
  const tile = page
    .locator(`flow-editor-history-step-image img[data-media-id=${JSON.stringify(id)}]`)
    .first();
  await tile.scrollIntoViewIfNeeded().catch(() => undefined);
  await clickRobust(tile);
  const src = await tile.getAttribute("src");
  const shown = await page
    .waitForFunction(
      (wanted) =>
        document.querySelector('img[alt="Generated character image"]')?.getAttribute("src") ===
        wanted,
      src,
      { timeout: 10000 },
    )
    .then(
      () => true,
      () => false,
    );
  if (!shown) throw new FlowPilotError("character_not_saved", "flow.character.versionNotShown");
}

/**
 * Makes the version `id` the character's image for the tab open. Flow saves the version picked in the history at once,
 * but a new version is only shown, not saved: the click that saves it must come from another version.
 */
async function saveVersion(page: Page, id: string): Promise<void> {
  const other = (await historyIds(page)).find((v) => v && v !== id);
  if (other) await clickVersion(page, other);
  await clickVersion(page, id);
}

/**
 * Creates a character from the page "New character" of the open project: a generated portrait, an uploaded file or a
 * project image, which becomes the portrait as it is. Returns the character id.
 */
export async function createCharacter(
  page: Page,
  projectId: string,
  request: CharacterRequest,
  opts: UploadOptions,
): Promise<string> {
  await page.goto(characterUrl(projectId), { waitUntil: "domcontentloaded" });
  const description = selectors.characterDescription.locate(page).first();
  await description.waitFor({ state: "visible", timeout: 20000 }).catch(() => {
    throw notOpened();
  });
  if (request.description !== undefined) {
    await generate(page, description, request.description, request.model);
    return waitEditor(page);
  }
  if (request.image !== undefined) {
    const [chooser] = await Promise.all([
      page.waitForEvent("filechooser", { timeout: 15000 }),
      clickRobust(selectors.characterUpload.locate(page)),
    ]);
    await chooser.setFiles(request.image);
    await answerRights(page, request.image, opts);
  } else {
    const title = request.fromMedia ?? "";
    await clickRobust(selectors.characterFromProject.locate(page));
    await selectors.mediaPicker
      .locate(page)
      .first()
      .waitFor({ state: "visible", timeout: 10000 })
      .catch(() => {
        throw new FlowPilotError("references_not_attached", "flow.refs.dialogNotOpen");
      });
    const option = mediaPickerOption(page, title);
    await option
      .first()
      .waitFor({ state: "visible", timeout: 10000 })
      .catch(() => undefined);
    const found = await option.count();
    if (found !== 1) {
      await page.keyboard.press("Escape");
      throw found === 0
        ? new FlowPilotError("media_not_found", "flow.character.mediaNotFound", { title })
        : new FlowPilotError("media_ambiguous", "flow.character.mediaAmbiguous", { title });
    }
    await clickRobust(option);
    // A click on an image that was not selected only selects it: "Add media" confirms it.
    const add = selectors.mediaPicker
      .locate(page)
      .locator("button")
      .filter({ hasText: /Add media/ });
    if (await add.isVisible().catch(() => false)) await clickRobust(add);
  }
  const id = await waitEditor(page);
  // The file or image becomes the first version once Flow has it.
  const deadline = Date.now() + GENERATION_TIMEOUT_MS;
  while ((await historyIds(page)).length === 0 && Date.now() < deadline) {
    await page.waitForTimeout(POLL_MS);
  }
  if ((await historyIds(page)).length === 0) {
    throw new FlowPilotError("character_not_saved", "flow.character.noImage");
  }
  return id;
}

/** Shows only the characters on the open project's grid; false when it has none (Flow opens "New character"). */
async function showCharacters(page: Page): Promise<boolean> {
  await clickRobust(selectors.charactersFilter.locate(page));
  const tiles = selectors.characterTiles.locate(page).first();
  const description = selectors.characterDescription.locate(page).first();
  await tiles
    .or(description)
    .waitFor({ state: "visible", timeout: 15000 })
    .catch(() => undefined);
  return tiles.isVisible().catch(() => false);
}

/** Shows every media on the open project's grid again, as a job that reads its results expects. */
export async function showAllMedia(page: Page): Promise<void> {
  const all = selectors.allMediaFilter.locate(page).first();
  if (await all.isVisible().catch(() => false)) await clickRobust(all);
}

/** Lists the characters of the open project, by name. */
export async function listCharacters(page: Page): Promise<{ name: string }[]> {
  if (!(await showCharacters(page))) return [];
  const names = await selectors.characterTiles
    .locate(page)
    .evaluateAll((els) => els.map((el) => el.getAttribute("aria-label") ?? ""));
  return names.filter(Boolean).map((name) => ({ name }));
}

/** Opens the editor of the open project's character with this exact name; returns its id. */
export async function openCharacter(page: Page, name: string): Promise<string> {
  const notFound = new FlowPilotError("character_not_found", "flow.refs.characterNotFound", {
    name,
  });
  if (!(await showCharacters(page))) throw notFound;
  const tile = characterTile(page, name);
  const found = await tile.count();
  if (found === 0) throw notFound;
  if (found > 1) {
    throw new FlowPilotError("character_ambiguous", "flow.character.ambiguous", { name });
  }
  await clickRobust(tile.locator("img").first());
  return waitEditor(page);
}

/** Names the character in the open editor; Flow saves the name by itself. */
export async function setName(page: Page, name: string): Promise<void> {
  const input = selectors.characterName.locate(page).first();
  await input.fill(name);
  await input.press("Enter");
}

/** Writes "Character info"; Flow saves it by itself. */
export async function setInfo(page: Page, info: string): Promise<void> {
  const field = selectors.characterInfo.locate(page).first();
  await field.fill(info);
  await field.press("Tab");
}

/**
 * Gives the character a voice of Flow's list or of the project. With a sample line or a style, it first saves a
 * custom voice made from it, which Flow names "<voice> custom". A voice already set is removed first.
 */
export async function setVoice(
  page: Page,
  voice: string,
  custom: { line?: string; style?: string } = {},
): Promise<void> {
  const button = selectors.voiceButton.locate(page).first();
  const remove = button.locator("button").filter({ hasText: /^\s*Remove\s*$/ });
  if (await remove.isVisible().catch(() => false)) await clickRobust(remove);
  const choose = button.locator("button").filter({ hasText: /Select a voice/ });
  await choose.waitFor({ state: "visible", timeout: 5000 });
  await clickRobust(choose);
  const dialog = selectors.voiceDialog.locate(page).first();
  await dialog.waitFor({ state: "visible", timeout: 10000 }).catch(() => {
    throw new FlowPilotError("voice_not_set", "flow.character.voiceDialogNotOpen");
  });
  await dialog.getByRole("textbox", { name: /search assets/i }).fill(voice);
  const option = voiceOption(page, voice).first();
  const listed = await option.waitFor({ state: "visible", timeout: 8000 }).then(
    () => true,
    () => false,
  );
  if (!listed) {
    await page.keyboard.press("Escape");
    throw new FlowPilotError("voice_not_found", "flow.character.voiceNotFound", { voice });
  }
  // A click on the voice already selected gives it to the character at once; a click on another one selects it.
  if ((await option.getAttribute("aria-selected")) !== "true") await clickRobust(option);
  const makeCustom = custom.line !== undefined || custom.style !== undefined;
  if (makeCustom) {
    if (custom.line !== undefined) {
      await dialog.locator('textarea[id$="-sample-dialogue"]').fill(custom.line);
    }
    if (custom.style !== undefined) {
      await dialog.locator('textarea[id$="-performance"]').fill(custom.style);
    }
    // Flow saves a custom voice only after previewing it.
    await clickRobust(dialog.getByRole("button", { name: "Play preview" }));
    // "Save new voice" shows up at once, but stays disabled until the preview is ready.
    const save = voiceDialogButton(page, /Save new voice/).first();
    const deadline = Date.now() + 90000;
    let ready = false;
    while (!ready && Date.now() < deadline) {
      ready =
        (await save.isVisible().catch(() => false)) && (await save.isEnabled().catch(() => false));
      if (!ready) await page.waitForTimeout(1000);
    }
    if (!ready)
      throw new FlowPilotError("voice_not_set", "flow.character.voiceNotSaved", { voice });
    await clickRobust(save);
  }
  const add = voiceDialogButton(page, /Add to character/).first();
  if (
    await add.waitFor({ state: "visible", timeout: 15000 }).then(
      () => true,
      () => false,
    )
  ) {
    await clickRobust(add);
  }
  await dialog.waitFor({ state: "hidden", timeout: 10000 }).catch(() => undefined);
  const expected = makeCustom ? `${voice} custom` : voice;
  const escaped = expected.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const set = await button
    .filter({ hasText: new RegExp(escaped, "i") })
    .waitFor({ state: "visible", timeout: 10000 })
    .then(
      () => true,
      () => false,
    );
  if (!set) throw new FlowPilotError("voice_not_set", "flow.character.voiceNotSet", { voice });
}

/** Applies `change` to the portrait shown and makes the result the portrait. */
export async function changePortrait(page: Page, change: string, model?: string): Promise<void> {
  await clickRobust(characterTab(page, "Portrait"));
  const id = await generate(page, selectors.characterChange.locate(page).first(), change, model);
  await saveVersion(page, id);
}

/** Generates the body from `text`, or changes the body when the character has one. */
export async function makeBody(page: Page, text: string, model?: string): Promise<void> {
  const create = selectors.createBodyButton.locate(page).first();
  let box: Locator;
  if (await create.isVisible().catch(() => false)) {
    await clickRobust(create);
    box = selectors.characterBodyDescription.locate(page).first();
  } else {
    await clickRobust(characterTab(page, "Body"));
    box = selectors.characterChange.locate(page).first();
  }
  await box.waitFor({ state: "visible", timeout: 10000 });
  const id = await generate(page, box, text, model);
  await saveVersion(page, id);
}

/** Downloads the portrait and, when there is one, the body, as Flow gives them; returns the files. */
export async function downloadCharacter(
  page: Page,
  outDir: string,
  project: string,
  name: string,
): Promise<string[]> {
  fs.mkdirSync(outDir, { recursive: true });
  const files: string[] = [];
  const parts: ("portrait" | "body")[] = ["portrait"];
  if ((await characterTab(page, "Body").count()) > 0) parts.push("body");
  for (const part of parts) {
    await clickRobust(characterTab(page, part === "portrait" ? "Portrait" : "Body"));
    const image = selectors.characterImage.locate(page).first();
    await image.waitFor({ state: "visible", timeout: 10000 });
    // The buttons over the image take a click only while the pointer is on it.
    await image.hover();
    const [download] = await Promise.all([
      page.waitForEvent("download", { timeout: 60000 }),
      clickRobust(selectors.downloadImageButton.locate(page)),
    ]);
    const base = path.join(outDir, characterBaseName(project, name, part));
    const file = base + (path.extname(download.suggestedFilename()) || ".png");
    await download.saveAs(file);
    files.push(assertSaved(file));
  }
  return files;
}

/** Saves the character with "Done" and checks, on the project grid loaded again, that it has its name. */
export async function finishCharacter(page: Page, projectId: string, name: string): Promise<void> {
  await clickRobust(selectors.characterDone.locate(page));
  await page
    .waitForURL((url) => !CHARACTER_PATH_RE.test(url.pathname), { timeout: 15000 })
    .catch(() => undefined);
  // The grid keeps showing the old name until the page is loaded again, and Flow can save the name a few seconds
  // after "Done". Loaded without hl=en, the page is not in English.
  for (let attempt = 0; attempt < 3; attempt += 1) {
    await page.goto(projectUrl(projectId), { waitUntil: "domcontentloaded" });
    await selectors.promptBox
      .locate(page)
      .first()
      .waitFor({ state: "visible", timeout: 20000 })
      .catch(() => undefined);
    const saved =
      (await showCharacters(page)) &&
      (await characterTile(page, name)
        .first()
        .waitFor({ state: "visible", timeout: 10000 })
        .then(
          () => true,
          () => false,
        ));
    if (saved) return;
  }
  throw new FlowPilotError("character_not_saved", "flow.character.notSaved", { name });
}
