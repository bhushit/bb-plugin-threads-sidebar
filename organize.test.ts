import { describe, expect, it } from "vitest";
import type {
  PluginSidebarProject,
  PluginSidebarThread,
} from "@get-bb/plugin-sdk/app";
import {
  DEFAULT_SECTION_CONFIG,
  DEFAULT_VIEW_PREFERENCES,
  organizeThreads,
  newThreadProjects,
} from "./organize";

const projects: PluginSidebarProject[] = [
  { id: "work", name: "Work", isPersonal: false },
  { id: "personal", name: "Personal", isPersonal: true },
];

function thread(
  id: string,
  overrides: Partial<PluginSidebarThread> = {},
): PluginSidebarThread {
  return {
    id,
    projectId: "work",
    title: id,
    titleFallback: null,
    parentThreadId: null,
    sectionId: null,
    originKind: null,
    originPluginId: null,
    providerId: "codex",
    hasPendingInteraction: false,
    activity: {
      workflows: 0,
      backgroundAgents: 0,
      backgroundCommands: 0,
      planMode: 0,
      goals: 0,
    },
    indicator: "none",
    indicatorLabel: null,
    isUnread: false,
    isPinned: false,
    isArchived: false,
    environment: null,
    host: null,
    createdAt: Date.UTC(2026, 7, 30, 12),
    updatedAt: Date.UTC(2026, 7, 30, 12),
    lastReadAt: null,
    latestAttentionAt: 0,
    ...overrides,
  };
}

describe("newThreadProjects", () => {
  it("puts the current project and three recent projects first, without duplicates", () => {
    const all = [...projects, ...["a", "b", "c", "d", "e"].map((id) => ({
      id, name: id, isPersonal: false,
    }))];
    const hidden = { ...thread("worker", { projectId: "e" }), isHidden: true };
    const { shortcuts, remaining } = newThreadProjects(all, [
      thread("1", { projectId: "a", updatedAt: 20 }),
      thread("2", { projectId: "b", updatedAt: 30 }),
      thread("3", { projectId: "a", updatedAt: 40 }),
      thread("4", { projectId: "c", updatedAt: 10 }),
      thread("5", { projectId: "d", updatedAt: 50, isPinned: true }),
      thread("child", { projectId: "c", parentThreadId: "4" }),
      thread("old", { projectId: "personal", isArchived: true }),
      hidden,
    ], "work");
    expect(shortcuts.map((p) => p.id)).toEqual(["work", "d", "a", "b"]);
    expect(remaining.map((p) => p.id)).toEqual(["personal", "c", "e"]);
  });
});

describe("organizeThreads", () => {
  it("keeps Attention and PR additive while Pinned stays out of the main list", () => {
    const busyUnreadPinned = thread("one", {
      isPinned: true,
      isUnread: true,
      hasPendingInteraction: true,
      activity: {
        workflows: 1,
        backgroundAgents: 0,
        backgroundCommands: 0,
        planMode: 0,
        goals: 0,
      },
    });
    const sections = organizeThreads({
      threads: [busyUnreadPinned],
      projects,
      preferences: DEFAULT_VIEW_PREFERENCES,
      config: DEFAULT_SECTION_CONFIG,
      pullRequestThreadIds: new Set(["one"]),
      now: Date.UTC(2026, 7, 30, 13),
    });
    expect(sections.map((section) => section.id)).toEqual([
      "pinned",
      "activity",
      "pull-requests",
    ]);
    expect(
      sections.map((section) => section.rows.map((row) => row.thread.id)),
    ).toEqual([["one"], ["one"], ["one"]]);
  });

  it("prioritizes pending threads in the combined activity section", () => {
    const sections = organizeThreads({
      threads: [
        thread("answer", { hasPendingInteraction: true }),
        thread("agent", {
          activity: {
            workflows: 0,
            backgroundAgents: 1,
            backgroundCommands: 0,
            planMode: 0,
            goals: 0,
          },
        }),
      ],
      projects,
      preferences: DEFAULT_VIEW_PREFERENCES,
      config: DEFAULT_SECTION_CONFIG,
      pullRequestThreadIds: new Set(),
      now: Date.UTC(2026, 7, 30, 13),
    });
    expect(sections.map(({ id }) => id)).toEqual(["activity", "today"]);
    expect(sections[0]?.rows.map((row) => row.thread.id)).toEqual(["answer", "agent"]);
    expect(sections.at(-1)?.rows.map((row) => row.thread.id)).toEqual([
      "answer",
      "agent",
    ]);
  });

  it("treats the host runtime indicator as Running without activity counters", () => {
    const sections = organizeThreads({
      threads: [thread("current", { indicator: "runtime" })],
      projects,
      preferences: DEFAULT_VIEW_PREFERENCES,
      config: DEFAULT_SECTION_CONFIG,
      pullRequestThreadIds: new Set(),
      now: Date.UTC(2026, 7, 30, 13),
    });
    expect(sections.map((section) => section.id)).toEqual([
      "activity",
      "today",
    ]);
  });

  it("lists qualifying top-level threads once, in priority order", () => {
    const options = {
      threads: [
        thread("parent"),
        thread("sibling", { parentThreadId: "parent" }),
        thread("running", { indicator: "runtime", updatedAt: 400 }),
        thread("unread", { isUnread: true, indicator: "runtime", updatedAt: 300 }),
        thread("pending", {
          hasPendingInteraction: true,
          indicator: "runtime",
          updatedAt: 200,
        }),
      ],
      projects,
      preferences: DEFAULT_VIEW_PREFERENCES,
      pullRequestThreadIds: new Set<string>(),
    };
    const activity = (config = DEFAULT_SECTION_CONFIG) =>
      organizeThreads({ ...options, config }).find((section) => section.id === "activity");
    expect(activity()?.rows.map((row) => [row.thread.id, row.depth])).toEqual([
      ["pending", 0],
      ["unread", 0],
      ["running", 0],
    ]);
    expect(activity({
      ...DEFAULT_SECTION_CONFIG,
      attentionIncludesUnread: false,
      showRunningSection: false,
    })?.rows.map((row) => row.thread.id)).toEqual(["pending"]);
    expect(activity({ ...DEFAULT_SECTION_CONFIG, showAttentionSection: false })?.title)
      .toBe("Running");
    expect(activity({
      ...DEFAULT_SECTION_CONFIG,
      showAttentionSection: false,
      showRunningSection: false,
    })).toBeUndefined();
  });

  it("excludes child-only activity even when filters hide the parent", () => {
    const options = {
      threads: [
        thread("parent"),
        thread("child", { parentThreadId: "parent", isUnread: true }),
        thread("grandchild", { parentThreadId: "child", hasPendingInteraction: true }),
        thread("other", { parentThreadId: "absent", indicator: "runtime" }),
      ],
      projects,
      config: DEFAULT_SECTION_CONFIG,
      pullRequestThreadIds: new Set<string>(),
    };
    for (const filter of ["all", "unread", "needs-you"] as const) {
      const sections = organizeThreads({
        ...options,
        preferences: { ...DEFAULT_VIEW_PREFERENCES, filter },
      });
      expect(sections.some((section) => section.id === "activity")).toBe(false);
    }
  });

  it("resumes one visible thread per project, including pins and recent children", () => {
    const hidden = { ...thread("worker", { updatedAt: 600 }), isHidden: true };
    const options = {
      threads: [
        thread("older", { updatedAt: 100 }),
        thread("latest", { parentThreadId: "older", updatedAt: 400 }),
        thread("pinned", { projectId: "personal", isPinned: true, updatedAt: 300 }),
        thread("archived", { isArchived: true, updatedAt: 500 }),
        hidden,
      ],
      projects,
      preferences: { ...DEFAULT_VIEW_PREFERENCES, sort: "name" as const },
      config: DEFAULT_SECTION_CONFIG,
      pullRequestThreadIds: new Set<string>(),
      resumeByProject: true,
    };
    const sections = organizeThreads(options);
    expect(sections).toHaveLength(1);
    expect(sections[0].rows.map((row) => [row.thread.id, row.projectName])).toEqual([
      ["latest", "Work"],
      ["pinned", "Personal"],
    ]);
    expect(organizeThreads({ ...options, searchQuery: "older" })).toEqual([]);
    const matches = organizeThreads({ ...options, searchQuery: "personal" });
    expect(matches[0].rows.map((row) => row.thread.id)).toEqual(["pinned"]);
  });

  it("keeps child threads nested under their parent", () => {
    const sections = organizeThreads({
      threads: [
        thread("parent"),
        thread("child", {
          parentThreadId: "parent",
          originKind: "fork",
        }),
      ],
      projects,
      preferences: DEFAULT_VIEW_PREFERENCES,
      config: DEFAULT_SECTION_CONFIG,
      pullRequestThreadIds: new Set(),
      now: Date.UTC(2026, 7, 30, 13),
    });
    expect(sections[0]?.rows.map(({ thread: item, depth }) => [item.id, depth]))
      .toEqual([
        ["parent", 0],
        ["child", 1],
      ]);
    expect(sections[0]?.rows[0]?.childCount).toBe(1);
  });

  it("orders Personal first when grouping by project", () => {
    const sections = organizeThreads({
      threads: [
        thread("work-thread"),
        thread("personal-thread", { projectId: "personal" }),
      ],
      projects,
      preferences: { ...DEFAULT_VIEW_PREFERENCES, grouping: "project" },
      config: DEFAULT_SECTION_CONFIG,
      pullRequestThreadIds: new Set(),
      now: Date.UTC(2026, 7, 30, 13),
    });
    expect(sections.map((section) => section.title)).toEqual([
      "Personal",
      "Work",
    ]);
  });

  it("interleaves projects in Recent and labels each thread", () => {
    const at = (hour: number) => new Date(2026, 7, 30, hour).getTime();
    const sections = organizeThreads({
      threads: [
        thread("earlier", { updatedAt: at(10) }),
        thread("latest", { updatedAt: at(12) }),
        thread("middle", { projectId: "personal", updatedAt: at(11) }),
      ],
      projects,
      preferences: DEFAULT_VIEW_PREFERENCES,
      config: DEFAULT_SECTION_CONFIG,
      pullRequestThreadIds: new Set(),
      now: at(13),
    });
    expect(sections).toHaveLength(1);
    expect(sections[0]?.rows.map((row) => [
      row.thread.id, row.projectName,
    ])).toEqual([
      ["latest", "Work"],
      ["middle", "Personal"],
      ["earlier", "Work"],
    ]);
  });

  it("uses local midnights and the selected date for Recently created", () => {
    const midnight = (daysAgo: number) => new Date(2026, 2, 10 - daysAgo).getTime();
    const sections = organizeThreads({
      threads: [0, 1, 2, 7, 8, 30, 31].map((age) =>
        thread(String(age), { createdAt: midnight(age), updatedAt: midnight(0) }),
      ),
      projects,
      preferences: { ...DEFAULT_VIEW_PREFERENCES, sort: "created" },
      config: DEFAULT_SECTION_CONFIG,
      pullRequestThreadIds: new Set(),
      now: midnight(0),
    });
    expect(sections.map(({ id, rows }) => [id, rows.map((row) => row.thread.id)]))
      .toEqual([
        ["today", ["0"]],
        ["yesterday", ["1"]],
        ["previous-7", ["2", "7"]],
        ["previous-30", ["8", "30"]],
        ["older", ["31"]],
      ]);
  });

  it("sorts names across projects within a date and keeps project labels in Activity", () => {
    const sections = organizeThreads({
      threads: [
        thread("beta", { projectId: "personal", isUnread: true }),
        thread("alpha", { isUnread: true }),
      ],
      projects,
      preferences: { ...DEFAULT_VIEW_PREFERENCES, sort: "name" },
      config: DEFAULT_SECTION_CONFIG,
      pullRequestThreadIds: new Set(),
    });
    expect(sections[0]?.rows.map((row) => row.projectName)).toEqual([
      "Work", "Personal",
    ]);
    expect(sections[1]?.rows.map((row) => row.thread.id)).toEqual(["alpha", "beta"]);
  });

  it("matches words across fields once per thread, respecting filters", () => {
    const hit = thread("thr_123", {
      title: "Fix checkout",
      host: { id: "host", name: "Mini" },
      environment: {
        id: "env", name: null, branchName: "fix/cart", workspaceDisplayKind: "other",
      },
      isPinned: true,
      isUnread: true,
      indicator: "runtime",
    });
    const sections = organizeThreads({
      threads: [
        hit,
        { ...hit, id: "thr_1234", isUnread: false },
        { ...hit, id: "thr_1235", projectId: "personal" },
        { ...hit, id: "thr_1236", title: "Fix login" },
      ],
      projects,
      preferences: { ...DEFAULT_VIEW_PREFERENCES, filter: "unread" },
      config: DEFAULT_SECTION_CONFIG,
      pullRequestThreadIds: new Set([hit.id]),
      searchQuery: "  WORK  checkout   mini cart thr_123 ",
    });
    expect(sections.map((section) => section.id)).toEqual(["results"]);
    expect(sections[0]?.rows.map((row) => row.thread.id)).toEqual([hit.id]);
  });

  it("filters archived and search views client-side", () => {
    const sections = organizeThreads({
      threads: [
        thread("active", { title: "Fix checkout" }),
        thread("archived", {
          title: "Old checkout spike",
          isArchived: true,
        }),
      ],
      projects,
      preferences: {
        ...DEFAULT_VIEW_PREFERENCES,
        showArchived: true,
      },
      config: DEFAULT_SECTION_CONFIG,
      pullRequestThreadIds: new Set(),
      searchQuery: "checkout",
      now: Date.UTC(2026, 7, 30, 13),
    });
    expect(sections.flatMap((section) => section.rows).map((row) => row.thread.id))
      .toEqual(["archived"]);
  });
});
