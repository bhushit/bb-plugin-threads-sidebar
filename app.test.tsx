// @vitest-environment jsdom
import { fireEvent } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { PluginSidebarThread } from "@get-bb/plugin-sdk/app";
import {
  loadPluginApp,
  renderSlot,
} from "@get-bb/plugin-sdk/testing/app";

function fixture(): PluginSidebarThread {
  return {
    id: "thread-1",
    projectId: "project-1",
    title: "Recreate the sidebar",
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
    createdAt: Date.now(),
    updatedAt: Date.now(),
    lastReadAt: null,
    latestAttentionAt: 0,
  };
}

async function renderSidebar(
  threads: PluginSidebarThread[],
  onNavigate = () => {},
  scrollElement = document.createElement("div"),
) {
  const app = await loadPluginApp(() => import("./app"));
  expect(app.threadLists).toHaveLength(1);
  const props = {
    activeThreadId: null,
    activeProjectId: "project-1",
    isCompactViewport: false,
    onNavigate,
    experimental_scrollElement: scrollElement,
    searchQuery: "",
    Original: () => null,
  };
  return renderSlot(
    app.threadLists[0]!,
    props,
    {
      sidebarThreads: {
        status: "ready",
        threads,
        projects: [
          { id: "project-1", name: "Project", isPersonal: false },
          { id: "project-2", name: "Storage", isPersonal: false },
        ],
      },
      providers: {
        status: "ready",
        providers: [],
      },
    },
  );
}

describe("Threads Sidebar app", () => {
  it("finds collapsed children once and restores the collapsed view on clear", async () => {
    const child = {
      ...fixture(),
      id: "child",
      title: "Review changes",
      parentThreadId: "thread-1",
    };
    const scrollElement = document.createElement("div");
    const slot = await renderSidebar([fixture(), child], undefined, scrollElement);
    const search = slot.getByRole("searchbox", { name: "Search threads" });
    expect(slot.queryByText(child.title)).toBeNull();
    fireEvent.click(slot.getByText("Today"));
    scrollElement.scrollTop = 300;
    fireEvent.change(search, { target: { value: "project" } });
    expect(scrollElement.scrollTop).toBe(0);
    expect(slot.getByRole("status").textContent).toBe("2 results");
    expect(slot.getByText(child.title)).toBeTruthy();
    fireEvent.change(search, { target: { value: "changes" } });
    expect(slot.getByRole("status").textContent).toBe("1 result");
    expect(slot.getByText(child.title)).toBeTruthy();
    fireEvent.change(search, { target: { value: "missing" } });
    expect(slot.getByRole("status").textContent).toBe("No matching threads.");
    fireEvent.click(slot.getByLabelText("Clear search"));
    expect(document.activeElement).toBe(search);
    expect(scrollElement.scrollTop).toBe(300);
    expect(slot.queryByText("Recreate the sidebar")).toBeNull();
    fireEvent.click(slot.getByText("Today"));
    expect(slot.queryByText(child.title)).toBeNull();
    slot.lifecycle.unmount();
  });

  it("clears on Escape and opens the first search result on Enter", async () => {
    const onNavigate = vi.fn();
    const slot = await renderSidebar([fixture()], onNavigate);
    const search = slot.getByRole("searchbox") as HTMLInputElement;
    fireEvent.change(search, { target: { value: "sidebar" } });
    fireEvent.keyDown(search, { key: "Escape" });
    expect(search.value).toBe("");
    fireEvent.keyDown(search, { key: "Enter" });
    expect(onNavigate).not.toHaveBeenCalled();
    fireEvent.change(search, { target: { value: "sidebar" } });
    fireEvent.keyDown(search, { key: "Enter" });
    expect(slot.inspection.sidebarActionCalls).toContainEqual({
      method: "open", threadId: "thread-1", options: { split: false },
    });
    expect(onNavigate).toHaveBeenCalledOnce();
    expect(search.value).toBe("");
    slot.lifecycle.unmount();
  });

  it("moves the search selection with the arrow keys and opens it in a split", async () => {
    const slot = await renderSidebar([
      fixture(),
      { ...fixture(), id: "second", title: "Sidebar fixes", updatedAt: 100 },
    ]);
    const search = slot.getByRole("searchbox");
    const selected = () =>
      document.getElementById(search.getAttribute("aria-activedescendant") ?? "")?.textContent;
    fireEvent.change(search, { target: { value: "sidebar" } });
    expect(selected()).toBe("Recreate the sidebar");
    fireEvent.keyDown(search, { key: "ArrowUp" });
    expect(selected()).toBe("Sidebar fixes");
    fireEvent.keyDown(search, { key: "ArrowDown" });
    expect(selected()).toBe("Recreate the sidebar");
    fireEvent.keyDown(search, { key: "ArrowDown" });
    fireEvent.keyDown(search, { key: "Enter", metaKey: true });
    expect(slot.inspection.sidebarActionCalls).toContainEqual({
      method: "open", threadId: "second", options: { split: true },
    });
    expect(selected()).toBeUndefined();
    slot.lifecycle.unmount();
  });

  it("shows the update time and starts a thread in the project being browsed", async () => {
    const item = { ...fixture(), projectId: "project-2", updatedAt: 100 };
    const onNavigate = vi.fn();
    const slot = await renderSidebar([item], onNavigate);
    const time = slot.getByTitle(/^Updated /);
    expect(time.getAttribute("datetime")).toBe(new Date(item.updatedAt).toISOString());
    fireEvent.click(slot.getByLabelText("Show threads in Storage"));
    fireEvent.click(slot.getByLabelText("New thread in Storage"));
    expect(slot.inspection.sidebarActionCalls).toEqual([{
      method: "openNewThread",
      options: { projectId: "project-2", focusPrompt: true },
    }]);
    expect(onNavigate).toHaveBeenCalledOnce();
    slot.lifecycle.unmount();
  });

  it("opens a search result once even if it appears in multiple sections", async () => {
    const onNavigate = vi.fn();
    const slot = await renderSidebar(
      [{ ...fixture(), isUnread: true, isPinned: true }],
      onNavigate,
    );
    const search = slot.getByRole("searchbox") as HTMLInputElement;
    fireEvent.change(search, { target: { value: "recreate" } });
    fireEvent.click(slot.getByText("Recreate the sidebar"));
    expect(onNavigate).toHaveBeenCalledOnce();
    expect(search.value).toBe("");
    expect(slot.getByText("Pinned")).toBeTruthy();
    expect(slot.getByText("Attention & running")).toBeTruthy();
    slot.lifecycle.unmount();
  });

  it("resumes a project or drills into its history and restores the previous search", async () => {
    const onNavigate = vi.fn();
    const scroll = document.createElement("div");
    const slot = await renderSidebar([
      fixture(),
      { ...fixture(), id: "old", projectId: "project-2", title: "Old task", updatedAt: 100 },
      { ...fixture(), id: "last", projectId: "project-2", title: "Last task", updatedAt: 200 },
    ], onNavigate, scroll);
    scroll.scrollTop = 400;
    fireEvent.click(slot.getByText("Resume by project"));
    expect(scroll.scrollTop).toBe(0);
    expect(slot.queryByText("Old task")).toBeNull();
    expect(slot.getByText("Last task")).toBeTruthy();
    const search = slot.getByRole("searchbox") as HTMLInputElement;
    fireEvent.change(search, { target: { value: "storage" } });
    fireEvent.click(slot.getByLabelText("Show threads in Storage"));
    expect(onNavigate).not.toHaveBeenCalled();
    expect(search.value).toBe("");
    expect(slot.getAllByRole("link").map((link) => link.textContent))
      .toEqual(["Last task", "Old task"]);
    fireEvent.click(slot.getByText("Back"));
    expect(search.value).toBe("storage");
    expect(slot.queryByText("Old task")).toBeNull();
    fireEvent.click(slot.getByText("Last task"));
    expect(slot.inspection.sidebarActionCalls).toContainEqual({
      method: "open", threadId: "last", options: { split: false },
    });
    expect(onNavigate).toHaveBeenCalledOnce();
    fireEvent.click(slot.getByText("Back"));
    expect(scroll.scrollTop).toBe(400);
    slot.lifecycle.unmount();
  });

  it("counts an active parent once even when its active children are expanded", async () => {
    const slot = await renderSidebar([
      { ...fixture(), indicator: "runtime" },
      { ...fixture(), id: "a", parentThreadId: "thread-1", title: "Question", hasPendingInteraction: true },
      { ...fixture(), id: "b", parentThreadId: "thread-1", title: "Worker", indicator: "runtime" },
    ]);
    const heading = slot.getByRole("button", { name: "Attention & running 1" });
    expect(slot.queryByText("Question")).toBeNull();
    fireEvent.click(slot.getByLabelText("Show 2 child threads"));
    expect(slot.getByText("Question")).toBeTruthy();
    expect(slot.getByText("Worker")).toBeTruthy();
    expect(slot.getByRole("button", { name: "Attention & running 1" })).toBe(heading);
    fireEvent.click(slot.getByLabelText("Hide 2 child threads"));
    slot.lifecycle.unmount();
  });

  it("filters by exact project from a timeline label and collapses combined activity", async () => {
    const slot = await renderSidebar([
      { ...fixture(), isUnread: true, indicator: "runtime" },
      { ...fixture(), projectId: "project-2", id: "other", title: "Project overview" },
    ]);
    const toggle = slot.getByRole("button", { name: "Attention & running 1" });
    fireEvent.click(toggle);
    fireEvent.click(slot.getByLabelText("Show threads in Project"));
    expect(slot.queryByText("Project overview")).toBeNull();
    expect(slot.getByText("Recreate the sidebar")).toBeTruthy();
    expect(slot.inspection.sidebarActionCalls).toHaveLength(0);
    fireEvent.keyDown(slot.getByRole("searchbox"), { key: "Escape" });
    expect(slot.getByText("Project overview")).toBeTruthy();
    expect(slot.getByRole("button", { name: "Attention & running 1" })
      .getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(slot.getByText("Attention & running"));
    slot.lifecycle.unmount();
  });

  it("registers the exclusive thread list and supports inline rename", async () => {
    const slot = await renderSidebar([fixture()]);
    const title = await slot.findByText("Recreate the sidebar");
    fireEvent.doubleClick(title);
    const input = await slot.findByLabelText("Thread title");
    fireEvent.change(input, { target: { value: "Polished sidebar" } });
    fireEvent.keyDown(input, { key: "Enter" });

    expect(slot.inspection.sidebarActionCalls).toContainEqual({
      method: "rename",
      threadId: "thread-1",
      title: "Polished sidebar",
    });
    slot.lifecycle.unmount();
  });
});
