import type {
  PluginSidebarProject,
  PluginSidebarThread,
} from "@get-bb/plugin-sdk/app";

export type Grouping = "recent" | "project";
export type Sort = "activity" | "created" | "name";
export type Filter = "all" | "unread" | "needs-you";
export type PullRequestView = "smart" | "all" | "hidden";

export interface ViewPreferences {
  grouping: Grouping;
  sort: Sort;
  filter: Filter;
  pullRequests: PullRequestView;
  projectId: string;
  showArchived: boolean;
  wrapTitles: boolean;
}

export interface SectionConfig {
  showPinnedSection: boolean;
  showAttentionSection: boolean;
  attentionIncludesUnread: boolean;
  showPrSection: boolean;
  showRunningSection: boolean;
}

export interface OrganizedRow {
  thread: PluginSidebarThread;
  depth: number;
  childCount: number;
  projectName?: string;
}

export interface OrganizedSection {
  id: string;
  title: string;
  showCount?: boolean;
  rows: OrganizedRow[];
}

export const DEFAULT_VIEW_PREFERENCES: ViewPreferences = {
  grouping: "recent",
  sort: "activity",
  filter: "all",
  pullRequests: "smart",
  projectId: "all",
  showArchived: false,
  wrapTitles: false,
};

export const DEFAULT_SECTION_CONFIG: SectionConfig = {
  showPinnedSection: true,
  showAttentionSection: true,
  attentionIncludesUnread: true,
  showPrSection: true,
  showRunningSection: true,
};

export function isRunning(thread: PluginSidebarThread): boolean {
  return (
    Object.values(thread.activity).some((count) => count > 0) ||
    [
      "background-agent",
      "background-command",
      "goal",
      "plan-mode",
      "runtime",
      "workflow",
      "working-draft",
    ].includes(thread.indicator)
  );
}

function titleOf(thread: PluginSidebarThread): string {
  return thread.title ?? thread.titleFallback ?? "Untitled thread";
}

function sorter(sort: Sort) {
  return (a: PluginSidebarThread, b: PluginSidebarThread): number => {
    if (sort === "name") return titleOf(a).localeCompare(titleOf(b));
    if (sort === "created") return b.createdAt - a.createdAt;
    return b.updatedAt - a.updatedAt;
  };
}

/** Keep the current project handy, then offer up to three recently active ones. */
export function newThreadProjects(
  projects: readonly PluginSidebarProject[],
  threads: readonly PluginSidebarThread[],
  activeProjectId: string | null,
) {
  const updated = new Map<string, number>();
  for (const thread of threads) {
    if (thread.parentThreadId || thread.isArchived || ("isHidden" in thread && thread.isHidden))
      continue;
    updated.set(thread.projectId, Math.max(updated.get(thread.projectId) ?? 0, thread.updatedAt));
  }
  const current = projects.filter((project) => project.id === activeProjectId);
  const recent = projects
    .filter((project) => project.id !== activeProjectId && updated.has(project.id))
    .sort((a, b) => updated.get(b.id)! - updated.get(a.id)! || a.name.localeCompare(b.name))
    .slice(0, 3);
  const shortcuts = [...current, ...recent];
  const remaining = projects
    .filter((project) => !shortcuts.includes(project))
    .sort((a, b) =>
      Number(b.isPersonal) - Number(a.isPersonal) || a.name.localeCompare(b.name),
    );
  return { shortcuts, remaining };
}

function flattenTree(
  roots: PluginSidebarThread[],
  children: Map<string, PluginSidebarThread[]>,
  sort: Sort,
): OrganizedRow[] {
  const compare = sorter(sort);
  const rows: OrganizedRow[] = [];
  const visit = (thread: PluginSidebarThread, depth: number) => {
    const directChildren = [...(children.get(thread.id) ?? [])].sort(compare);
    rows.push({ thread, depth, childCount: directChildren.length });
    for (const child of directChildren) visit(child, depth + 1);
  };
  for (const root of [...roots].sort(compare)) visit(root, 0);
  return rows;
}

function projectSections(
  roots: PluginSidebarThread[],
  children: Map<string, PluginSidebarThread[]>,
  projects: readonly PluginSidebarProject[],
  sort: Sort,
): OrganizedSection[] {
  const grouped = new Map<string, PluginSidebarThread[]>();
  for (const root of roots) {
    const group = grouped.get(root.projectId) ?? [];
    group.push(root);
    grouped.set(root.projectId, group);
  }

  const compare = sorter(sort);
  return projects
    .filter((project) => grouped.has(project.id))
    .map((project) => ({
      project,
      rows: flattenTree(grouped.get(project.id)!, children, sort),
    }))
    .sort((a, b) => {
      const personal = Number(b.project.isPersonal) - Number(a.project.isPersonal);
      if (personal) return personal;
      const byName = a.project.name.localeCompare(b.project.name);
      if (sort === "name") return byName;
      return compare(a.rows[0].thread, b.rows[0].thread) || byName;
    })
    .map(({ project, rows }) => ({
      id: `project:${project.id}`,
      title: project.name,
      rows,
    }));
}

function recencyBuckets(now: number) {
  const today = new Date(now);
  const midnight = (daysAgo: number) =>
    new Date(today.getFullYear(), today.getMonth(), today.getDate() - daysAgo).getTime();
  return [
    { id: "today", title: "Today", since: midnight(0) },
    { id: "yesterday", title: "Yesterday", since: midnight(1) },
    { id: "previous-7", title: "Previous 7 days", since: midnight(7) },
    { id: "previous-30", title: "Previous 30 days", since: midnight(30) },
    { id: "older", title: "Older", since: -Infinity },
  ];
}

export function organizeThreads({
  threads,
  projects,
  preferences,
  config,
  pullRequestThreadIds,
  resumeByProject = false,
  searchQuery = "",
  now = Date.now(),
}: {
  threads: readonly PluginSidebarThread[];
  projects: readonly PluginSidebarProject[];
  preferences: ViewPreferences;
  config: SectionConfig;
  pullRequestThreadIds: ReadonlySet<string>;
  resumeByProject?: boolean;
  searchQuery?: string;
  now?: number;
}): OrganizedSection[] {
  const projectById = new Map(projects.map((project) => [project.id, project]));
  const terms = searchQuery.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
  const visible = threads.filter((thread) => {
    if ("isHidden" in thread && thread.isHidden) return false;
    if (preferences.showArchived !== thread.isArchived) return false;
    if (preferences.projectId !== "all" && thread.projectId !== preferences.projectId)
      return false;
    if (preferences.filter === "unread" && !thread.isUnread) return false;
    if (preferences.filter === "needs-you" && !thread.hasPendingInteraction)
      return false;
    return true;
  });
  const matches = (thread: PluginSidebarThread) => {
    const haystack = [
      titleOf(thread),
      projectById.get(thread.projectId)?.name,
      thread.environment?.branchName,
      thread.host?.name,
    ].filter(Boolean).join(" ").toLocaleLowerCase();
    return terms.every((term) =>
      haystack.includes(term) ||
      (term.startsWith("thr_") && thread.id.toLocaleLowerCase().includes(term)),
    );
  };
  const flatRow = (thread: PluginSidebarThread): OrganizedRow => ({
    thread,
    depth: 0,
    childCount: 0,
    projectName: preferences.projectId === "all"
      ? projectById.get(thread.projectId)?.name
      : undefined,
  });

  // Select the latest before searching so a title match can never silently
  // substitute an older conversation in the resume list.
  if (resumeByProject || preferences.projectId !== "all" || terms.length) {
    let candidates = visible;
    if (resumeByProject) {
      const latest = new Map<string, PluginSidebarThread>();
      for (const thread of visible) {
        const previous = latest.get(thread.projectId);
        if (!previous || thread.updatedAt > previous.updatedAt) {
          latest.set(thread.projectId, thread);
        }
      }
      candidates = [...latest.values()];
    }
    const sort = resumeByProject || preferences.projectId !== "all"
      ? "activity"
      : preferences.sort;
    const rows = (terms.length ? candidates.filter(matches) : candidates)
      .sort(sorter(sort))
      .map(flatRow);
    return rows.length ? [{ id: "results", title: "Results", rows }] : [];
  }

  const byId = new Map(visible.map((thread) => [thread.id, thread]));
  const roots = visible.filter(
    (thread) => !thread.parentThreadId || !byId.has(thread.parentThreadId),
  );
  const children = new Map<string, PluginSidebarThread[]>();
  for (const thread of visible) {
    if (!thread.parentThreadId || !byId.has(thread.parentThreadId)) continue;
    const siblings = children.get(thread.parentThreadId) ?? [];
    siblings.push(thread);
    children.set(thread.parentThreadId, siblings);
  }

  const sections: OrganizedSection[] = [];
  const addTree = (id: string, title: string, selected: PluginSidebarThread[]) => {
    if (!selected.length) return;
    const rows = flattenTree(selected, children, preferences.sort);
    for (const row of rows) {
      row.projectName = projectById.get(row.thread.projectId)?.name;
    }
    sections.push({ id, title, rows });
  };
  if (config.showPinnedSection) {
    addTree("pinned", "Pinned", roots.filter((root) => root.isPinned));
  }

  // Use the actual parent link: filtering can promote children to display roots.
  const pending: PluginSidebarThread[] = [];
  const unread: PluginSidebarThread[] = [];
  const running: PluginSidebarThread[] = [];
  for (const thread of visible) {
    if (thread.parentThreadId) continue;
    if (config.showAttentionSection && thread.hasPendingInteraction) {
      pending.push(thread);
    } else if (config.showAttentionSection && config.attentionIncludesUnread && thread.isUnread) {
      unread.push(thread);
    } else if (config.showRunningSection && isRunning(thread)) {
      running.push(thread);
    }
  }
  const activeRows = [pending, unread, running].flatMap((group) =>
    group.sort(sorter(preferences.sort)).map(flatRow),
  );
  if (activeRows.length) {
    sections.push({
      id: "activity",
      title: config.showAttentionSection && config.showRunningSection
        ? "Attention & running"
        : config.showAttentionSection ? "Attention" : "Running",
      showCount: true,
      rows: activeRows,
    });
  }
  if (config.showPrSection && pullRequestThreadIds.size) {
    const hasPr = (thread: PluginSidebarThread): boolean =>
      pullRequestThreadIds.has(thread.id) || !!children.get(thread.id)?.some(hasPr);
    addTree("pull-requests", "Pull Requests", roots.filter(hasPr));
  }

  const remaining = roots.filter((root) => !config.showPinnedSection || !root.isPinned);
  if (preferences.grouping === "project") {
    sections.push(...projectSections(remaining, children, projects, preferences.sort));
  } else {
    // Sort across projects within each date range. Keep forks with their root.
    let before = Infinity;
    for (const { id, title, since } of recencyBuckets(now)) {
      const bucket = remaining.filter((root) => {
        const date = preferences.sort === "created" ? root.createdAt : root.updatedAt;
        return date >= since && date < before;
      });
      before = since;
      addTree(id, title, bucket);
    }
  }
  return sections;
}
