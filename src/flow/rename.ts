import type { Page } from "playwright-core";
import type { Logger } from "../core/logger.js";
import { findTile } from "./download.js";
import { clickRobust, dismissOverlays } from "./overlays.js";
import type { ResultItem } from "./results.js";
import { gridTileOf, moreOptionsButton, selectors, tileTitle } from "./selectors.js";

/**
 * Renames one result on the project grid from its "More options" menu, then waits for the tile to show the new
 * title. Returns false instead of throwing: a rename that fails must never fail the job, whose file is already saved.
 */
export async function renameResult(
  page: Page,
  item: ResultItem,
  name: string,
  log?: Logger,
): Promise<boolean> {
  try {
    const tile = gridTileOf(await findTile(page, item)).first();
    // Flow shows the button only while the pointer is on the tile.
    await tile.hover({ timeout: 5000 });
    await clickRobust(moreOptionsButton(tile));
    await clickRobust(selectors.renameMenuItem.locate(page));
    const input = selectors.renameInput.locate(page).first();
    await input.fill(name, { timeout: 5000 });
    await input.press("Enter");
    await tileTitle(page, name).first().waitFor({ state: "attached", timeout: 10000 });
    return true;
  } catch (error) {
    log?.warn("result not renamed in Flow", {
      name,
      reason: error instanceof Error ? error.message.split("\n")[0] : String(error),
    });
    // Leaves a title field still being edited without saving it.
    await page.keyboard.press("Escape").catch(() => undefined);
    return false;
  } finally {
    await dismissOverlays(page);
  }
}
