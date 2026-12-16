import type { Locator, Page } from "playwright-core";
import { beforeEach, describe, expect, it } from "vitest";
import { JobRequest } from "../../src/core/schemas.js";
import { applySettings } from "../../src/flow/settings-apply.js";
import { setLocale } from "../../src/i18n/index.js";

interface ChipItem {
  text: string;
  role?: "radio";
  checked?: boolean;
  enabled?: boolean;
  onClick?: (item: ChipItem) => void;
}

/** Minimal Playwright Page stub covering the settings popover controls for thinking-level tests. */
function makeSettingsPage(options: {
  thinkingLevels?: string[];
  initialThinking?: string;
  ignoreThinkingClick?: boolean;
}): { page: Page; items: ChipItem[] } {
  const thinkingLevels = options.thinkingLevels ?? ["Low", "Medium", "High"];
  const items: ChipItem[] = [
    { text: "Image", checked: true, enabled: true },
    { text: "Video", checked: false, enabled: true },
    { text: "crop_16_9", checked: true, enabled: true },
    { text: "x1", role: "radio", checked: true, enabled: true },
    ...thinkingLevels.map((level) => ({
      text: level,
      role: "radio" as const,
      checked: level.toLowerCase() === options.initialThinking?.toLowerCase(),
      enabled: true,
      onClick(clicked: ChipItem) {
        if (options.ignoreThinkingClick) return;
        for (const item of items) {
          if (item.role === "radio" && thinkingLevels.includes(item.text)) {
            item.checked = item === clicked;
          }
        }
      },
    })),
  ];

  const wrap = (list: ChipItem[], textValue?: string): Locator => {
    const loc = {
      first: () => wrap(list.slice(0, 1), textValue),
      last: () => wrap(list.slice(-1), textValue),
      filter: (opts: { hasText?: RegExp; visible?: boolean }) => {
        let next = list;
        if (opts.hasText) next = next.filter((i) => opts.hasText!.test(i.text));
        if (opts.visible === false) next = [];
        return wrap(next);
      },
      isVisible: () => Promise.resolve(textValue !== undefined || list.length > 0),
      isEnabled: () => Promise.resolve(list[0]?.enabled ?? false),
      textContent: () => Promise.resolve(textValue ?? list[0]?.text ?? null),
      allTextContents: () => Promise.resolve(list.map((i) => i.text)),
      click: () => {
        const target = list[0];
        if (!target) return Promise.reject(new Error("missing element"));
        target.onClick?.(target);
        return Promise.resolve();
      },
    };
    return loc as unknown as Locator;
  };

  const page = {
    waitForTimeout: () => Promise.resolve(),
    getByText: () => wrap([], "Generating will use 0 credits"),
    locator: (selector: string) => {
      if (selector.includes("Settings trigger")) {
        return wrap([], "🍌 Nano Banana 3 crop_16_9 x1");
      }
      if (selector.includes('aria-label="Select model family"')) {
        return wrap([], "🍌 Nano Banana 3 arrow_drop_down");
      }
      if (selector === 'button[role=radio][aria-checked="true"]') {
        return wrap(items.filter((i) => i.role === "radio" && i.checked));
      }
      if (selector === "button[role=radio]") {
        return wrap(items.filter((i) => i.role === "radio"));
      }
      if (selector === "button, [role=radio]") {
        return wrap(items);
      }
      return wrap([]);
    },
  };

  return { page: page as unknown as Page, items };
}

describe("applySettings thinking level", () => {
  beforeEach(() => setLocale("en"));

  it("selects and verifies the requested thinking level", async () => {
    const { page, items } = makeSettingsPage({ initialThinking: "Low" });
    const result = await applySettings(
      page,
      JobRequest.parse({
        type: "image",
        prompt: "a cat",
        model: "Nano Banana 3",
        thinking: "high",
      }),
    );

    expect(result).toEqual({ cost: 0, model: "Nano Banana 3" });
    expect(items.find((i) => i.text === "High")?.checked).toBe(true);
    expect(items.find((i) => i.text === "Low")?.checked).toBe(false);
  });

  it("fails with option_not_available when the model offers no thinking levels", async () => {
    const { page } = makeSettingsPage({ thinkingLevels: [] });
    await expect(
      applySettings(
        page,
        JobRequest.parse({
          type: "image",
          prompt: "a cat",
          model: "Nano Banana 3",
          thinking: "medium",
        }),
      ),
    ).rejects.toMatchObject({
      code: "option_not_available",
      message: expect.stringContaining("Available: none"),
    });
  });

  it("lists offered thinking levels when the requested one is missing", async () => {
    const { page } = makeSettingsPage({ thinkingLevels: ["Low", "High"] });
    await expect(
      applySettings(
        page,
        JobRequest.parse({
          type: "image",
          prompt: "a cat",
          model: "Nano Banana 3",
          thinking: "medium",
        }),
      ),
    ).rejects.toMatchObject({
      code: "option_not_available",
      message: expect.stringContaining("Low, High"),
    });
  });

  it("fails with settings_not_applied when Flow leaves another thinking level active", async () => {
    const { page } = makeSettingsPage({
      initialThinking: "Low",
      ignoreThinkingClick: true,
    });
    await expect(
      applySettings(
        page,
        JobRequest.parse({
          type: "image",
          prompt: "a cat",
          model: "Nano Banana 3",
          thinking: "high",
        }),
      ),
    ).rejects.toMatchObject({
      code: "settings_not_applied",
      message: expect.stringContaining("thinking"),
    });
  });
});
