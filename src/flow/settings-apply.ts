import type { Locator, Page } from "playwright-core";
import { FlowPilotError } from "../core/errors.js";
import type { JobRequest } from "../core/schemas.js";
import { t } from "../i18n/index.js";
import { clickRobust, dismissOverlays } from "./overlays.js";
import {
  RATIO_ICON,
  checkedThinkingChip,
  durationChips,
  modeButton,
  outputChip,
  ratioChip,
  ratioMenuItem,
  resolutionChips,
  selectors,
  subModeChip,
  thinkingChip,
  thinkingChips,
} from "./selectors.js";
import {
  openModelMenu,
  openSettings,
  parseCredits,
  parseModelItem,
  readModelMenu,
  readSettingsTrigger,
  type TriggerSettings,
} from "./settings-read.js";

export interface WantedSettings {
  mode: "video" | "image";
  model?: string;
  ratio?: string;
  outputs: number;
  resolution?: string;
  durationSec?: number;
  thinking?: string;
}

/** Flow's "Agent" mode hides the classic settings popover; turn it off if it is on. */
export async function ensureClassicComposer(page: Page): Promise<void> {
  // The open Agent side panel replaces the composer (and its toggle): close it first.
  const panel = selectors.agentPanel.locate(page).first();
  if (await panel.isVisible().catch(() => false)) {
    await clickRobust(selectors.agentPanelClose.locate(page).first());
    await selectors.agentToggle
      .locate(page)
      .first()
      .waitFor({ state: "visible", timeout: 5000 })
      .catch(() => undefined);
    if (await panel.isVisible().catch(() => false)) {
      throw new FlowPilotError("agent_mode_on", "flow.gen.agentModeOn");
    }
  }
  const toggle = selectors.agentToggle.locate(page).first();
  const pressed = () => toggle.getAttribute("aria-pressed", { timeout: 1000 }).catch(() => null);
  if ((await pressed()) !== "true") return;
  await clickRobust(toggle);
  const deadline = Date.now() + 5000;
  while (Date.now() < deadline) {
    if ((await pressed()) === "false") return;
    await page.waitForTimeout(200);
  }
  throw new FlowPilotError("agent_mode_on", "flow.gen.agentModeOn");
}

export const sameModel = (a: string, b: string) =>
  a.trim().toLowerCase() === b.trim().toLowerCase();

/** Lists the requested settings that the page does not show; empty when all match. */
export function diffSettings(wanted: WantedSettings, actual: TriggerSettings): string[] {
  const rows: [string, string | number | undefined, string | number | undefined][] = [
    ["mode", wanted.mode, actual.mode],
    ["ratio", wanted.ratio, actual.ratio],
    ["outputs", wanted.outputs, actual.outputs],
    ["resolution", wanted.resolution, actual.resolution],
    ["duration", wanted.durationSec, actual.durationSec],
    ["thinking", wanted.thinking?.toLowerCase(), actual.thinking?.toLowerCase()],
  ];
  const diffs = rows
    .filter(([, want, got]) => want !== undefined && want !== got)
    .map(([field, want, got]) => ({ field, wanted: want ?? "", actual: got ?? "none" }));
  if (wanted.model && !(actual.model && sameModel(wanted.model, actual.model))) {
    diffs.push({ field: "model", wanted: wanted.model, actual: actual.model ?? "none" });
  }
  return diffs.map((d) => t("flow.gen.settingsMismatch", d));
}

const notApplied = (details: string) =>
  new FlowPilotError("settings_not_applied", "flow.gen.settingsNotApplied", { details });

const exact = (chips: Locator, text: string) => chips.filter({ hasText: new RegExp(`^${text}$`) });

/** Error for a requested option that the current Flow UI does not offer. */
export function optionNotAvailable(field: string, wanted: string, offered: string[]) {
  return new FlowPilotError("option_not_available", "flow.gen.optionNotAvailable", {
    field,
    wanted,
    offered: offered.length > 0 ? offered.join(", ") : t("flow.gen.noneOffered"),
  });
}

const usable = async (target: Locator): Promise<boolean> =>
  (await target
    .first()
    .isVisible()
    .catch(() => false)) &&
  (await target
    .first()
    .isEnabled()
    .catch(() => false));

async function visibleTexts(chips: Locator): Promise<string[]> {
  const texts = await chips.filter({ visible: true }).allTextContents();
  return [...new Set(texts.map((s) => s.trim()))];
}

const isChecked = async (target: Locator) =>
  (await target.getAttribute("aria-checked").catch(() => null)) === "true" ||
  (await target.getAttribute("aria-pressed").catch(() => null)) === "true";

/**
 * Turns the video "Frames" input mode on or off. Flow shows either a Frames/Ingredients pair of
 * radios or a single Frames toggle (verified live); both are handled.
 */
async function setFramesMode(page: Page, on: boolean): Promise<void> {
  const frames = subModeChip(page, "frames").first();
  if (!(await usable(frames))) {
    if (on) throw optionNotAvailable("input mode", "frames", []);
    return;
  }
  if ((await isChecked(frames)) === on) return;
  const ingredients = subModeChip(page, "ingredients").first();
  await clickRobust(!on && (await usable(ingredients)) ? ingredients : frames);
  await page.waitForTimeout(400);
  if ((await isChecked(frames)) !== on) {
    throw optionNotAvailable("input mode", on ? "frames" : "ingredients", []);
  }
}

/**
 * How the duration is set: by clicking its chip, with the "Length" slider, or not at all for a model with a single
 * length. Such a model shows neither, only its length in the settings pill (`shown`); any other length fails,
 * offering that one.
 */
export function durationStep(
  wanted: number,
  chips: string[],
  slider: boolean,
  shown: number | undefined,
): "chip" | "slider" | "fixed" {
  if (chips.length > 0) return "chip";
  if (slider) return "slider";
  if (shown === wanted) return "fixed";
  throw optionNotAvailable("duration", `${wanted}s`, shown ? [`${shown}s`] : []);
}

/** Sets the "Length" slider to one of its positions; the settings pill shows the length it stands for. */
export async function setSliderPosition(slider: Locator, position: number): Promise<void> {
  await slider.evaluate((el, value) => {
    const input = el as HTMLInputElement;
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new Event("change", { bubbles: true }));
  }, String(position));
}

/** Moves the "Length" slider until the settings pill shows `wanted` seconds; otherwise fails, listing the lengths. */
export async function setLength(page: Page, wanted: number): Promise<void> {
  const slider = selectors.lengthSlider.locate(page).first();
  const min = Number(await slider.getAttribute("min"));
  const max = Number(await slider.getAttribute("max"));
  const offered: string[] = [];
  for (let position = min; position <= max; position += 1) {
    await setSliderPosition(slider, position);
    await page.waitForTimeout(300);
    const length = (await readSettingsTrigger(page)).durationSec;
    if (length === wanted) return;
    if (length !== undefined) offered.push(`${length}s`);
  }
  await dismissOverlays(page).catch(() => undefined);
  throw optionNotAvailable("duration", `${wanted}s`, offered);
}

/** Image mode lists its ratios in a menu ("4:3 TV"); video mode shows them as chips. */
async function pickRatioFromMenu(page: Page, ratio: string): Promise<void> {
  await clickRobust(selectors.aspectRatioMenu.locate(page).first());
  const items = page.getByRole("menuitemradio");
  await items
    .first()
    .waitFor({ state: "visible", timeout: 3000 })
    .catch(() => undefined);
  const offered = async () => (await visibleTexts(items)).map((text) => text.split(" ")[0] ?? text);
  await pick(page, "ratio", ratio, ratioMenuItem(page, ratio), offered);
  await openSettings(page);
}

/** Reads the active thinking level radio inside the open settings popover (the trigger pill omits it). */
async function readThinkingLevel(page: Page): Promise<string | undefined> {
  const checked = checkedThinkingChip(page).first();
  if (!(await checked.isVisible().catch(() => false))) return undefined;
  const text = (await checked.textContent().catch(() => null))?.trim();
  return text ? text.toLowerCase() : undefined;
}

/** Clicks `target` if it is present and enabled; otherwise throws `option_not_available`. */
async function pick(
  page: Page,
  field: string,
  wanted: string,
  target: Locator,
  offered: Locator | (() => Promise<string[]>),
): Promise<void> {
  const fail = async () => {
    const list = await (typeof offered === "function" ? offered() : visibleTexts(offered)).catch(
      () => [],
    );
    await dismissOverlays(page).catch(() => undefined);
    return optionNotAvailable(field, wanted, list);
  };
  if (!(await usable(target))) throw await fail();
  try {
    await clickRobust(target);
  } catch {
    throw await fail();
  }
  await page.waitForTimeout(400);
}

async function readModelName(page: Page): Promise<string> {
  return parseModelItem((await selectors.modelDropdown.locate(page).first().textContent()) ?? "")
    .name;
}

/**
 * Selects `wanted`. When it is gone and a replacement is allowed, selects the next version of the same
 * family and returns it; otherwise throws, listing what Flow offers.
 */
async function chooseModel(
  page: Page,
  wanted: string,
  allowReplacement: boolean,
): Promise<{ replaced?: string }> {
  if (sameModel(await readModelName(page), wanted)) return {};
  await openModelMenu(page);
  const items = await readModelMenu(page);
  const names = items.map((m) => m.name);
  let index = items.findIndex((m) => sameModel(m.name, wanted));
  let replaced: string | undefined;
  if (index < 0 && allowReplacement) {
    const next = pickReplacement(wanted, names);
    if (next) {
      replaced = next;
      index = items.findIndex((m) => sameModel(m.name, next));
    }
  }
  if (index < 0) {
    await dismissOverlays(page);
    throw optionNotAvailable("model", wanted, names);
  }
  await clickRobust(selectors.modelMenuItems.locate(page).nth(index));
  await page.waitForTimeout(500);
  await openSettings(page);
  return replaced ? { replaced } : {};
}

/** Splits a model label into its name and its numeric version, when it ends in one: "Nano Banana 2.1" -> ["Nano Banana", 2.1]. */
function splitVersion(label: string): { name: string; version?: number } {
  const trimmed = label.trim();
  const cut = trimmed.lastIndexOf(" ");
  if (cut < 0) return { name: trimmed };
  const tail = trimmed.slice(cut + 1);
  // At most one dot: "2.1.1" is not a number, and a version that cannot be compared is not stepped up from.
  const version = /^\d+(\.\d+)?$/.test(tail) ? Number(tail) : undefined;
  return version === undefined
    ? { name: trimmed }
    : { name: trimmed.slice(0, cut).trim(), version };
}

/**
 * The offered model that takes over from one Flow no longer offers: same name, next version up. When Flow replaces
 * "Nano Banana 2" with "Nano Banana 2.1" the configured model keeps working instead of failing every job. Anything
 * that is not the same family in the next version is left alone: guessing a replacement is worse than saying no.
 */
export function pickReplacement(wanted: string, offered: string[]): string | undefined {
  const from = splitVersion(wanted);
  if (from.version === undefined) return undefined;
  let best: { label: string; version: number } | undefined;
  for (const label of offered) {
    if (sameModel(label, wanted)) continue;
    const to = splitVersion(label);
    if (to.version === undefined || to.version <= from.version) continue;
    if (!sameModel(to.name, from.name)) continue;
    if (!best || to.version < best.version) best = { label, version: to.version };
  }
  return best?.label;
}

/**
 * Applies the request to the settings popover and verifies it. Throws `settings_not_applied`
 * on any mismatch. Returns the credit cost shown by Flow and the selected model.
 */
export async function applySettings(
  page: Page,
  request: JobRequest,
  options: { allowModelReplacement?: boolean } = {},
): Promise<{ cost: number; model: string; modelReplaced?: { from: string; to: string } }> {
  if (request.ratio && !(request.ratio in RATIO_ICON)) {
    throw notApplied(
      t("flow.gen.settingsMismatch", {
        field: "ratio",
        wanted: request.ratio,
        actual: Object.keys(RATIO_ICON).join(", "),
      }),
    );
  }
  await openSettings(page);
  await pick(
    page,
    "mode",
    request.type,
    modeButton(page, request.type),
    selectors.modeButtons.locate(page),
  );
  // Frames on/off changes which resolutions/durations Flow offers: set it first.
  if (request.type === "video")
    await setFramesMode(page, Boolean(request.startFrame || request.endFrame));
  const { replaced } = request.model
    ? await chooseModel(page, request.model, options.allowModelReplacement === true)
    : {};
  const wantedModel = replaced ?? request.model;
  if (request.ratio && (await usable(selectors.aspectRatioMenu.locate(page)))) {
    await pickRatioFromMenu(page, request.ratio);
  } else if (request.ratio) {
    const ratios = Object.keys(RATIO_ICON);
    const offered = async () => {
      const found: string[] = [];
      for (const r of ratios) if (await usable(ratioChip(page, r))) found.push(r);
      return found;
    };
    await pick(page, "ratio", request.ratio, ratioChip(page, request.ratio), offered);
  }
  if (request.resolution) {
    const all = resolutionChips(page);
    await pick(page, "resolution", request.resolution, exact(all, request.resolution), all);
  }
  if (request.duration) {
    const all = durationChips(page);
    const wanted = `${request.duration}s`;
    const chips = await visibleTexts(all);
    const slider = await usable(selectors.lengthSlider.locate(page));
    const shown = (await readSettingsTrigger(page)).durationSec;
    let step: "chip" | "slider" | "fixed";
    try {
      step = durationStep(request.duration, chips, slider, shown);
    } catch (error) {
      await dismissOverlays(page).catch(() => undefined);
      throw error;
    }
    if (step === "chip") await pick(page, "duration", wanted, exact(all, wanted), all);
    if (step === "slider") await setLength(page, request.duration);
  }
  if (request.thinking) {
    await pick(
      page,
      "thinking",
      request.thinking,
      thinkingChip(page, request.thinking),
      thinkingChips(page),
    );
  }
  await pick(
    page,
    "outputs",
    `x${request.outputs}`,
    outputChip(page, request.outputs),
    selectors.outputChips.locate(page),
  );

  await openSettings(page);
  const trigger = await readSettingsTrigger(page);
  const model = await readModelName(page);
  const thinking = request.thinking ? await readThinkingLevel(page) : undefined;
  const diffs = diffSettings(
    {
      mode: request.type,
      ...(wantedModel ? { model: wantedModel } : {}),
      ...(request.ratio ? { ratio: request.ratio } : {}),
      outputs: request.outputs,
      ...(request.resolution ? { resolution: request.resolution } : {}),
      ...(request.duration ? { durationSec: request.duration } : {}),
      ...(request.thinking ? { thinking: request.thinking } : {}),
    },
    { ...trigger, ...(thinking ? { thinking } : {}), model },
  );
  if (diffs.length > 0) {
    await dismissOverlays(page);
    throw notApplied(diffs.join("; "));
  }

  const text = await selectors.creditLine
    .locate(page)
    .first()
    .textContent({ timeout: 3000 })
    .catch(() => null);
  const cost = parseCredits(text ?? "");
  await dismissOverlays(page);
  // Images may show no cost line; videos must, so a missing one is never read as free.
  if (cost === undefined && request.type === "video") {
    throw new FlowPilotError("credits_unreadable", "flow.gen.creditsUnreadable");
  }
  return {
    cost: cost ?? 0,
    model,
    ...(replaced ? { modelReplaced: { from: request.model ?? "", to: replaced } } : {}),
  };
}
