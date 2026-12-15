import { describe, expect, it } from "vitest";
import {
  createProject,
  deleteProject,
  isSignedIn,
  listProjects,
  openHome,
  openProject,
} from "../../src/flow/navigation.js";
import { HOME_URL, selectors } from "../../src/flow/selectors.js";

interface FakeProject {
  id: string;
  name: string;
}

interface HomeState {
  url: string;
  signedIn: boolean;
  hasTabs: boolean;
  activeTab: "quick-flows" | "projects";
  projects: FakeProject[];
  projectsError: boolean;
  errorLoadsRemaining?: number;
  loading: boolean;
  tabsHiddenUntilChecks?: number;
  deleteDialogFor?: string;
  createdId?: string;
}

interface FakeNode {
  attrs: Record<string, string>;
  text?: string;
  onClick?: () => void;
  evaluateAnchor?: () => unknown;
}

interface FakeLocator {
  first(): FakeLocator;
  last(): FakeLocator;
  or(other: FakeLocator): FakeLocator;
  filter(opts: { has?: FakeLocator; hasText?: RegExp }): FakeLocator;
  locator(css: string, opts?: { has?: FakeLocator }): FakeLocator;
  getByRole(role: string, opts?: { name?: RegExp | string }): FakeLocator;
  isVisible(): Promise<boolean>;
  getAttribute(attr: string): Promise<string | null>;
  click(): Promise<void>;
  waitFor(opts?: { state?: "visible" | "hidden"; timeout?: number }): Promise<void>;
  evaluateAll<T>(fn: (els: unknown[], arg: unknown) => T, arg: unknown): Promise<T>;
  _resolve(): FakeNode[];
}

function createFakeFlowPage(initial: Partial<HomeState> = {}) {
  const state: HomeState = {
    url: HOME_URL,
    signedIn: true,
    hasTabs: true,
    activeTab: "quick-flows",
    projects: [
      { id: "11111111-1111-1111-1111-111111111111", name: "Alpha" },
      { id: "22222222-2222-2222-2222-222222222222", name: "Beta" },
    ],
    projectsError: false,
    loading: false,
    ...initial,
  };

  const gotoHistory: string[] = [];
  let tabClicks = 0;

  const isHome = () => {
    try {
      const parsed = new URL(state.url);
      return parsed.pathname === "/" && /flow\.google\.com$/.test(parsed.hostname);
    } catch {
      return false;
    }
  };

  const isProjectPage = () => /\/project\/[0-9a-f-]+/i.test(state.url);

  const tabsMounted = () => {
    if (!state.hasTabs || !state.signedIn || !isHome()) return false;
    if (state.tabsHiddenUntilChecks !== undefined && state.tabsHiddenUntilChecks > 0) {
      state.tabsHiddenUntilChecks -= 1;
      return false;
    }
    return true;
  };

  const onProjectsView = () => {
    if (!state.signedIn || !isHome()) return false;
    if (!state.hasTabs) return true;
    return state.activeTab === "projects";
  };

  const makeGridAnchors = () => {
    const anchors: {
      parentElement: {
        parentElement: { querySelectorAll: () => unknown[] } | null;
        querySelectorAll: () => unknown[];
        innerText: string;
      };
      getAttribute: (name: string) => string | null;
    }[] = [];
    const grid = { querySelectorAll: () => anchors };
    for (const p of state.projects) {
      const card = {
        parentElement: state.projects.length > 1 ? grid : null,
        querySelectorAll: () => [anchorFor(p)],
        innerText: `${p.name}\nedit\ndelete`,
      };
      const anchor = {
        parentElement: card,
        getAttribute: (name: string) => (name === "href" ? `/project/${p.id}` : null),
      };
      anchors.push(anchor);
    }
    function anchorFor(p: FakeProject) {
      return anchors.find((a) => a.getAttribute("href") === `/project/${p.id}`);
    }
    return anchors;
  };

  const nodesForRole = (role: string, name?: RegExp | string): FakeNode[] => {
    const matchesName = (candidate: string) =>
      name === undefined
        ? true
        : name instanceof RegExp
          ? name.test(candidate)
          : candidate === name;

    if (role === "tab" && tabsMounted()) {
      const tabs: FakeNode[] = [
        {
          attrs: {
            role: "tab",
            "aria-selected": String(state.activeTab === "quick-flows"),
          },
          text: "spark Quick Flows",
          onClick: () => {
            state.activeTab = "quick-flows";
          },
        },
        {
          attrs: {
            role: "tab",
            "aria-selected": String(state.activeTab === "projects"),
          },
          text: "grid_view Projects",
          onClick: () => {
            tabClicks += 1;
            state.activeTab = "projects";
          },
        },
      ];
      return tabs.filter((t) => matchesName(t.text ?? ""));
    }

    if (role === "button") {
      const buttons: FakeNode[] = [];
      if (onProjectsView()) {
        buttons.push({
          attrs: { role: "button" },
          text: "New project",
          onClick: () => {
            const id = state.createdId ?? "99999999-9999-9999-9999-999999999999";
            state.url = `https://flow.google.com/project/${id}?hl=en`;
          },
        });
        if (!state.projectsError) {
          for (const p of state.projects) {
            buttons.push({
              attrs: { role: "button", "data-project-id": p.id },
              text: "Delete project",
              onClick: () => {
                state.deleteDialogFor = p.id;
              },
            });
          }
        }
      }
      if (!state.signedIn && isHome()) {
        buttons.push({ attrs: { role: "button" }, text: "Sign in" });
      }
      return buttons.filter((b) => matchesName(b.text ?? ""));
    }

    if (role === "link" && !state.signedIn && isHome() && matchesName("Sign in")) {
      return [{ attrs: { role: "link" }, text: "Sign in" }];
    }

    if (role === "progressbar" && state.loading) {
      return [{ attrs: { role: "progressbar" } }];
    }

    return [];
  };

  const nodesForCss = (selector: string): FakeNode[] => {
    if (selector.includes("ProseMirror") || selector.includes('[role="textbox"]')) {
      const showQuickFlowsPrompt =
        state.signedIn && isHome() && state.hasTabs && state.activeTab === "quick-flows";
      if (showQuickFlowsPrompt || (state.signedIn && isProjectPage())) {
        return [{ attrs: { contenteditable: "true" } }];
      }
      return [];
    }
    if (selector === 'a[href*="/project/"]') {
      if (!onProjectsView() || state.projectsError) return [];
      const anchors = makeGridAnchors();
      return anchors.map((anchor) => ({
        attrs: { href: anchor.getAttribute("href") ?? "" },
        evaluateAnchor: () => anchor,
      }));
    }
    const idMatch = /^a\[href\*="\/project\/([^"]+)"\]$/.exec(selector);
    if (idMatch) {
      if (!onProjectsView() || state.projectsError) return [];
      const wantedId = idMatch[1];
      return state.projects
        .filter((p) => p.id === wantedId)
        .map((p) => ({ attrs: { href: `/project/${p.id}` } }));
    }
    return [];
  };

  const makeLocator = (resolve: () => FakeNode[]): FakeLocator => {
    const loc: FakeLocator = {
      first: () => makeLocator(() => resolve().slice(0, 1)),
      last: () =>
        makeLocator(() => {
          const items = resolve();
          return items.length > 0 ? [items[items.length - 1]!] : [];
        }),
      or: (other) => makeLocator(() => [...resolve(), ...other._resolve()]),
      filter: (opts) =>
        makeLocator(() => {
          if (opts.has && opts.has._resolve().length === 0) return [];
          if (opts.hasText) {
            return resolve().filter((n) => opts.hasText!.test(n.text ?? ""));
          }
          return resolve();
        }),
      locator: (css, opts) => {
        if (css === "*" && opts?.has) {
          return makeLocator(() => {
            const href = opts.has?._resolve()[0]?.attrs.href;
            const id = href?.split("/project/")[1];
            if (!onProjectsView() || !id) return [];
            const project = state.projects.find((p) => p.id === id);
            return project
              ? [{ attrs: { "data-project-id": project.id }, text: project.name }]
              : [];
          });
        }
        return makeLocator(() => nodesForCss(css));
      },
      getByRole: (role, opts) =>
        makeLocator(() => {
          const parentNodes = resolve();
          if (parentNodes.length === 0) return [];
          if (parentNodes[0]?.attrs.role === "dialog") {
            if (
              role === "button" &&
              state.deleteDialogFor &&
              (!opts?.name ||
                (opts.name instanceof RegExp
                  ? opts.name.test("Delete project")
                  : opts.name === "Delete project"))
            ) {
              return [
                {
                  attrs: { role: "button" },
                  text: "Delete project",
                  onClick: () => {
                    state.projects = state.projects.filter((p) => p.id !== state.deleteDialogFor);
                    state.deleteDialogFor = undefined;
                  },
                },
              ];
            }
            return [];
          }
          const projectId = parentNodes[0]?.attrs["data-project-id"];
          if (parentNodes.length === 1 && projectId) {
            if (role !== "button") return [];
            if (opts?.name instanceof RegExp && opts.name.test("Delete project")) {
              return [
                {
                  attrs: { role: "button" },
                  text: "Delete project",
                  onClick: () => {
                    state.deleteDialogFor = projectId;
                  },
                },
              ];
            }
            return [];
          }
          return nodesForRole(role, opts?.name);
        }),
      isVisible: async () => resolve().length > 0,
      getAttribute: async (attr) => resolve()[0]?.attrs[attr] ?? null,
      click: async () => {
        const node = resolve()[0];
        if (!node) throw new Error("Locator not found for click");
        node.onClick?.();
      },
      waitFor: async ({ state: target = "visible" } = {}) => {
        for (let i = 0; i < 6; i += 1) {
          const visible = resolve().length > 0;
          if ((target === "visible" && visible) || (target === "hidden" && !visible)) return;
          await Promise.resolve();
        }
        throw new Error(`waitFor(${target}) timed out`);
      },
      evaluateAll: async (fn, arg) =>
        fn(
          resolve().map((n) => n.evaluateAnchor?.()),
          arg,
        ),
      _resolve: resolve,
    };
    return loc;
  };

  const page = {
    url: () => state.url,
    goto: async (url: string) => {
      gotoHistory.push(url);
      state.url = url;
      if (isHome() && state.hasTabs) {
        // Flow always lands on "Quick Flows" by default on navigation.
        state.activeTab = "quick-flows";
      }
      if (isHome() && state.errorLoadsRemaining !== undefined) {
        state.projectsError = state.errorLoadsRemaining > 0;
        if (state.errorLoadsRemaining > 0) state.errorLoadsRemaining -= 1;
      }
      return null;
    },
    waitForURL: async (re: RegExp) => {
      if (!re.test(state.url)) throw new Error(`URL ${state.url} did not match ${re}`);
    },
    getByRole: (role: string, opts?: { name?: RegExp | string }) => {
      if (role === "dialog") {
        return makeLocator(() =>
          state.deleteDialogFor
            ? [{ attrs: { role: "dialog" }, text: "Are you sure you want to delete this project?" }]
            : [],
        );
      }
      return makeLocator(() => nodesForRole(role, opts?.name));
    },
    getByText: (pattern: RegExp) =>
      makeLocator(() =>
        onProjectsView() && state.projectsError && pattern.test("Error loading projects")
          ? [{ attrs: {}, text: "Error loading projects" }]
          : [],
      ),
    locator: (css: string, opts?: { has?: FakeLocator }) =>
      makeLocator(() => {
        if (css === "*" && opts?.has) {
          const href = opts.has._resolve()[0]?.attrs.href;
          const id = href?.split("/project/")[1];
          if (!onProjectsView() || !id) return [];
          return state.projects.some((p) => p.id === id)
            ? [{ attrs: { "data-project-id": id } }]
            : [];
        }
        return nodesForCss(css);
      }),
  };

  return {
    page: page as never,
    state,
    gotoHistory,
    tabClicks: () => tabClicks,
  };
}

describe("home Projects tab navigation", () => {
  it("defines the Projects tab selector in selectors.ts", () => {
    const calls: unknown[] = [];
    const mockPage = {
      getByRole: (...args: unknown[]) => {
        calls.push(args);
        return {};
      },
    };
    selectors.projectsTab.locate(mockPage as never);
    expect(calls).toEqual([["tab", { name: /projects/i }]]);
  });

  it("switches from Quick Flows to Projects on openHome so listProjects and createProject succeed", async () => {
    const fake = createFakeFlowPage({ hasTabs: true, activeTab: "quick-flows" });

    await openHome(fake.page);

    expect(fake.gotoHistory).toEqual([HOME_URL]);
    expect(fake.state.activeTab).toBe("projects");
    expect(fake.tabClicks()).toBe(1);
    expect(await isSignedIn(fake.page)).toBe(true);
    expect(await listProjects(fake.page)).toEqual([
      { id: "11111111-1111-1111-1111-111111111111", name: "Alpha" },
      { id: "22222222-2222-2222-2222-222222222222", name: "Beta" },
    ]);

    const newId = await createProject(fake.page);
    expect(newId).toBe("99999999-9999-9999-9999-999999999999");
  });

  it("handles a late-mounting Projects tab after Quick Flows' prompt box appears", async () => {
    const fake = createFakeFlowPage({
      hasTabs: true,
      activeTab: "quick-flows",
      tabsHiddenUntilChecks: 3,
    });

    await openHome(fake.page);

    expect(fake.state.activeTab).toBe("projects");
    expect(fake.tabClicks()).toBe(1);
    expect(await listProjects(fake.page)).toHaveLength(2);
  });

  it("does not re-click Projects when the Projects tab is already selected", async () => {
    const fake = createFakeFlowPage({ hasTabs: true });
    // Simulate a future Flow where Projects starts selected on goto.
    const originalGoto = (fake.page as { goto: (url: string) => Promise<null> }).goto;
    (fake.page as { goto: (url: string) => Promise<null> }).goto = async (url: string) => {
      await originalGoto(url);
      fake.state.activeTab = "projects";
      return null;
    };

    await openHome(fake.page);

    expect(fake.state.activeTab).toBe("projects");
    expect(fake.tabClicks()).toBe(0);
    expect(await listProjects(fake.page)).toHaveLength(2);
  });

  it("remains backward-compatible with classic homes that have no tabs", async () => {
    const fake = createFakeFlowPage({ hasTabs: false });

    await openHome(fake.page);

    expect(fake.tabClicks()).toBe(0);
    expect(await isSignedIn(fake.page)).toBe(true);
    expect(await listProjects(fake.page)).toHaveLength(2);
    expect((await openProject(fake.page, "Beta")).name).toBe("Beta");
  });

  it("leaves signed-out pages alone and reports not signed in", async () => {
    const fake = createFakeFlowPage({ signedIn: false, hasTabs: false });

    await openHome(fake.page);

    expect(fake.tabClicks()).toBe(0);
    expect(await isSignedIn(fake.page)).toBe(false);
  });

  it("switches to Projects without reloading when deleteProject starts on Quick Flows", async () => {
    const fake = createFakeFlowPage({
      url: HOME_URL,
      hasTabs: true,
      activeTab: "quick-flows",
    });

    const deleted = await deleteProject(fake.page, "Alpha");

    expect(fake.gotoHistory).toHaveLength(0);
    expect(fake.tabClicks()).toBe(1);
    expect(deleted).toEqual({ id: "11111111-1111-1111-1111-111111111111", name: "Alpha" });
    expect(fake.state.projects).toEqual([
      { id: "22222222-2222-2222-2222-222222222222", name: "Beta" },
    ]);
  });

  it("does not reload or re-click Projects when deleteProject follows listProjects", async () => {
    const fake = createFakeFlowPage({
      url: HOME_URL,
      hasTabs: true,
      activeTab: "projects",
    });

    const deleted = await deleteProject(fake.page, "Beta");

    expect(fake.gotoHistory).toHaveLength(0);
    expect(fake.tabClicks()).toBe(0);
    expect(deleted.name).toBe("Beta");
  });

  it('re-selects Projects when listProjects reloads after "Error loading projects"', async () => {
    const fake = createFakeFlowPage({
      hasTabs: true,
      activeTab: "quick-flows",
      errorLoadsRemaining: 1,
    });

    await openHome(fake.page);
    const projects = await listProjects(fake.page);

    expect(fake.gotoHistory).toEqual([HOME_URL, HOME_URL]);
    expect(fake.tabClicks()).toBe(2);
    expect(projects).toHaveLength(2);
  });
});
