import type { Locator, Page } from "playwright-core";

/** The only place with Flow selectors and UI text patterns. */
export interface SelectorDef {
  /** Short developer description, used in self-test reports. */
  describe: string;
  locate(page: Page): Locator;
}

export const HOME_URL = "https://flow.google.com/?hl=en";

/** Ratio label -> Material icon name shown in the ratio buttons. */
export const RATIO_ICON: Record<string, string> = {
  "16:9": "crop_16_9",
  "9:16": "crop_9_16",
  "4:3": "crop_landscape",
  "1:1": "crop_square",
  "3:4": "crop_portrait",
};

export const CREDITS_RE = /use\s+(\d+)\s+credits?/i;
/** Balance line of the account panel, e.g. "640 Google Flow credits". */
export const BALANCE_RE = /([\d.,]+)\s+Google Flow credits?/i;
export const PROJECT_LINK_CSS = 'a[href*="/project/"]';
export const PROJECT_PATH_RE = /\/project\/([0-9a-f-]+)/i;
export const OUTPUT_CHIP_RE = /^x[1-4]$/;
export const RESOLUTION_CHIP_RE = /^\d{3,4}p$/;
export const DURATION_CHIP_RE = /^\d+s$/;
export const THINKING_CHIP_RE = /^(Low|Medium|High)$/i;
export const FLOW_IMAGE_RE = /flow-content\.google\/image\/([0-9a-f-]+)/i;
/** Media hosts of result images; video thumbnails are recognised by structure, not by host. */
export const RESULT_IMAGE_HOST_RE = /^https?:\/\/(flow-content\.google|flow\.google\.com)\//i;
/** Result images are large; avatars and icons are smaller than this (rendered width, px). */
export const MIN_RESULT_IMAGE_WIDTH = 120;
export const LEGACY_MEDIA_RE = /media\.getMediaUrlRedirect/;
export const LEGACY_NAME_RE = /[?&]name=([0-9a-f-]+)/i;
export const EDIT_PATH_RE = /\/edit\/([0-9a-f-]+)/i;
export const GATED_TIER_RE = /upgrade/i;
/** Note under a model menu item's name, e.g. "Leaving Dec 5"; it is not part of the name. */
export const MODEL_ITEM_CAPTION_CSS = ".caption";
/** Text Flow shows inside the tile of a video that failed: "Sorry, this video failed to generate." */
export const FAILED_TILE_RE = /failed to generate/i;

/** Failure banner text -> error code and i18n key, checked in order. */
export const FAILURE_PATTERNS: { code: string; key: string; re: RegExp }[] = [
  { code: "rate_limited", key: "flow.gen.rateLimited", re: /unusual activity|rate limit/i },
  {
    code: "credits_exhausted",
    key: "flow.gen.creditsExhausted",
    re: /run out of credits|insufficient credits/i,
  },
  {
    code: "generation_blocked",
    key: "flow.gen.blocked",
    re: /violates|content policy|can.?t help with/i,
  },
  {
    code: "generation_failed",
    key: "flow.gen.failed",
    re: /generation failed|couldn.?t generate|something went wrong/i,
  },
];

/** Page text that is user content or UI chrome, never a failure banner. */
export const BANNER_EXCLUDED_CSS =
  '[contenteditable], flow-video-tile, figure, figcaption, [data-radix-popper-content-wrapper], [role="menu"]';
/** Containers that carry failure messages when present. */
export const BANNER_ALERT_CSS =
  '[role="alert"], [role="status"], [aria-live]:not([aria-live="off"]), [class*="snackbar" i], [class*="toast" i]';

/** Download tier patterns: the original, the 1080p/2K upscale and the 4K one. */
export const TIER_RE = { original: /original/i, "1080p": /2K|1080p/i, "4k": /4K/i } as const;
/** Any item of a download tier menu, e.g. "1K Original size", "1080p Upscaled", "270p Animated GIF". */
export const TIER_ITEM_RE = /\b(\d{3,4}p|\dK)\b/;
/** Only a video's tiers are named by height. */
export const VIDEO_TIER_RE = /\b\d{3,4}p\b/;
export const VIDEO_EXT_RE = /^\.(mp4|mov|webm)$/i;
/** Thumbnails of the viewer's navigation rail: Flow renders only those around the media open. */
export const RAIL_THUMBNAIL_CSS = "flow-navigation-rail-thumbnail button";
/** A media of the project grid, to open the viewer from; a character's tile opens its editor instead. */
export const GRID_MEDIA_CSS = "flow-grid-tile-container:not(:has(flow-character-tile)) img";
export const mediaUrl = (projectId: string, mediaId: string) =>
  `https://flow.google.com/project/${projectId}/edit/${mediaId}?hl=en`;
/** A scene: Flow's extend makes one of the video and the new clip. */
export const SCENE_PATH_RE = /\/scene\/([0-9a-f-]+)/i;
/** Prompt box of the viewer's composer for an extension. */
export const EXTEND_PROMPT_LABEL = "What happens next?";
/** Prompt box of the viewer's edit composer. */
export const EDIT_PROMPT_LABEL = "Describe how to edit this video…";
/** One version of the media open in the viewer, oldest first; Flow adds one for each edit. */
export const HISTORY_STEP_CSS = ".history-step";
/** Tile container within a history step. */
export const HISTORY_TILE_CSS = "flow-tile-container";
/** Selected tile container within a history step. */
export const SELECTED_CLASS = "selected";
export const HISTORY_SELECTED_TILE_CSS = "flow-tile-container.selected";
/** Thumbnail image inside a history step video tile. */
export const HISTORY_THUMBNAIL_CSS = "flow-video-tile img.thumbnail, img.thumbnail";
export const historyStepTile = (step: Locator) => step.locator(HISTORY_TILE_CSS);
export const historyStepSelectedTile = (step: Locator) => step.locator(HISTORY_SELECTED_TILE_CSS);
export const historyStepThumbnail = (step: Locator) => step.locator(HISTORY_THUMBNAIL_CSS);
/** Progress of an edit in the viewer, e.g. "47%". */
export const EDIT_PROGRESS_CSS = ".loading-percentage";
/** "Current time: 00:04:00 ... Total duration: 00:04:00" of the viewer's player. */
export const PLAYER_CLOCK_RE = /Current time:\s*([\d:]+)[\s\S]*?Total duration:\s*([\d:]+)/;
export const sceneUrl = (projectId: string, sceneId: string) =>
  `https://flow.google.com/project/${projectId}/scene/${sceneId}?hl=en`;
/** The clips of the timeline, in order, in the viewer of a video (one) or of a scene. */
export const TIMELINE_CLIP_CSS = ".timeline-contents .clip";
/** The "Select media" dialog that "Add clip" opens. */
export const clipPicker = (page: Page) =>
  page.locator("mat-dialog-container").filter({ hasText: /select media/i });
/** A video of the "Select media" dialog; selected, its preview plays `flow-content.google/video/<thumbnail id>`. */
export const clipPickerOptions = (page: Page) => clipPicker(page).locator('button[role="option"]');
export const projectUrl = (projectId: string) =>
  `https://flow.google.com/project/${projectId}?hl=en`;
export const CHARACTER_PATH_RE = /\/character\/([0-9a-f-]+)/i;
/** The page "New character" of a project, or the editor of one of its characters. */
export const characterUrl = (projectId: string, characterId?: string) =>
  `https://flow.google.com/project/${projectId}/character${characterId ? `/${characterId}` : ""}?hl=en`;
/** Progress of a generation in the character pages, e.g. "47%". */
export const PROGRESS_RE = /^\d{1,3}%$/;

export const SETTINGS_TRIGGER_LABEL = "Settings trigger";

const dialogOf = (page: Page) => page.getByRole("dialog", { name: /add assets/i });

const chip = (page: Page, text: RegExp) =>
  page.locator("button, [role=radio]").filter({ hasText: text });

export const selectors = {
  newProjectButton: {
    describe: 'Home button "New project"',
    locate: (page) => page.getByRole("button", { name: /new project/i }),
  },
  projectsTab: {
    describe: 'Home tab "Projects" (beside "Quick Flows")',
    locate: (page) => page.getByRole("tab", { name: /projects/i }),
  },
  projectTitle: {
    describe: 'Project page title field (input "Editable text")',
    locate: (page) => page.locator('input[aria-label="Editable text"]'),
  },
  signInButton: {
    describe: 'Google "Sign in" button or link',
    locate: (page) =>
      page
        .getByRole("button", { name: /^sign in$/i })
        .or(page.getByRole("link", { name: /^sign in$/i })),
  },
  projectLinks: {
    describe: "Project cards on the home (links to /project/<id>)",
    locate: (page) => page.locator(PROJECT_LINK_CSS),
  },
  promptBox: {
    describe: "Prompt box (ProseMirror contenteditable)",
    locate: (page) =>
      page.locator(
        'div.ProseMirror[contenteditable="true"], [role="textbox"][contenteditable="true"]',
      ),
  },
  submitButton: {
    describe: 'Submit button named "Start generation"',
    locate: (page) => page.getByRole("button", { name: "Start generation", exact: true }),
  },
  backButton: {
    describe: 'Viewer "Back button"',
    locate: (page) => page.getByRole("button", { name: /back button/i }),
  },
  agentToggle: {
    describe: 'Switch "Flow Agent" next to the composer (aria-pressed true when agent mode is on)',
    locate: (page) => page.getByRole("button", { name: "Flow Agent", exact: true }),
  },
  agentPanel: {
    describe: "Agent chat side panel (flow-agent-panel); replaces flow-prompt-box while open",
    locate: (page) => page.locator("flow-agent-panel"),
  },
  agentPanelClose: {
    describe: 'Agent panel header button "Close"',
    locate: (page) =>
      page.locator("flow-agent-panel").getByRole("button", { name: "Close", exact: true }),
  },
  projectsError: {
    describe: 'Home message "Error loading projects"',
    locate: (page) => page.getByText(/error loading projects/i),
  },
  loadingIndicator: {
    describe: "Any progressbar (page or card loading)",
    locate: (page) => page.getByRole("progressbar"),
  },
  settingsTrigger: {
    describe: 'Settings pill with aria-label "Settings trigger"',
    locate: (page) => page.locator(`button[aria-label="${SETTINGS_TRIGGER_LABEL}"]`),
  },
  outputChips: {
    describe: "Output count radios x1..x4 in the settings popover",
    locate: (page) => page.locator("button[role=radio]").filter({ hasText: OUTPUT_CHIP_RE }),
  },
  modeButtons: {
    describe: "Image / Video mode buttons in the settings popover",
    locate: (page) => chip(page, /(Image|Video)$/),
  },
  creditLine: {
    describe: 'Line "Generating will use N credits"',
    locate: (page) => page.getByText(CREDITS_RE),
  },
  modelDropdown: {
    describe: 'Model dropdown button "Select model family" in the settings popover',
    locate: (page) => page.locator('button[aria-label="Select model family"]'),
  },
  aspectRatioMenu: {
    describe: 'Image mode ratio dropdown "Aspect ratio: 16:9" in the settings popover',
    locate: (page) => page.locator('button[aria-label^="Aspect ratio"]'),
  },
  lengthSlider: {
    describe: 'Video length slider "Length" of models without duration chips, e.g. Omni 1.2 Flash',
    locate: (page) => page.locator('input[type="range"][aria-label="Length"]'),
  },
  modelMenuItems: {
    describe: "Items of the open model menu",
    locate: (page) => page.locator("[role=menuitem]"),
  },
  radixLayer: {
    describe: "Open Radix popper or menu layer",
    locate: (page) =>
      page.locator(
        "[data-radix-popper-content-wrapper]:visible, [data-radix-menu-content][data-state=open]:visible",
      ),
  },
  /** Shown by the viewer only for a video. */
  saveFrameButton: {
    describe: 'Viewer button "Save frame"',
    locate: (page) => page.getByRole("button", { name: "Save frame", exact: true }),
  },
  /** Shown by the viewer only for an image. */
  imageCropButton: {
    describe: 'Viewer button "Button to open image cropping menu"',
    locate: (page) => page.getByRole("button", { name: /image cropping menu/i }),
  },
  renameMenuItem: {
    describe: 'Item "Rename" of a result\'s "More options" menu',
    locate: (page) => page.locator("[role=menuitem]:visible").filter({ hasText: /rename/i }),
  },
  renameInput: {
    describe: 'Result title field being edited (input "Editable text" with class "editing")',
    locate: (page) => page.locator('input[aria-label="Editable text"].editing'),
  },
  downloadMediaButton: {
    describe: 'Viewer button "Download media"',
    locate: (page) => page.getByRole("button", { name: "Download media", exact: true }),
  },
  editSubmitButton: {
    describe:
      'Button "Start generation" of the viewer\'s edit composer (flow-edit-video-prompt-box)',
    locate: (page) =>
      page
        .locator("flow-edit-video-prompt-box")
        .getByRole("button", { name: "Start generation", exact: true }),
  },
  extendMenuItem: {
    describe:
      'Item "Extend (Veo 3.1 - Lite)" of the "Add clip" menu (flow-menu-item.extend-clip-option)',
    locate: (page) => page.locator("flow-menu-item.extend-clip-option button"),
  },
  skipToEndButton: {
    describe: 'Viewer player button "Skip to next clip" (parks a single clip on its last frame)',
    locate: (page) => page.getByRole("button", { name: "Skip to next clip", exact: true }),
  },
  downloadSceneButton: {
    describe: 'Scene viewer button "Download scene"',
    locate: (page) => page.getByRole("button", { name: "Download scene", exact: true }),
  },
  addIngredientsButton: {
    describe: 'Prompt area button with aria-label "Add ingredients to the prompt box"',
    locate: (page) => page.locator('button[aria-label="Add ingredients to the prompt box"]'),
  },
  ingredientChips: {
    describe: 'Attached reference buttons named "...ingredient" inside flow-prompt-box',
    locate: (page) => page.locator("flow-prompt-box").getByRole("button", { name: /ingredient$/i }),
  },
  clearPromptButton: {
    describe: 'Prompt area button named "Clear prompt"',
    locate: (page) =>
      page.locator("flow-prompt-box").getByRole("button", { name: "Clear prompt", exact: true }),
  },
  mediaDialog: {
    describe: 'Dialog "Add assets to the project" (accessible name matches /add assets/i)',
    locate: (page) => dialogOf(page),
  },
  mediaDialogLoading: {
    describe: 'Progressbar "Loading�" inside the add assets dialog',
    locate: (page) => dialogOf(page).getByRole("progressbar"),
  },
  mediaDialogClose: {
    describe: 'Add assets dialog button "Close"',
    locate: (page) => dialogOf(page).getByRole("button", { name: "Close", exact: true }),
  },
  mediaDialogUpload: {
    describe: 'Add assets dialog button "Upload media"',
    locate: (page) => dialogOf(page).getByRole("button", { name: /upload media/i }),
  },
  mediaDialogSelected: {
    describe: "Selected tile in the add assets dialog (role option, aria-selected true)",
    locate: (page) => dialogOf(page).locator('[role=option][aria-selected="true"]'),
  },
  mediaDialogTiles: {
    describe: 'Assets of the dialog listbox "Asset list" (role option, name "<title> Image")',
    locate: (page) => dialogOf(page).getByRole("option"),
  },
  mediaDialogConfirm: {
    describe: 'Optional confirm button "Add to Prompt" (absent in the live UI)',
    locate: (page) =>
      dialogOf(page)
        .locator("button")
        .filter({ hasText: /add to (prompt|scene|project)/i }),
  },
  mediaDialogCategory: {
    describe: 'Dialog dropdown button "Filter by category" (text "All")',
    locate: (page) => dialogOf(page).getByRole("button", { name: /filter by category/i }),
  },
  mediaDialogCategoryOptions: {
    describe: "Options of the open category dropdown (menu items or options)",
    locate: (page) => page.locator("[role=menuitem], [role=menuitemradio], [role=option]"),
  },
  mediaDialogSearch: {
    describe: 'Add assets dialog textbox "Search assets"',
    locate: (page) => dialogOf(page).getByRole("textbox", { name: /search assets/i }),
  },
  rightsDialog: {
    describe: 'Dialog "Rights to use this image" shown after an upload',
    locate: (page) => page.getByRole("dialog", { name: /rights to use/i }),
  },
  rightsAgree: {
    describe: 'Rights dialog button "I agree"',
    locate: (page) =>
      page
        .getByRole("dialog", { name: /rights to use/i })
        .getByRole("button", { name: /i agree/i }),
  },
  rightsCancel: {
    describe: 'Rights dialog button "Cancel"',
    locate: (page) =>
      page.getByRole("dialog", { name: /rights to use/i }).getByRole("button", { name: /cancel/i }),
  },
  attachedReferences: {
    describe:
      "Flow images attached as references in flow-prompt-box (uploads, and saved characters served from googleusercontent)",
    locate: (page) =>
      page.locator(
        'flow-prompt-box img[src*="flow-content.google/image/"], flow-prompt-box img[alt="Ingredient image"], flow-prompt-box img[alt="Character ingredient image"]',
      ),
  },
  cdkBackdrop: {
    describe: "Showing Angular CDK overlay backdrop",
    locate: (page) => page.locator(".cdk-overlay-backdrop-showing"),
  },
  accountButton: {
    describe: 'Header button "Account details" (plan chip and avatar)',
    locate: (page) => page.getByRole("button", { name: "Account details", exact: true }),
  },
  creditsDisplay: {
    describe: 'Account panel row "Credits display" ("640 Google Flow credits")',
    locate: (page) => page.locator('[aria-label="Credits display"]'),
  },
  accountPanelClose: {
    describe: 'Account panel button "Close account panel"',
    locate: (page) => page.getByRole("button", { name: "Close account panel", exact: true }),
  },
  charactersFilter: {
    describe: 'Project sidebar button "Characters"; without characters it opens "New character"',
    locate: (page) =>
      page.locator("button").filter({ hasText: /^\s*accessibility_new\s*Characters\s*$/ }),
  },
  allMediaFilter: {
    describe: 'Project sidebar button "All media"',
    locate: (page) => page.locator("button").filter({ hasText: /^\s*dashboard\s*All media\s*$/ }),
  },
  characterTiles: {
    describe:
      "Grid tiles of the project's characters (flow-character-tile), named after the character",
    locate: (page) => page.locator("flow-grid-tile-container:has(flow-character-tile)"),
  },
  characterDescription: {
    describe: 'Field "Describe your character…" of the page "New character"',
    locate: (page) =>
      page.locator('flow-character-prompt-box div.ProseMirror[contenteditable="true"]'),
  },
  characterUpload: {
    describe: 'Button "Upload" of the page "New character"',
    locate: (page) =>
      page.locator(".create-character-footer button").filter({ hasText: /Upload\s*$/ }),
  },
  characterFromProject: {
    describe: 'Button "Add from project" of the page "New character"',
    locate: (page) =>
      page.locator(".create-character-footer button").filter({ hasText: /Add from project\s*$/ }),
  },
  characterModelButton: {
    describe: 'Model button "Select model family" of the character pages',
    locate: (page) => page.locator('button[aria-label="Select model family"]'),
  },
  mediaPicker: {
    describe: 'Dialog "Select media" opened by "Add from project"',
    locate: (page) => page.getByRole("dialog").filter({ hasText: /select media/i }),
  },
  characterImage: {
    describe: 'Image "Generated character image" of the character editor (the version shown)',
    locate: (page) => page.locator('img[alt="Generated character image"]'),
  },
  characterHistory: {
    describe:
      "Versions in the character editor history (flow-editor-history-step-image), oldest first",
    locate: (page) => page.locator("flow-editor-history-step-image img[data-media-id]"),
  },
  characterName: {
    describe: 'Character editor field "Character name"',
    locate: (page) => page.locator('input[aria-label="Character name"]'),
  },
  characterInfo: {
    describe: 'Character editor field "Character info" (textarea "Character personality")',
    locate: (page) => page.locator('textarea[aria-label="Character personality"]'),
  },
  characterChange: {
    describe: 'Character editor field "What do you want to change?"',
    locate: (page) =>
      page.locator(
        '[role=textbox][contenteditable="true"][aria-label="What do you want to change?"]',
      ),
  },
  characterBodyDescription: {
    describe: 'Character editor field "Describe body and outfit…", shown by "Create body"',
    locate: (page) =>
      page.locator(
        '[role=textbox][contenteditable="true"][aria-label^="Describe body and outfit"]',
      ),
  },
  createBodyButton: {
    describe: 'Character editor button "Create body", shown while the character has no body',
    locate: (page) => page.locator("main button").filter({ hasText: /Create body\s*$/ }),
  },
  downloadImageButton: {
    describe: 'Character editor button "Download image" (the version shown, as it is)',
    locate: (page) => page.locator('button[aria-label="Download image"]'),
  },
  characterDone: {
    describe: 'Character editor button "Done", which saves and goes back to the project',
    locate: (page) => page.locator("main button").filter({ hasText: /^\s*Done\s*$/ }),
  },
  voiceButton: {
    describe:
      'Character editor voice button (flow-character-voice-button): "Select a voice" or the voice',
    locate: (page) => page.locator("flow-character-voice-button"),
  },
  voiceDialog: {
    describe: 'Dialog "Select a voice"',
    locate: (page) => page.getByRole("dialog").filter({ hasText: /select a voice/i }),
  },
} satisfies Record<string, SelectorDef>;

/** Selectors that must exist on an open project page (popover closed). */
export const PROJECT_PAGE_SELECTORS = ["promptBox", "submitButton", "settingsTrigger"] as const;

const escapeRe = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export const modeButton = (page: Page, mode: "video" | "image") =>
  chip(page, mode === "video" ? /Video$/ : /Image$/);
export const ratioChip = (page: Page, ratio: string) =>
  chip(page, new RegExp(`^${RATIO_ICON[ratio]}`));
export const resolutionChips = (page: Page) => chip(page, RESOLUTION_CHIP_RE);
export const durationChips = (page: Page) => chip(page, DURATION_CHIP_RE);
export const thinkingChips = (page: Page) =>
  page.locator("button[role=radio]").filter({ hasText: THINKING_CHIP_RE });
export const thinkingChip = (page: Page, level: string) =>
  thinkingChips(page).filter({ hasText: new RegExp(`^${escapeRe(level)}$`, "i") });
export const checkedThinkingChip = (page: Page) =>
  page.locator('button[role=radio][aria-checked="true"]').filter({ hasText: THINKING_CHIP_RE });
/** Item of the open image ratio menu, e.g. "4:3 TV". */
export const ratioMenuItem = (page: Page, ratio: string) =>
  page.getByRole("menuitemradio").filter({ hasText: new RegExp(`^${ratio}\\b`) });
export const outputChip = (page: Page, n: number) => chip(page, new RegExp(`^x${n}$`));

const CONTAINER_XPATH =
  "xpath=ancestor-or-self::*[self::flow-grid-tile-container or self::flow-tile-container][1]";
/** The result image with this exact src or, when known, this stable media id. */
export const resultMedia = (page: Page, item: { src: string; mediaId?: string }) => {
  const bySrc = resultImage(page, item.src);
  return item.mediaId ? bySrc.or(resultByMediaId(page, item.mediaId)) : bySrc;
};
/** Video tile holding this result image, else the image tile's container (same image lookup). */
export const tileByResult = (page: Page, item: { src: string; mediaId?: string }) => {
  const img = resultMedia(page, item);
  return page.locator("flow-video-tile").filter({ has: img }).or(img.locator(CONTAINER_XPATH));
};
/** Tile at the recorded position among the page's video tiles. */
export const videoTileAt = (page: Page, index: number) =>
  page.locator("flow-video-tile").nth(index);
/** The grid tile around a result tile: it holds the "More options" button and the result's title. */
export const gridTileOf = (tile: Locator) =>
  tile.locator("xpath=ancestor-or-self::flow-grid-tile-container[1]");
/** The "More options" button of a grid tile, shown while the pointer is on the tile. */
export const moreOptionsButton = (gridTile: Locator) =>
  gridTile.locator('button[aria-label="More options"]');
/**
 * The button of a grid tile named after the result's title, looked for on the whole grid: a video tile is drawn again
 * once renamed, so a locator built from its old thumbnail no longer finds it. By attribute, not by role: a video tile
 * hides its buttons while the pointer is elsewhere.
 */
export const tileTitle = (page: Page, title: string) =>
  page.locator(`flow-grid-tile-container button[aria-label=${JSON.stringify(title)}]`);
// Only visible items: Flow keeps hidden menu instances in the DOM.
export const tierItem = (page: Page, tier: RegExp) =>
  page.locator("[role=menuitem]:visible").filter({ hasText: tier });
export const resultImage = (page: Page, src: string) =>
  page.locator(`img[src=${JSON.stringify(src)}]`);
/** The result image carrying this stable Flow media id. */
export const resultByMediaId = (page: Page, mediaId: string) =>
  page.locator(`img[data-media-id=${JSON.stringify(mediaId)}]`);

/** Video sub-mode chips in the settings popover. */
export const subModeChip = (page: Page, mode: "frames" | "ingredients") =>
  chip(page, mode === "frames" ? /Frames$/ : /Ingredients$/);
/** Frame slot button of the prompt area; a filled slot no longer has the plain "Start"/"End" name. */
export const frameSlot = (page: Page, slot: "Start" | "End") =>
  page.locator("flow-prompt-box").getByRole("button", { name: slot, exact: true });
export const ASSET_ITEM_CSS = "button.asset-item";
const panelOf = (page: Page) => page.locator("div.add-menu-popover-container");
/** Frame picker panel opened by a frame slot ("Select a frame image"). */
export const framePanel = (page: Page) => panelOf(page).first();
export const framePanelOptions = (page: Page) => panelOf(page).getByRole("option");
export const framePanelAssetItems = (page: Page) => panelOf(page).locator(ASSET_ITEM_CSS);
export const framePanelSearch = (page: Page) =>
  panelOf(page).getByRole("textbox", { name: /search assets/i });
export const framePanelTab = (page: Page, name: "Images" | "Uploads" | "Characters") =>
  panelOf(page).locator('mat-list-item[role="tab"]').filter({ hasText: name });
export const framePanelUpload = (page: Page) =>
  panelOf(page).getByRole("button", { name: /upload media/i });
/** Tile of a file Flow is still uploading: its text is "Uploading" followed by the file name. */
export const framePanelUploading = (page: Page, basename: string) =>
  panelOf(page)
    .locator(ASSET_ITEM_CSS)
    .filter({ hasText: "Uploading" })
    .filter({ hasText: basename });
export const framePanelConfirm = (page: Page) =>
  panelOf(page).getByRole("button", { name: /add to prompt/i });
export const framePanelClose = (page: Page) =>
  panelOf(page).getByRole("button", { name: "Close", exact: true });
/** Project picker of the ingredients panel; Flow ignores a click on its options, the keyboard picks them. */
export const framePanelProject = (page: Page) =>
  panelOf(page).locator('mat-select[aria-label="Select project"]');
/** Tab "Portrait" or "Body" of the character editor. */
export const characterTab = (page: Page, name: "Portrait" | "Body") =>
  page.locator("main button").filter({ hasText: new RegExp(`^\\s*${name}\\s*$`) });
/** A generation in progress in the character pages. */
export const characterProgress = (page: Page) => page.locator("main").getByText(PROGRESS_RE);
/** The grid tile of the character with this exact name. */
export const characterTile = (page: Page, name: string) =>
  page.locator(
    `flow-grid-tile-container:has(flow-character-tile)[aria-label=${JSON.stringify(name)}]`,
  );
/** Option of the "Select media" dialog whose title is exactly `title`. */
export const mediaPickerOption = (page: Page, title: string) =>
  page
    .getByRole("dialog")
    .filter({ hasText: /select media/i })
    .getByRole("option")
    .filter({
      has: page.locator(".asset-title", { hasText: new RegExp(`^\\s*${escapeRe(title)}\\s*$`) }),
    });
/** Voice of the "Select a voice" dialog whose name is exactly `name`, ignoring case. */
export const voiceOption = (page: Page, name: string) =>
  page
    .getByRole("dialog")
    .filter({ hasText: /select a voice/i })
    .getByRole("option")
    .filter({
      has: page.locator("span", { hasText: new RegExp(`^\\s*${escapeRe(name)}\\s*$`, "i") }),
    });
/** Button of the "Select a voice" dialog, by its text. */
export const voiceDialogButton = (page: Page, text: RegExp) =>
  page
    .getByRole("dialog")
    .filter({ hasText: /select a voice/i })
    .locator("button")
    .filter({ hasText: text });
/** Asset option of the frame picker whose name starts with an uploaded file's base name. */
export const framePanelAsset = (page: Page, basename: string) =>
  panelOf(page).getByRole("option", {
    name: new RegExp(`^${basename.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`),
  });
/** Asset option in the add assets dialog whose name starts with the exact title. */
export const assetOption = (page: Page, name: string) =>
  dialogOf(page).getByRole("option").filter({ hasText: name });
/** Asset option of the add assets dialog whose name starts with an uploaded file's base name. */
export const assetForFile = (page: Page, basename: string) =>
  dialogOf(page).getByRole("option", {
    name: new RegExp(`^${basename.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`),
  });
/** "Delete project" button on the home card of the project with this id. */
export const projectDeleteButton = (page: Page, id: string) =>
  page
    .locator("*", { has: page.locator(`a[href*="/project/${id}"]`) })
    .filter({ has: page.getByRole("button", { name: /delete project/i }) })
    .last()
    .getByRole("button", { name: /delete project/i });
/** "Delete project" button of the dialog that asks to confirm the deletion. */
export const projectDeleteConfirm = (page: Page) =>
  page
    .getByRole("dialog")
    .filter({ hasText: /delete this project/i })
    .getByRole("button", { name: /^delete project$/i });
