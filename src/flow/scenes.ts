import type { Page } from "playwright-core";
import { FlowPilotError } from "../core/errors.js";
import type { SceneEditFields } from "../core/schemas.js";
import { selectors } from "./selectors.js";
import { clickMenuItem, clips, openScene, selectClip, timelineReady } from "./video-edit.js";

/** What a scene shows: its clips by width, which is their length on the timeline, its title and its ratio. */
interface SceneState {
  widths: number[];
  title: string;
  ratio: string;
}

const widths = (page: Page) =>
  clips(page).evaluateAll((els) => els.map((el) => Math.round(el.getBoundingClientRect().width)));

const ratioButton = (page: Page) =>
  page.getByRole("button", { name: "Toggle aspect ratio", exact: true });

/** What the scene open in the scene viewer shows now. */
export async function readState(page: Page): Promise<SceneState> {
  await timelineReady(page);
  return {
    widths: await widths(page),
    title: await selectors.projectTitle
      .locate(page)
      .first()
      .inputValue({ timeout: 5000 })
      .catch(() => ""),
    ratio:
      /16:9|9:16/.exec(
        (await ratioButton(page)
          .textContent()
          .catch(() => "")) ?? "",
      )?.[0] ?? "",
  };
}

/**
 * Pixels per second of the timeline. Its time units are labelled ("00", "02", ...); the first one can be cut by the
 * edge, so the scale comes from two whole ones.
 */
async function pixelsPerSecond(page: Page): Promise<number> {
  const units = await page.locator(".time-unit").evaluateAll((els) =>
    els.map((el) => ({
      width: el.getBoundingClientRect().width,
      label: Number.parseInt(el.textContent?.trim() ?? "", 10),
    })),
  );
  for (let i = 1; i + 1 < units.length; i += 1) {
    const step = (units[i + 1]?.label ?? 0) - (units[i]?.label ?? 0);
    if (step > 0 && (units[i]?.width ?? 0) > 0) return (units[i]?.width ?? 0) / step;
  }
  throw new FlowPilotError("scene_not_changed", "flow.scene.noScale");
}

/** Drags with the mouse, in small steps, as Flow's timeline needs to see a real drag. */
async function drag(page: Page, from: { x: number; y: number }, to: { x: number; y: number }) {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 20 });
  await page.waitForTimeout(300);
  await page.mouse.up();
  await page.waitForTimeout(1500);
}

const centre = (box: { x: number; y: number; width: number; height: number }) => ({
  x: box.x + box.width / 2,
  y: box.y + box.height / 2,
});

const checkClip = (n: number, count: number) => {
  if (n < 1 || n > count)
    throw new FlowPilotError("clip_not_found", "flow.edit.noSuchClip", { n, count });
};

/** Cuts `start` seconds from the beginning of clip `n` and `end` seconds from its end, with its trim handles. */
async function trimClip(page: Page, n: number, start: number, end: number): Promise<void> {
  checkClip(n, await clips(page).count());
  const scale = await pixelsPerSecond(page);
  await selectClip(page, n);
  const clip = clips(page).nth(n - 1);
  const width = (await clip.boundingBox())?.width ?? 0;
  if ((start + end) * scale >= width - scale / 2) {
    throw new FlowPilotError("trim_too_long", "flow.scene.trimTooLong", {
      n,
      seconds: Math.round((width / scale) * 10) / 10,
    });
  }
  if (end > 0) {
    const handle = await clip.locator(".right-trim-handle").boundingBox();
    if (handle)
      await drag(page, centre(handle), { x: centre(handle).x - end * scale, y: centre(handle).y });
  }
  if (start > 0) {
    const handle = await clip.locator(".left-trim-handle").boundingBox();
    if (handle) {
      await drag(page, centre(handle), {
        x: centre(handle).x + start * scale,
        y: centre(handle).y,
      });
    }
  }
  const cut = width - ((await clip.boundingBox())?.width ?? width);
  if (Math.abs(cut - (start + end) * scale) > scale / 2) {
    throw new FlowPilotError("scene_not_changed", "flow.scene.notTrimmed", { n });
  }
}

/** Moves clip `from` to position `to` (both from 1) by dragging it on the timeline. */
async function moveClip(page: Page, from: number, to: number): Promise<number[]> {
  const before = await widths(page);
  checkClip(from, before.length);
  checkClip(to, before.length);
  const expected = [...before];
  const [moved] = expected.splice(from - 1, 1);
  if (from === to || moved === undefined) return before;
  expected.splice(to - 1, 0, moved);
  await timelineReady(page);
  const source = await clips(page)
    .nth(from - 1)
    .locator(".clip-body")
    .boundingBox();
  const target = await clips(page)
    .nth(to - 1)
    .locator(".clip-body")
    .boundingBox();
  if (!source || !target)
    throw new FlowPilotError("scene_not_changed", "flow.scene.notMoved", { from, to });
  // Before a clip, the drop lands on its left edge; after it, on its right edge.
  const x = to < from ? target.x + 10 : target.x + target.width - 10;
  await drag(page, centre(source), { x, y: centre(source).y });
  if ((await widths(page)).join() !== expected.join()) {
    throw new FlowPilotError("scene_not_changed", "flow.scene.notMoved", { from, to });
  }
  return expected;
}

/** Removes clip `n` from the scene, from its menu ("Delete"), which asks no confirmation. */
export async function removeClip(page: Page, n: number): Promise<void> {
  const count = await clips(page).count();
  checkClip(n, count);
  await timelineReady(page);
  await clips(page)
    .nth(n - 1)
    .locator(".clip-body")
    .click({ button: "right", timeout: 10000 });
  const item = page
    .locator(".cdk-overlay-pane [role=menuitem]")
    .filter({ hasText: /delete/i })
    .first();
  await item.waitFor({ state: "visible", timeout: 5000 }).catch(() => {
    throw new FlowPilotError("scene_not_changed", "flow.scene.notRemoved", { n });
  });
  // A mouse click on a menu item also reaches the timeline under it.
  await clickMenuItem(item);
  await page
    .waitForFunction(
      ({ css, total }) => document.querySelectorAll(css).length < total,
      {
        css: ".timeline-contents .clip",
        total: count,
      },
      { timeout: 10000 },
    )
    .catch(() => {
      throw new FlowPilotError("scene_not_changed", "flow.scene.notRemoved", { n });
    });
}

/**
 * Changes the scene open in the scene viewer: trims, moves and removes clips, in this order, each numbered as the
 * scene is at that step, then sets the title and the ratio. Flow saves the order and the trims a few seconds later:
 * the scene is opened again until it shows them.
 */
export async function editScene(
  page: Page,
  projectId: string,
  sceneId: string,
  change: Pick<SceneEditFields, "trim" | "move" | "remove" | "title" | "ratio">,
): Promise<void> {
  if (change.trim)
    await trimClip(page, change.trim.clip, change.trim.start ?? 0, change.trim.end ?? 0);
  if (change.move) await moveClip(page, change.move.from, change.move.to);
  if (change.remove !== undefined) await removeClip(page, change.remove);
  if (change.title !== undefined) {
    const field = selectors.projectTitle.locate(page).first();
    await field.fill(change.title);
    await field.press("Enter");
  }
  if (change.ratio !== undefined && (await readState(page)).ratio !== change.ratio) {
    await ratioButton(page).click({ timeout: 10000 });
  }
  const expected = await readState(page);
  await waitSaved(page, projectId, sceneId, expected);
}

/** Opens the scene again until it shows `expected`: Flow saves some changes a few seconds after they are made. */
export async function waitSaved(
  page: Page,
  projectId: string,
  sceneId: string,
  expected: SceneState,
): Promise<void> {
  for (const wait of [5000, 5000, 10000, 10000]) {
    await page.waitForTimeout(wait);
    await openScene(page, projectId, sceneId);
    const state = await readState(page);
    if (
      state.widths.join() === expected.widths.join() &&
      state.title === expected.title &&
      state.ratio === expected.ratio
    ) {
      return;
    }
  }
  throw new FlowPilotError("scene_not_changed", "flow.scene.notSaved");
}
