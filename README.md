# Threads Sidebar

A drop-in replacement for bb's scrolling sidebar thread list. It keeps bb's
New Thread button, navigation rows, and footer intact while replacing
the thread organization and row presentation.

## Behavior

- **Resume by project** opens a searchable list with one thread per project,
  ordered by last activity. Each row shows the project, latest thread title,
  and local time or date. Pinned and child threads are eligible. Hidden
  workers and archived threads are excluded. Search narrows this list to
  matching projects or latest threads.
- Click a thread title to open it. Click a project label to see that project's
  threads newest first, including pins and children. These views temporarily
  ignore the unread and needs-you filters. Back restores the previous search
  and scroll position.
- In project history, **+** opens a new thread in that project. In the main
  list, **+** shows the current project and up to three others with the most
  recent top-level activity, followed by New project and the remaining projects.
- Search threads by title, project, branch, machine name, or thread ID
  (`thr_…`). Words can match different fields in any order. Search runs
  locally on the threads bb supplies, respects the current filters, and
  lists each match once, including children hidden under collapsed parents.
  The first result is selected initially. Use ↑ and ↓ to change the selection,
  Enter to open it, or Cmd/Ctrl+Enter to open it in a split. Escape or the
  clear button restores the list.
- Recent shows one timeline across projects, with a project label under
  each title. Local date headings follow the last activity by default or
  the creation date for Recently created. Name A–Z sorts within each date
  range. Project view groups threads by project and keeps Personal first.
  The timeline shows today's local times and dates for older threads.
- Titles use one line by default. Open the **⋯** menu to read the full title
  without opening the thread. Turn on **Wrap thread titles** under the sliders
  to allow up to two lines in every view on this device.
- Special sections appear in order of Pinned, Attention & running, then
  Pull Requests. The combined section lists and counts each qualifying
  top-level thread once, based on its own status,
  putting questions first, unread threads next, and running threads last.
  Click the heading to collapse it. Plugin settings control which signals
  to include. Threads also keep their usual place in Pinned or the main list.
- Every row resolves exactly one quiet status in strict priority order:
  needs-you question mark → unread dot → working 2.5-second pulsing dot.
  Collapsed parents roll up their children's status.
- Filters include Unread only, Needs you only, and Archived threads.
- In Recent and Project views, child threads stay nested behind a fork-count
  badge. Search and project history show matching children directly.
- Rows support bb's keyboard shortcut DOM contract and drag-to-split gesture.
- Double-click a title to rename; Enter saves and Escape cancels. The row menu
  also exposes rename, pin, read state, archive, and bb's confirmed delete flow.
- Agent marks come from bb's live provider directory. The resolved status is
  rendered as a corner badge when agent icons are enabled.
- Pull requests are discovered through bb's lazy per-row lookup and displayed
  as linked badges.

View preferences, collapsed sections, and expanded parents are stored in the
browser's local storage. Plugin-wide section and auto-title preferences live
in bb's plugin settings.

## Automatic titles

After the second user message, the backend generates and applies one concise
title. It uses a hidden Codex GPT-5.6 Luna worker at low reasoning by default,
then stops and archives that worker. It does not periodically re-title the
thread.

Automatic titles can be disabled in plugin settings. The title model is also
configurable there using `provider:model` syntax. Use **Rename with AI** in a
thread row's three-dot menu to generate a fresh title on demand; manual inline
rename remains available as **Rename**.

## Development

```bash
npm install
npm test
bb plugin build
bb plugin install . --yes
```

After edits:

```bash
bb plugin reload threads-sidebar
```

Choose **Threads Sidebar** under **Settings → Appearance → Sidebar** if bb's
default list or another replacement is currently pinned.
