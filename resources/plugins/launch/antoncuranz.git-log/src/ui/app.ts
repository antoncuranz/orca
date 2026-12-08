import { MAX_SELECTION } from '../shared/protocol.ts'
import type { ActionRequest, ActionResult, BranchRef, CommitRow, FileChange, LogFilter, RefsResult, RepoInfo, RepoResult, RewriteKind, WorkspaceChoice } from '../shared/protocol.ts'
import { api, copyText, errorMessage, orca } from './api.ts'
import { renderBranches } from './branches.ts'
import { renderDetails, renderMany, renderPlaceholder } from './details.ts'
import { openDiff, type DiffMode } from './diff.ts'
import { askDirtyCheckout, askName, askPatch, askPush, askRebasePlan, askReset, busy, confirm, editMessage, pushedWarning } from './dialogs.ts'
import { append, h, icon } from './dom.ts'
import { bindEditorFont } from './editor-font.ts'
import { createFilterBar } from './filters.ts'
import { reachableFrom, refLabels, relativeDate, fullDate, shortHash } from './format.ts'
import { computeGraph, graphSvg, ROW_HEIGHT, type GraphRow } from './graph.ts'
import { showMenu, type MenuEntry } from './menu.ts'
import { readFileTree, readLogView, writeLogView, type FileTreeState, type SavedLogView } from './log-view-storage.ts'

const MODE = document.body.dataset.mode === 'editor' ? 'editor' : 'panel'
const PREFS_KEY = `git-log.prefs.${MODE}`

interface Prefs {
  branches: boolean
  regex: boolean
  matchCase: boolean
  branchesWidth: number
  detailsWidth: number
  detailsHeight: number
  collapsed: string[]
  /** Workspace picked by the user, keyed by the ids of the same-named workspaces it was picked among. */
  picked: Record<string, string>
  diffMode?: DiffMode
  diffWholeFile?: boolean
}

const prefs: Prefs = {
  branches: MODE === 'editor',
  regex: false,
  matchCase: false,
  branchesWidth: 220,
  detailsWidth: 340,
  detailsHeight: 220,
  collapsed: ['tags'],
  picked: {},
  ...(() => {
    try {
      return JSON.parse(localStorage.getItem(PREFS_KEY) ?? '{}')
    } catch {
      return {}
    }
  })()
}
const savePrefs = () => localStorage.setItem(PREFS_KEY, JSON.stringify(prefs))

// ---------- State ----------

let repo: RepoInfo | null = null
let refs: RefsResult | null = null
let rows: CommitRow[] = []
let graph: GraphRow[] = []
let reachable = new Set<string>()
/** First-parent chain from HEAD within the loaded rows, newest first. */
let mainline: CommitRow[] = []
let indexByHash = new Map<string, number>()
let hasMore = false
let loading = false
let loadToken = 0
let loadError: string | null = null
let choices: WorkspaceChoice[] = []
/** Workspace named by the editor tab's document, whose repo has no focused workspace id. */
let docWorkspaceId: string | null = null
/** The log opens on the current branch; Show all lists every branch. */
const DEFAULT_BRANCHES = ['HEAD']
let filter: LogFilter = { branches: DEFAULT_BRANCHES }
/** Select HEAD's commit once the log of a newly opened repository loads. */
let selectHead = false
let viewKey: string | null = null
let fileTree: FileTreeState | null = null
const selected = new Set<string>()
let anchor = -1
let cursor = -1
const collapsed = new Set(prefs.collapsed)

const isFiltered = () =>
  Boolean(filter.text?.trim() || filter.users?.length || filter.since || filter.until || filter.paths?.length)

// ---------- Layout ----------

const app = document.getElementById('app')!

const searchInput = h('input', { placeholder: 'Text or hash', spellcheck: false, 'aria-label': 'Filter by text or hash' }) as HTMLInputElement
const regexToggle = h('button', { class: `toggle${prefs.regex ? ' on' : ''}`, title: 'Regex' }, '.*')
const caseToggle = h('button', { class: `toggle${prefs.matchCase ? ' on' : ''}`, title: 'Match case' }, 'Cc')
const treeToggle = h('button', { class: 'tool', title: 'Show branches' }, icon('sidebarLeft'))
const refreshButton = h('button', { class: 'tool', title: 'Refresh' }, icon('refresh'))

const filterBar = createFilterBar({
  get filter() {
    return filter
  },
  get refs() {
    return refs
  },
  apply: (change) => applyFilter(change)
})

const toolbar = h(
  'div',
  { class: 'toolbar' },
  treeToggle,
  h('label', { class: 'search' }, icon('search'), searchInput, regexToggle, caseToggle),
  ...filterBar.elements,
  h('div', { class: 'spacer' }),
  refreshButton
)

const bannerText = h('div', { class: 'text' })
const bannerActions = h('div', { style: 'display:flex;gap:12px' })
const banner = h(
  'div',
  { class: 'banner', role: 'status' },
  bannerText,
  bannerActions,
  h('button', { class: 'tool', title: 'Dismiss', onclick: () => hideBanner() }, icon('close'))
)

const treeSearch = h('input', { class: 'field tree-search', placeholder: 'Search branches', spellcheck: false }) as HTMLInputElement
const tree = h('div', { class: 'tree', role: 'tree' })
const treeShowing = h('div', { class: 'tree-showing' })
const branchesPane = h('aside', { class: 'pane branches' }, treeSearch, treeShowing, tree)
const branchesSplit = h('div', { class: 'splitter' })

const header = h(
  'div',
  { class: 'header columns' },
  h('div', { class: 'subject' }, 'Subject'),
  h('div', { class: 'author' }, 'Author'),
  h('div', { class: 'date' }, 'Date'),
  h('div', { class: 'hash' }, 'Hash')
)
const sizer = h('div', { class: 'sizer' })
const viewport = h('div', { class: 'viewport', tabindex: 0, role: 'grid', 'aria-multiselectable': 'true' }, sizer)
const empty = h('div', { class: 'empty' })
const logPane = h('section', { class: 'pane log' }, header, viewport, empty)
const detailsSplit = h('div', { class: 'splitter details-split' })
const detailsPane = h('aside', { class: 'pane details' })
const center = h('div', { class: 'main center' }, logPane, detailsSplit, detailsPane)

app.append(toolbar, banner, h('div', { class: 'main' }, branchesPane, branchesSplit, center))

function applyLayout(): void {
  branchesPane.style.display = branchesSplit.style.display = prefs.branches ? '' : 'none'
  treeToggle.classList.toggle('on', prefs.branches)
  app.style.setProperty('--branches-w', `${prefs.branchesWidth}px`)
  app.style.setProperty('--details-w', `${prefs.detailsWidth}px`)
  app.style.setProperty('--details-h', `${prefs.detailsHeight}px`)
}

/** Below this width of the log and details area (the branch pane excluded), details move under the log. */
const DETAILS_BESIDE_MIN_WIDTH = 768

const layoutObserver = new ResizeObserver(() => {
  app.classList.toggle('narrow', center.clientWidth < DETAILS_BESIDE_MIN_WIDTH)
  renderRows()
})
layoutObserver.observe(app)
layoutObserver.observe(center)

function dragSplitter(splitter: HTMLElement, onMove: (dx: number, dy: number, start: Prefs) => void): void {
  splitter.addEventListener('mousedown', (event) => {
    event.preventDefault()
    const start = { ...prefs }
    const move = (e: MouseEvent) => {
      onMove(e.clientX - event.clientX, e.clientY - event.clientY, start)
      applyLayout()
    }
    const up = () => {
      removeEventListener('mousemove', move)
      removeEventListener('mouseup', up)
      savePrefs()
    }
    addEventListener('mousemove', move)
    addEventListener('mouseup', up)
  })
}

const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v))
dragSplitter(branchesSplit, (dx, _dy, start) => (prefs.branchesWidth = clamp(start.branchesWidth + dx, 120, 600)))
dragSplitter(detailsSplit, (dx, dy, start) => {
  if (app.classList.contains('narrow')) prefs.detailsHeight = clamp(start.detailsHeight - dy, 80, innerHeight - 120)
  else prefs.detailsWidth = clamp(start.detailsWidth - dx, 200, 900)
})

// ---------- Banner ----------

let bannerTimer: ReturnType<typeof setTimeout> | undefined

function showBanner(text: string, kind: 'success' | 'error' | 'info', actions: { label: string; run: () => void }[] = [], sticky = false): void {
  clearTimeout(bannerTimer)
  banner.className = `banner show ${kind}`
  bannerText.textContent = text
  bannerActions.replaceChildren(
    ...actions.map((a) =>
      h(
        'button',
        {
          class: 'link',
          onclick: () => {
            hideBanner()
            a.run()
          }
        },
        a.label
      )
    )
  )
  if (!sticky && kind !== 'error') bannerTimer = setTimeout(hideBanner, actions.length ? 15_000 : 6_000)
}

function hideBanner(): void {
  clearTimeout(bannerTimer)
  banner.className = 'banner'
  if (repo?.operation) showOperationBanner()
}

function showOperationBanner(): void {
  if (!repo?.operation) return
  showBanner(
    `A ${repo.operation} is in progress in this repository. History rewrites are disabled until it is finished or aborted.`,
    'info',
    [],
    true
  )
}

// ---------- Rows ----------

function recompute(): void {
  indexByHash = new Map(rows.map((row, i) => [row.hash, i]))
  graph = computeGraph(rows, isFiltered())
  reachable = reachableFrom(repo?.head.hash ?? null, rows)
  mainline = []
  for (let i = indexByHash.get(repo?.head.hash ?? ''); i !== undefined; i = indexByHash.get(rows[i].parents[0] ?? '')) {
    mainline.push(rows[i])
  }
}

/** Why the selection can't be rewritten by a rebase from HEAD (mirrors the worker's checks), if it can't. */
function rewriteBlocker(hashes: string[], fixupParent: boolean): string | undefined {
  if (isFiltered()) return undefined
  const position = new Map(mainline.map((row, i) => [row.hash, i]))
  let oldest = -1
  for (const hash of hashes) {
    const i = position.get(hash)
    if (i === undefined) {
      return reachable.has(hash)
        ? 'Commits of merged branches cannot be rewritten (not on the first-parent history of HEAD)'
        : 'Only commits of the current branch can be rewritten'
    }
    oldest = Math.max(oldest, i)
  }
  if (fixupParent) oldest++
  const merge = mainline.slice(0, oldest + 1).find((row) => row.parents.length > 1)
  if (merge) return `History between HEAD and the selection contains the merge commit ${shortHash(merge.hash)}`
  return undefined
}

function renderEmpty(): void {
  let text = ''
  let retry = false
  if (!repo) text = loadError ?? 'Loading…'
  else if (loadError) {
    text = loadError
    retry = true
  } else if (!rows.length) text = loading ? 'Loading…' : isFiltered() || filter.branches?.length ? 'No commits match the filters.' : 'No commits yet.'
  empty.style.display = text ? '' : 'none'
  if (!repo && choices.length) {
    empty.replaceChildren(
      h('div', {}, text),
      h(
        'div',
        { class: 'choices' },
        ...choices.map((choice) =>
          h(
            'button',
            { class: 'choice', title: choice.path, onclick: () => pick(choice) },
            h('span', { class: 'choice-path' }, choice.path),
            choice.branch ? h('span', { class: 'choice-branch' }, choice.branch) : ''
          )
        )
      )
    )
    return
  }
  empty.replaceChildren(text, retry ? h('button', { class: 'btn', onclick: () => void refreshAll() }, 'Retry') : '')
}

const choiceKey = (list: WorkspaceChoice[]) => list.map((c) => c.id).sort().join('|')

function pick(choice: WorkspaceChoice): void {
  prefs.picked[choiceKey(choices)] = choice.id
  savePrefs()
  void start()
}

function rowElement(index: number): HTMLElement {
  const commit = rows[index]
  const isHead = commit.hash === repo?.head.hash
  const dim = !isFiltered() && reachable.size > 0 && !reachable.has(commit.hash)
  const labels = refLabels(commit.refs, repo?.head.branch ?? null)
  const subject = h('div', { class: 'cell subject' })
  subject.innerHTML = graphSvg(graph[index], { head: isHead, dim, merge: commit.parents.length > 1 })
  subject.append(h('span', { class: 'text' }, commit.subject))
  if (labels.length) {
    subject.append(
      h(
        'span',
        { class: 'refs' },
        ...labels.map((label) =>
          h(
            'span',
            { class: `ref ${label.kind}${label.current ? ' current' : ''}`, title: label.refs.join(', ') },
            icon(label.kind === 'tag' ? 'tag' : label.current ? 'star' : 'branch'),
            h('span', null, label.text)
          )
        )
      )
    )
  }
  const committerDiffers = commit.committer !== commit.author
  return h(
    'div',
    {
      class: `row columns${selected.has(commit.hash) ? ' selected' : ''}${dim ? ' dim' : ''}${isHead ? ' head' : ''}`,
      style: `top:${index * ROW_HEIGHT}px`,
      dataset: { index: String(index) },
      role: 'row',
      'aria-selected': String(selected.has(commit.hash))
    },
    subject,
    h(
      'div',
      {
        class: `cell author${refs?.me && commit.author === refs.me ? ' me' : ''}`,
        title: `${commit.author} <${commit.email}>${committerDiffers ? `\nCommitted by ${commit.committer}` : ''}`
      },
      commit.author + (committerDiffers ? '*' : '')
    ),
    h('div', { class: 'cell date', title: fullDate(commit.authorTime) }, relativeDate(commit.authorTime)),
    h('div', { class: 'cell hash mono', title: commit.hash }, shortHash(commit.hash))
  )
}

let renderQueued = false
function renderRows(): void {
  if (renderQueued) return
  renderQueued = true
  requestAnimationFrame(() => {
    renderQueued = false
    const top = viewport.scrollTop
    const height = viewport.clientHeight || 600
    const first = Math.max(0, Math.floor(top / ROW_HEIGHT) - 10)
    const last = Math.min(rows.length, Math.ceil((top + height) / ROW_HEIGHT) + 10)
    sizer.style.height = `${(rows.length + (hasMore ? 1 : 0)) * ROW_HEIGHT}px`
    const children: HTMLElement[] = []
    for (let i = first; i < last; i++) children.push(rowElement(i))
    if (hasMore && last >= rows.length) {
      children.push(h('div', { class: 'loading-more', style: `top:${rows.length * ROW_HEIGHT}px` }, h('div', { class: 'spin' })))
    }
    if (sizer.childNodes.length !== children.length || children.some((child, i) => !child.isEqualNode(sizer.childNodes[i]))) {
      sizer.replaceChildren(...children)
    }
    renderEmpty()
    if (hasMore && !loading && !loadError && last >= rows.length - 40) void loadMore()
  })
}

viewport.addEventListener('scroll', renderRows, { passive: true })

// ---------- Loading ----------

async function reloadLog(keepCount = false, restore?: SavedLogView): Promise<void> {
  if (!repo) return
  const token = ++loadToken
  const root = repo.root
  const logFilter = filter
  const savedView = restore ?? (keepCount && !rows.length && viewKey ? readLogView(viewKey) : undefined)
  const previousDepth = savedView?.depth ?? (keepCount ? rows.length : 0)
  loading = true
  loadError = null
  if (!keepCount) {
    finishCommitDrag(false)
    rows = []
    recompute()
  }
  renderRows()
  if (keepCount && dragStart) await dragStart.finished
  if (token !== loadToken) return

  const limit = keepCount && rows.length > 300 ? Math.min(rows.length, 2000) : undefined
  let nextRows: CommitRow[] = []
  let nextHasMore = false
  let error: string | null = null
  try {
    let page = await api.page(root, logFilter, 0, limit)
    if (token !== loadToken) return
    const commits = [...page.commits]
    const missing = new Set(restore?.hashes ?? (keepCount ? selected : []))
    commits.forEach(({ hash }) => missing.delete(hash))
    const restoreLimit = previousDepth + page.commits.length
    while (missing.size && page.hasMore && commits.length < restoreLimit) {
      page = await api.page(root, logFilter, commits.length)
      if (token !== loadToken) return
      if (!page.commits.length) break
      for (const commit of page.commits) {
        commits.push(commit)
        missing.delete(commit.hash)
      }
    }
    nextRows = commits
    nextHasMore = page.hasMore && page.commits.length > 0
  } catch (failure) {
    error = errorMessage(failure)
  }

  if (token !== loadToken) return
  if (keepCount && dragStart) {
    // The drag began during the read. Reload with the range selected at release.
    await dragStart.finished
    if (token === loadToken) await reloadLog(keepCount, restore)
    return
  }
  rows = nextRows
  hasMore = nextHasMore
  loadError = error
  loading = false
  recompute()
  if (error !== null) {
    renderRows()
    clearTimeout(detailsTimer)
    ++detailsToken
    showDetailsPlaceholder('')
    return
  }
  const previousSelection = selected.size
  for (const hash of selected) if (!indexByHash.has(hash)) selected.delete(hash)
  if (selectHead || (restore && previousSelection > 0 && !selected.size)) {
    selectHead = false
    const head = indexByHash.get(repo.head.hash ?? '')
    if (head !== undefined && !selected.size) {
      selected.add(rows[head].hash)
      anchor = head
    }
  }
  cursor = rows.findIndex(({ hash }) => selected.has(hash))
  if (savedView || anchor >= rows.length) anchor = cursor
  if (savedView && cursor >= 0) {
    sizer.style.height = `${rows.length * ROW_HEIGHT}px`
    ensureVisible(cursor)
  }
  saveLogView()
  renderRows()
  updateDetails()
}

async function loadMore(): Promise<void> {
  if (!repo || loading || !hasMore) return
  const token = loadToken
  loading = true
  try {
    const page = await api.page(repo.root, filter, rows.length)
    if (token !== loadToken) return
    const known = new Set(rows.map((r) => r.hash))
    rows = rows.concat(page.commits.filter((c) => !known.has(c.hash)))
    hasMore = page.hasMore && page.commits.length > 0
  } catch (error) {
    if (token !== loadToken) return
    hasMore = false
    showBanner(`Could not load more commits: ${errorMessage(error)}`, 'error')
  } finally {
    if (token === loadToken) loading = false
  }
  recompute()
  renderRows()
}

async function loadRefs(): Promise<void> {
  if (!repo) return
  try {
    refs = await api.refs(repo.root)
    repo.head = refs.head
  } catch (error) {
    refs = null
    showBanner(`Could not read branches: ${errorMessage(error)}`, 'error')
  }
  renderTree()
  filterBar.update()
}

let refreshing: Promise<void> | null = null
async function refreshAll(): Promise<void> {
  if (refreshing) return refreshing
  refreshing = (async () => {
    if (!repo) return start()
    const root = repo.root
    const result = await api.resolve(root).catch((error) => ({ ok: false as const, reason: errorMessage(error) }))
    if (repo?.root !== root) return
    if (!result.ok) {
      loadError = result.reason
      renderEmpty()
      return
    }
    const wasOperation = repo.operation
    repo = { ...result.repo, workspaceId: repo.workspaceId }
    if (repo.operation) showOperationBanner()
    else if (wasOperation) hideBanner()
    await Promise.all([loadRefs(), reloadLog(true)])
  })().finally(() => (refreshing = null))
  return refreshing
}

let changeTimer: ReturnType<typeof setTimeout> | undefined
const scheduleRefresh = (delay = 200) => {
  clearTimeout(changeTimer)
  changeTimer = setTimeout(() => void refreshAll(), delay)
}

function setRepo(next: RepoInfo): void {
  const key = JSON.stringify([MODE, next.workspaceId ?? docWorkspaceId, next.root])
  const same = repo !== null && viewKey === key
  repo = next
  viewKey = key
  loadError = null
  let restore: SavedLogView | undefined
  if (!same) {
    restore = readLogView(key)
    fileTree = readFileTree(MODE, next.root, key, restore?.hashes[0])
    selected.clear()
    restore?.hashes.forEach((hash) => selected.add(hash))
    clearTimeout(detailsTimer)
    ++detailsToken
    showDetailsPlaceholder('')
    anchor = cursor = -1
    selectHead = !restore
    filter = { ...(restore?.filter ?? { branches: DEFAULT_BRANCHES }), regex: prefs.regex, matchCase: prefs.matchCase }
    clearTimeout(searchTimer)
    searchInput.value = filter.text ?? ''
    filterBar.update()
    viewport.scrollTop = 0
    document.title = `Git Log: ${next.name}`
    void api.watch(next.root).catch(() => undefined)
  }
  if (next.operation) showOperationBanner()
  void loadRefs()
  void reloadLog(same, restore)
}

async function start(): Promise<void> {
  let root: string | undefined
  if (MODE === 'editor') {
    try {
      const doc = await orca.document!.get()
      const content = JSON.parse(doc.content.text ?? '{}')
      root = content.root
      docWorkspaceId = typeof content.workspaceId === 'string' ? content.workspaceId : null
    } catch {
      root = undefined
    }
  }
  try {
    let result: RepoResult = await api.resolve(root)
    if (!result.ok && result.choices?.length) {
      const saved = prefs.picked[choiceKey(result.choices)]
      if (saved && result.choices.some((c) => c.id === saved)) result = await api.resolve(undefined, saved)
    }
    choices = !result.ok ? (result.choices ?? []) : []
    if (result.ok) setRepo(result.repo)
    else {
      repo = null
      viewKey = null
      fileTree = null
      ++loadToken
      finishCommitDrag(false)
      rows = []
      refs = null
      loadError = result.reason
      recompute()
      renderTree()
      renderRows()
      updateDetails()
    }
  } catch (error) {
    loadError = errorMessage(error)
    renderEmpty()
  }
}

// ---------- Filters ----------

function applyFilter(change: Partial<LogFilter>): void {
  filter = { ...filter, ...change }
  for (const key of Object.keys(filter) as (keyof LogFilter)[]) {
    const value = filter[key]
    if (value === undefined || value === '' || (Array.isArray(value) && !value.length)) delete filter[key]
  }
  filterBar.update()
  renderTree()
  saveLogView()
  void reloadLog()
}

let searchTimer: ReturnType<typeof setTimeout> | undefined
searchInput.addEventListener('input', () => {
  clearTimeout(searchTimer)
  searchTimer = setTimeout(() => applyFilter({ text: searchInput.value.trim() }), 300)
})
searchInput.addEventListener('keydown', (event) => {
  if (event.key === 'Enter') {
    clearTimeout(searchTimer)
    applyFilter({ text: searchInput.value.trim() })
  } else if (event.key === 'Escape' && searchInput.value) {
    searchInput.value = ''
    applyFilter({ text: '' })
  } else if (event.key === 'ArrowDown') {
    event.preventDefault()
    viewport.focus()
    if (!selected.size && rows.length) selectOnly(0)
  }
})
const toggleOption = (button: HTMLElement, key: 'regex' | 'matchCase') => {
  prefs[key] = !prefs[key]
  button.classList.toggle('on', prefs[key])
  savePrefs()
  applyFilter({ [key]: prefs[key] || undefined })
}
regexToggle.addEventListener('click', () => toggleOption(regexToggle, 'regex'))
caseToggle.addEventListener('click', () => toggleOption(caseToggle, 'matchCase'))
if (prefs.regex) filter.regex = true
if (prefs.matchCase) filter.matchCase = true

// ---------- Branches tree ----------

function renderTree(): void {
  const shown = filter.branches ?? []
  treeShowing.replaceChildren(
    ...(shown.length
      ? [
          icon('filter'),
          h(
            'span',
            { class: 'label', title: shown.join('\n') },
            'Showing ',
            h('strong', null, shown.map((full) => full.replace(/^refs\/(heads|remotes|tags)\//, '')).join(', '))
          ),
          h('button', { class: 'link', onclick: () => applyFilter({ branches: [] }) }, 'Show all')
        ]
      : [h('span', { class: 'label' }, 'All branches'), h('span', { class: 'hint' }, 'Click a branch to show only it')])
  )
  treeShowing.classList.toggle('on', shown.length > 0)
  renderBranches(
    tree,
    {
      refs,
      filtered: shown,
      collapsed,
      onCollapse: () => {
        prefs.collapsed = [...collapsed]
        savePrefs()
        renderTree()
      },
      select: (hash) => void jumpTo(hash),
      toggleFilter: (full, additive) => {
        const next = additive
          ? shown.includes(full)
            ? shown.filter((b) => b !== full)
            : [...shown, full]
          : shown.length === 1 && shown[0] === full
            ? []
            : [full]
        applyFilter({ branches: next })
      },
      menu: (event, ref) => branchMenu(event, ref),
      remotesMenu: (event) => remotesMenu(event)
    },
    treeSearch.value
  )
}
treeSearch.addEventListener('input', renderTree)

function branchMenu(event: MouseEvent, ref: BranchRef & { kind: 'local' | 'remote' | 'tag' | 'head' }): void {
  const current = ref.kind === 'local' && ref.name === repo?.head.branch
  const localName = ref.kind === 'remote' ? ref.name.slice(ref.name.indexOf('/') + 1) : ref.name
  const branch = ref.kind === 'local' || ref.kind === 'remote'
  const onBranch = repo?.head.branch ?? null
  const operation = refs?.operation ?? repo?.operation ?? null
  const intoHint = operation ? `A ${operation} is in progress` : !onBranch ? 'HEAD is detached' : `It is the current branch`
  const intoOff = Boolean(operation) || !onBranch || current
  const entries: MenuEntry[] = [
    ref.kind === 'local'
      ? { label: 'Checkout', icon: 'checkout', disabled: current, hint: 'Already checked out', run: () => void checkout(ref.name) }
      : ref.kind === 'remote'
        ? {
            label: `Checkout as '${localName}'`,
            icon: 'checkout',
            disabled: Boolean(refs?.locals.some((l) => l.name === localName)),
            hint: `A local branch ${localName} already exists`,
            run: () => void checkout(localName)
          }
        : { label: 'Checkout Revision', icon: 'checkout', disabled: ref.kind === 'head', run: () => void checkout(ref.hash) },
    { label: `New Branch from '${ref.name}'…`, icon: 'branch', run: () => void newBranch(ref.hash) }
  ]
  if (current || ref.kind === 'head') {
    entries.push('separator', {
      label: onBranch ? `Push '${onBranch}'…` : 'Push…',
      icon: 'push',
      disabled: !onBranch,
      hint: 'HEAD is detached: check out a branch to push it',
      run: () => void pushBranch()
    })
  }
  if (branch) {
    entries.push(
      'separator',
      {
        label: `Merge '${ref.name}' into '${onBranch ?? 'HEAD'}'`,
        icon: 'merge',
        disabled: intoOff,
        hint: intoHint,
        run: () => void mergeInto(ref.full, ref.name)
      },
      {
        label: `Rebase '${onBranch ?? 'HEAD'}' onto '${ref.name}'`,
        icon: 'rebase',
        disabled: intoOff,
        hint: intoHint,
        run: () => void rebaseOnto(ref.full, ref.name)
      }
    )
  }
  if (ref.kind === 'local') {
    entries.push(
      'separator',
      { label: 'Rename…', icon: 'edit', run: () => void renameBranch(ref.name) },
      { label: 'Delete', icon: 'trash', disabled: current, hint: 'The current branch cannot be deleted', run: () => void deleteBranch(ref.name) }
    )
  }
  entries.push(
    'separator',
    { icon: 'search', label: filter.branches?.includes(ref.full) ? 'Show All Branches' : `Show Only '${ref.name}'`, run: () => applyFilter({ branches: filter.branches?.includes(ref.full) ? [] : [ref.full] }) },
    { label: 'Copy Name', icon: 'copy', run: () => copyText(ref.name) }
  )
  showMenu(event.clientX, event.clientY, entries)
}

function remotesMenu(event: MouseEvent): void {
  showMenu(event.clientX, event.clientY, [{ label: 'Fetch All Remotes', icon: 'fetch', run: () => void fetchAll() }])
}

/** Checks out `target`, asking first what to do with uncommitted changes. */
async function checkout(target: string): Promise<void> {
  if (!repo) return
  const label = /^[0-9a-f]{40}$/.test(target) ? shortHash(target) : target
  let stash = false
  try {
    const { files } = await api.dirty(repo.root)
    if (files.length) {
      const choice = await askDirtyCheckout(label, files)
      if (!choice) return
      stash = choice === 'stash'
    }
  } catch {
    // Let git decide: it refuses a checkout that would lose changes.
  }
  await act({ kind: 'checkout', target, ...(stash ? { stash } : {}) }, `Checking out ${label}…`)
}

async function mergeInto(full: string, name: string): Promise<void> {
  if (await confirm('Merge', `Merge ${name} into ${repo?.head.branch}? A conflict aborts the merge and leaves the branch as it is.`, 'Merge')) {
    await act({ kind: 'merge', ref: full }, `Merging ${name}…`)
  }
}

async function rebaseOnto(full: string, name: string): Promise<void> {
  const text = `Rebase ${repo?.head.branch} onto ${name}? Its own commits are replayed on top of ${name}; a conflict aborts the rebase. Rewriting pushed commits requires a force push.`
  if (await confirm('Rebase', text, 'Rebase')) await act({ kind: 'rebaseOnto', ref: full }, `Rebasing onto ${name}…`)
}

async function renameBranch(name: string): Promise<void> {
  const answer = await askName(`Rename '${name}'`, 'New branch name', 'Rename')
  if (answer && answer.name !== name) await act({ kind: 'renameBranch', name, newName: answer.name }, 'Renaming…')
}

async function deleteBranch(name: string): Promise<void> {
  if (!(await confirm('Delete Branch', `Delete the local branch ${name}?`, 'Delete', true))) return
  const result = await act({ kind: 'deleteBranch', name }, `Deleting ${name}…`, true)
  if (!result?.needsForce) return
  const text = `${name} is not fully merged: its commits that are in no other branch will be lost (git can still recover them for a while from the reflog). Delete it anyway?`
  if (await confirm('Branch Not Merged', text, 'Force Delete', true)) await act({ kind: 'deleteBranch', name, force: true }, `Deleting ${name}…`)
}

async function fetchAll(): Promise<void> {
  await act({ kind: 'fetch' }, 'Fetching…')
}

async function pushBranch(): Promise<void> {
  if (!repo) return
  const root = repo.root
  const done = busy('Checking what to push…')
  let first
  try {
    first = await api.pushCheck(root)
  } catch (error) {
    first = { ok: false as const, reason: errorMessage(error) }
  } finally {
    done()
  }
  if (!first.ok) return showBanner(first.reason, 'error')
  const choice = await askPush(first, (remote, remoteBranch) => api.pushCheck(root, remote, remoteBranch))
  if (!choice) return
  const { plan, force } = choice
  await act(
    {
      kind: 'push',
      branch: plan.branch,
      hash: plan.hash,
      remote: plan.remote,
      remoteBranch: plan.remoteBranch,
      setUpstream: plan.publish,
      ...(force ? { force, ...(plan.remoteHash ? { expect: plan.remoteHash } : {}) } : {})
    },
    force ? 'Force pushing…' : 'Pushing…'
  )
}

// ---------- Selection ----------

function selectedHashes(): string[] {
  return [...selected].sort((a, b) => (indexByHash.get(a) ?? 0) - (indexByHash.get(b) ?? 0))
}

function ensureVisible(index: number): void {
  const top = index * ROW_HEIGHT
  if (top < viewport.scrollTop) viewport.scrollTop = top
  else if (top + ROW_HEIGHT > viewport.scrollTop + viewport.clientHeight) viewport.scrollTop = top + ROW_HEIGHT - viewport.clientHeight
}

function saveLogView(): void {
  if (viewKey) writeLogView(viewKey, { hashes: selectedHashes(), filter, depth: rows.length })
}

function paintSelection(): void {
  for (const row of sizer.querySelectorAll<HTMLElement>('.row')) {
    const hash = rows[Number(row.dataset.index)]?.hash
    const active = hash !== undefined && selected.has(hash)
    row.classList.toggle('selected', active)
    row.setAttribute('aria-selected', String(active))
  }
}

function selectionChanged(): void {
  paintSelection()
  saveLogView()
  updateDetails()
}

function selectOnly(index: number): void {
  if (index < 0 || index >= rows.length) return
  selected.clear()
  selected.add(rows[index].hash)
  anchor = cursor = index
  ensureVisible(index)
  selectionChanged()
}

function selectRange(to: number, additive: boolean, drag = false): void {
  if (to < 0 || to >= rows.length) return
  if (anchor < 0) anchor = to
  if (!additive) selected.clear()
  for (let i = Math.min(anchor, to); i <= Math.max(anchor, to); i++) selected.add(rows[i].hash)
  cursor = to
  if (drag) paintSelection()
  else {
    ensureVisible(to)
    selectionChanged()
  }
}

async function jumpTo(hash: string): Promise<void> {
  const token = loadToken
  let index = indexByHash.get(hash)
  while (index === undefined && (hasMore || loading) && rows.length < 10_000) {
    // A load already in flight makes loadMore() return at once: wait for it instead of spinning.
    if (loading) await new Promise((resolve) => setTimeout(resolve, 50))
    else {
      const before = rows.length
      await loadMore()
      if (rows.length === before && !loading) break
    }
    // The log was reloaded (a filter, a refresh, a double-click on a branch): this jump is stale.
    if (token !== loadToken) return
    index = indexByHash.get(hash)
  }
  if (index === undefined) {
    showBanner(isFiltered() || filter.branches?.length ? 'That commit is hidden by the current filters.' : 'That commit is not in the log.', 'info')
    return
  }
  selectOnly(index)
  viewport.scrollTop = Math.max(0, index * ROW_HEIGHT - viewport.clientHeight / 3)
  viewport.focus({ preventScroll: true })
}

function commitRowIndex(event: MouseEvent): number {
  const row = (event.target as Element).closest<HTMLElement>('.row')
  return row ? Number(row.dataset.index) : -1
}

let dragStart: { pointerId: number; index: number; y: number; finished: Promise<void>; finish(): void } | undefined
let didDrag = false

function finishCommitDrag(commitSelection: boolean): void {
  const drag = dragStart
  if (!drag) return
  dragStart = undefined
  if (viewport.hasPointerCapture(drag.pointerId)) viewport.releasePointerCapture(drag.pointerId)
  drag.finish()
  if (commitSelection && didDrag) selectionChanged()
}

viewport.addEventListener('pointerdown', (event) => {
  const index = commitRowIndex(event)
  finishCommitDrag(false)
  didDrag = false
  if (!rows[index]) return
  viewport.focus({ preventScroll: true })
  if (event.button === 2) {
    if (!selected.has(rows[index].hash)) selectOnly(index)
  } else if (event.button === 0 && event.pointerType === 'mouse' && !event.shiftKey && !event.ctrlKey && !event.metaKey) {
    let finish = () => {}
    const finished = new Promise<void>((resolve) => { finish = resolve })
    dragStart = { pointerId: event.pointerId, index, y: event.clientY, finished, finish }
  }
})

viewport.addEventListener('pointermove', (event) => {
  if (!dragStart || dragStart.pointerId !== event.pointerId || event.buttons !== 1) return
  const rect = viewport.getBoundingClientRect()
  const y = clamp(event.clientY - rect.top, 0, viewport.clientHeight - 1)
  const to = clamp(Math.floor((viewport.scrollTop + y) / ROW_HEIGHT), 0, rows.length - 1)
  if (!didDrag) {
    if (to === dragStart.index || Math.abs(event.clientY - dragStart.y) < 5) return
    viewport.setPointerCapture(event.pointerId)
    anchor = dragStart.index
    cursor = -1
    didDrag = true
  }
  if (to !== cursor) selectRange(to, false, true)
})

const finishDrag = (event: PointerEvent) => {
  if (dragStart?.pointerId === event.pointerId) finishCommitDrag(true)
}
addEventListener('pointerup', finishDrag)
addEventListener('pointercancel', finishDrag)
viewport.addEventListener('lostpointercapture', finishDrag)
addEventListener('blur', () => finishCommitDrag(true))

viewport.addEventListener('click', (event) => {
  if (didDrag) return
  const index = commitRowIndex(event)
  const commit = rows[index]
  if (!commit) return
  if (event.shiftKey) selectRange(index, event.ctrlKey || event.metaKey)
  else if (event.ctrlKey || event.metaKey) {
    if (selected.has(commit.hash)) selected.delete(commit.hash)
    else selected.add(commit.hash)
    anchor = cursor = index
    selectionChanged()
  } else if (event.detail <= 1 || !selected.has(commit.hash)) {
    selectOnly(index)
  }
})

viewport.addEventListener('dblclick', (event) => {
  if (didDrag || event.shiftKey || event.ctrlKey || event.metaKey) return
  const index = commitRowIndex(event)
  const commit = rows[index]
  if (commit) {
    if (selected.size !== 1 || !selected.has(commit.hash)) selectOnly(index)
    showCommitDiff(commit, true)
  }
})

viewport.addEventListener('contextmenu', (event) => {
  event.preventDefault()
  if ((event.target as HTMLElement).closest('.row') && selected.size) commitMenu(event.clientX, event.clientY)
})

viewport.addEventListener('keydown', (event) => {
  const mod = event.ctrlKey || event.metaKey
  const page = Math.max(1, Math.floor(viewport.clientHeight / ROW_HEIGHT) - 1)
  const move = (to: number) => {
    to = clamp(to, 0, rows.length - 1)
    if (event.shiftKey) selectRange(to, mod)
    else selectOnly(to)
  }
  switch (event.key) {
    case 'ArrowDown':
      move(cursor + 1)
      break
    case 'ArrowUp':
      move(cursor < 0 ? 0 : cursor - 1)
      break
    case 'PageDown':
      move(cursor + page)
      break
    case 'PageUp':
      move(cursor - page)
      break
    case 'Home':
      move(0)
      break
    case 'End':
      move(rows.length - 1)
      break
    case 'Enter': {
      const commit = rows[indexByHash.get(selectedHashes()[0]) ?? -1]
      if (selected.size !== 1 || !commit) return
      showCommitDiff(commit, false)
      break
    }
    case 'a':
    case 'A':
      if (!mod) return
      rows.forEach((r) => selected.add(r.hash))
      anchor = 0
      cursor = rows.length - 1
      selectionChanged()
      break
    case 'c':
    case 'C':
      if (!mod || !selected.size) return
      copyHashes()
      break
    case 'F10':
      if (!event.shiftKey) return
    // falls through
    case 'ContextMenu': {
      if (!selected.size) return
      const rect = viewport.getBoundingClientRect()
      commitMenu(rect.left + 40, rect.top + Math.max(0, (cursor + 1) * ROW_HEIGHT - viewport.scrollTop))
      break
    }
    case 'Escape':
      if (!selected.size) return
      selected.clear()
      selectionChanged()
      break
    default:
      return
  }
  event.preventDefault()
})

function copyHashes(): void {
  const hashes = selectedHashes()
  if (copyText(hashes.join(' '))) showBanner(`Copied ${hashes.length === 1 ? shortHash(hashes[0]) : `${hashes.length} hashes`}.`, 'success')
}

// ---------- Details ----------

let diffOpen = Promise.resolve()
let diffOpenId = 0

function enqueueDiff(preview: boolean, run: () => Promise<void>): void {
  const id = ++diffOpenId
  const key = viewKey
  diffOpen = diffOpen.then(async () => {
    if (key !== viewKey || (preview && id !== diffOpenId)) return
    try {
      await run()
    } catch (error) {
      if (key === viewKey && id === diffOpenId) showBanner(errorMessage(error), 'error')
    }
  })
}

function showCommitDiff(commit: CommitRow, preview: boolean): void {
  if (!repo) return
  const workspaceId = repo.workspaceId ?? docWorkspaceId
  const root = repo.root
  enqueueDiff(preview, async () => {
    await api.openCommitTab({ root, workspaceId: workspaceId ?? undefined, hash: commit.hash, subject: commit.subject, preview })
  })
}

function showDiff(root: string, hash: string, files: FileChange[], index: number, preview: boolean): void {
  const workspaceId = repo?.workspaceId ?? docWorkspaceId
  enqueueDiff(preview, () => openFileDiff(root, hash, files, index, workspaceId, preview))
}

/** Opens the file's changes in their own editor tab; falls back to the in-frame viewer. */
async function openFileDiff(
  root: string,
  hash: string,
  files: FileChange[],
  index: number,
  workspaceId: string | null,
  preview: boolean
): Promise<void> {
  if (selected.size > MAX_SELECTION) return
  try {
    const result = await api.openDiffTab({ root, hash, files, index, preview, ...(workspaceId ? { workspaceId } : {}) })
    if (result.ok) return
  } catch {
    // Fall through to the in-frame viewer.
  }
  if (repo?.root !== root || selected.size > MAX_SELECTION) return
  openDiff({
    root,
    hash,
    files,
    index,
    mode: prefs.diffMode,
    wholeFile: prefs.diffWholeFile,
    onPrefs: (mode, wholeFile) => {
      prefs.diffMode = mode
      prefs.diffWholeFile = wholeFile
      savePrefs()
    }
  })
}

let detailsTimer: ReturnType<typeof setTimeout> | undefined
let detailsToken = 0
let detailsSnapshot: string | undefined

function showDetailsWhenChanged(data: unknown[], render: () => void): void {
  const snapshot = JSON.stringify(data)
  if (snapshot === detailsSnapshot) return
  render()
  detailsSnapshot = snapshot
}

function showDetailsPlaceholder(message: string): void {
  showDetailsWhenChanged(['placeholder', message], () => renderPlaceholder(detailsPane, message))
}

function updateDetails(): void {
  clearTimeout(detailsTimer)
  const token = ++detailsToken
  const hashes = selectedHashes()
  const folders = fileTree
  if (!repo || !folders || !hashes.length) {
    showDetailsPlaceholder(repo ? 'Select a commit to see its details.' : '')
    return
  }
  const root = repo.root
  const key = viewKey
  if (hashes.length > 1) {
    const commits = hashes.map((hash) => rows[indexByHash.get(hash)!]).filter(Boolean)
    const host = {
      folders,
      select: (hash: string) => void jumpTo(hash),
      openDiff: (files: FileChange[], index: number, preview: boolean) => showDiff(root, hashes[0], files, index, preview)
    }
    const showMany = (files: FileChange[] | string) =>
      showDetailsWhenChanged([key, 'selection', commits, files], () => renderMany(detailsPane, commits, files, host))
    if (hashes.length > MAX_SELECTION) {
      showMany(`Select at most ${MAX_SELECTION} commits to see the files they changed.`)
      return
    }
    // The previous tree stays until the new one replaces it, so the two can be compared.
    detailsTimer = setTimeout(async () => {
      let files: FileChange[] | string
      try {
        files = (await api.selectionFiles(root, hashes)).files
      } catch (error) {
        files = errorMessage(error)
      }
      if (token === detailsToken) showMany(files)
    }, 150)
    return
  }
  detailsTimer = setTimeout(async () => {
    try {
      const details = await api.details(root, hashes[0])
      if (token === detailsToken) {
        showDetailsWhenChanged([key, 'commit', details], () => renderDetails(detailsPane, details, {
          select: (hash) => void jumpTo(hash),
          openDiff: (index, preview) => showDiff(root, details.hash, details.files, index, preview),
          folders
        }))
      }
    } catch (error) {
      if (token === detailsToken) showDetailsPlaceholder(errorMessage(error))
    }
  }, 80)
}

// ---------- Actions ----------

const UNDOABLE = new Set<ActionRequest['kind']>(['cherryPick', 'revert', 'reset', 'squash', 'fixup', 'drop', 'reword', 'rebase'])

async function act(action: ActionRequest, progress: string, quietNeedsForce = false): Promise<ActionResult | null> {
  if (!repo) return null
  const root = repo.root
  const done = busy(progress)
  let result: ActionResult
  try {
    result = await api.run(root, action)
  } catch (error) {
    result = { ok: false, message: errorMessage(error) }
  } finally {
    done()
  }
  if (result.ok) {
    const previous = result.previousHead
    const undo = previous && UNDOABLE.has(action.kind)
      ? [{ label: 'Undo', run: () => void act({ kind: 'reset', hash: previous, mode: 'keep' }, 'Undoing…').then((r) => r?.ok && showBanner(`Restored HEAD to ${shortHash(previous)}.`, 'success')) }]
      : []
    showBanner(result.message, 'success', undo)
    // A renamed or deleted branch can't stay in the branch filter: the log would fail to load.
    if ((action.kind === 'deleteBranch' || action.kind === 'renameBranch') && filter.branches?.includes(`refs/heads/${action.name}`)) {
      filter = { ...filter, branches: filter.branches.filter((b) => b !== `refs/heads/${action.name}`) }
      filterBar.update()
    }
  } else if (!(quietNeedsForce && result.needsForce)) showBanner(result.message, 'error')
  await refreshAll()
  return result
}

async function checked(kind: RewriteKind, hashes: string[]) {
  if (!repo) return null
  const done = busy('Checking…')
  try {
    const check = await api.check(repo.root, kind, hashes)
    if (!check.ok) {
      showBanner(check.reason, 'error')
      return null
    }
    return check
  } catch (error) {
    showBanner(errorMessage(error), 'error')
    return null
  } finally {
    done()
  }
}

const confirmPushed = (pushed: string[], what: string) =>
  pushed.length ? confirm('Commits Already Pushed', pushedWarning(pushed), what, true) : Promise.resolve(true)

async function squash(hashes: string[]): Promise<void> {
  const check = await checked('squash', hashes)
  if (!check) return
  const chosen = new Set(hashes)
  const combined = check.commits.filter((c) => chosen.has(c.hash)).map((c) => c.message).join('\n\n')
  const message = await editMessage('Squash Commits', combined, 'Squash', check.pushed.length ? pushedWarning(check.pushed) : null)
  if (message) await act({ kind: 'squash', hashes, message }, `Squashing ${hashes.length} commits…`)
}

async function fixup(hashes: string[]): Promise<void> {
  const check = await checked('fixup', hashes)
  if (check && (await confirmPushed(check.pushed, 'Fixup'))) await act({ kind: 'fixup', hashes }, 'Fixing up…')
}

async function drop(hashes: string[]): Promise<void> {
  const check = await checked('drop', hashes)
  if (check && (await confirmPushed(check.pushed, 'Drop'))) await act({ kind: 'drop', hashes }, `Dropping ${hashes.length} commit${hashes.length > 1 ? 's' : ''}…`)
}

async function reword(hash: string): Promise<void> {
  const check = await checked('reword', [hash])
  if (!check) return
  const current = check.commits.find((c) => c.hash === hash)?.message ?? ''
  const message = await editMessage('Edit Commit Message', current, 'OK', check.pushed.length ? pushedWarning(check.pushed) : null)
  if (message && message !== current) await act({ kind: 'reword', hash, message }, 'Updating message…')
}

async function rebaseFrom(hash: string): Promise<void> {
  const check = await checked('rebase', [hash])
  if (!check) return
  const plan = await askRebasePlan(check.commits, check.pushed)
  if (plan) await act({ kind: 'rebase', plan }, 'Rebasing…')
}

async function undoCommit(hash: string): Promise<void> {
  const check = await checked('undo', [hash])
  if (check && (await confirmPushed(check.pushed, 'Undo Commit'))) await act({ kind: 'undo', hash }, 'Undoing commit…')
}

async function newBranch(hash: string): Promise<void> {
  const answer = await askName('Create New Branch', 'Branch name', 'Create', { label: 'Checkout branch', checked: true })
  if (answer) await act({ kind: 'branch', hash, name: answer.name, checkout: answer.checked }, 'Creating branch…')
}

async function newTag(hash: string): Promise<void> {
  const answer = await askName(`Create Tag on ${shortHash(hash)}`, 'Tag name', 'Create')
  if (answer) await act({ kind: 'tag', hash, name: answer.name }, 'Creating tag…')
}

async function reset(hash: string): Promise<void> {
  const mode = await askReset(repo?.head.branch ?? null, hash)
  if (!mode) return
  if (mode === 'hard' && !(await confirm('Hard Reset', 'Uncommitted changes will be lost. Continue?', 'Reset', true))) return
  await act({ kind: 'reset', hash, mode }, 'Resetting…')
}

async function createPatch(hashes: string[]): Promise<void> {
  if (!repo) return
  const root = repo.root
  const done = busy('Creating patch…')
  let preview
  try {
    preview = await api.patch(root, hashes)
  } catch (error) {
    preview = { ok: false as const, reason: errorMessage(error) }
  } finally {
    done()
  }
  if (!preview.ok) return showBanner(preview.reason, 'error')
  const choice = await askPatch(hashes.length, preview.size, preview.name, Boolean(preview.text))
  if (!choice) return
  if (choice.action === 'copy') {
    if (copyText(preview.text!)) showBanner(`Copied the patch of ${hashes.length === 1 ? shortHash(hashes[0]) : `${hashes.length} commits`}.`, 'success')
    else showBanner('Could not copy to the clipboard.', 'error')
    return
  }
  try {
    let saved = await api.patch(root, hashes, choice.path)
    if (!saved.ok && saved.exists) {
      if (!(await confirm('File Already Exists', `${saved.reason} Overwrite it?`, 'Overwrite', true))) return
      saved = await api.patch(root, hashes, choice.path, true)
    }
    if (!saved.ok) return showBanner(saved.reason, 'error')
    const path = saved.path!
    showBanner(`Patch saved to ${path}.`, 'success', [{ label: 'Copy Path', run: () => void copyText(path) }])
  } catch (error) {
    showBanner(errorMessage(error), 'error')
  }
}

function commitMenu(x: number, y: number): void {
  if (!repo) return
  const hashes = selectedHashes()
  const commits = hashes.map((hash) => rows[indexByHash.get(hash)!])
  const n = hashes.length
  const single = n === 1 ? commits[0] : null
  const merges = commits.some((c) => c.parents.length > 1)
  const operation = repo.operation
  const rewriteHint = operation ? `A ${operation} is in progress` : rewriteBlocker(hashes, false)
  const rewriteOff = Boolean(rewriteHint)
  const fixupHint = operation ? rewriteHint : rewriteBlocker(hashes, n === 1)
  const plural = n > 1 ? 's' : ''

  const entries: MenuEntry[] = [
    { label: `Copy Revision Number${plural}`, icon: 'copy', shortcut: 'Ctrl+C', run: copyHashes },
    {
      label: 'Cherry-Pick',
      icon: 'cherry',
      disabled: Boolean(operation) || (!isFiltered() && hashes.some((hash) => reachable.has(hash))) || merges,
      hint: operation ? `A ${operation} is in progress` : merges ? 'Merge commits cannot be cherry-picked here' : 'Already in the current branch',
      run: () => void act({ kind: 'cherryPick', hashes }, 'Cherry-picking…')
    },
    {
      label: 'Create Patch…',
      icon: 'patch',
      disabled: merges,
      hint: 'Merge commits cannot be exported as a patch',
      run: () => void createPatch(hashes)
    },
    'separator',
    { label: 'Checkout Revision', icon: 'checkout', disabled: !single, hint: 'Select one commit', run: () => void checkout(single!.hash) }
  ]
  if (single) {
    for (const label of refLabels(single.refs, repo.head.branch)) {
      if (label.kind === 'local' && !label.current) {
        const name = label.refs[0]
        entries.push({ label: `Checkout '${name}'`, run: () => void checkout(name) })
      } else if (label.kind === 'remote') {
        const name = label.text.slice(label.text.indexOf('/') + 1)
        if (!refs?.locals.some((l) => l.name === name)) {
          entries.push({ label: `Checkout '${label.text}' as '${name}'`, run: () => void checkout(name) })
        }
      }
    }
  }
  entries.push(
    'separator',
    {
      label: 'Reset Current Branch to Here…',
      icon: 'reset',
      disabled: !single || Boolean(operation),
      hint: operation ? `A ${operation} is in progress` : 'Select one commit',
      run: () => void reset(single!.hash)
    },
    {
      label: `Revert Commit${plural}`,
      icon: 'revert',
      disabled: Boolean(operation) || merges,
      hint: operation ? `A ${operation} is in progress` : 'Merge commits cannot be reverted here',
      run: () => void act({ kind: 'revert', hashes }, 'Reverting…')
    },
    {
      label: 'Undo Commit…',
      icon: 'undo',
      disabled: !single || single.hash !== repo.head.hash || Boolean(operation),
      hint: 'Only the latest commit can be undone',
      run: () => void undoCommit(single!.hash)
    },
    'separator',
    { label: 'Edit Commit Message…', icon: 'edit', disabled: !single || rewriteOff, hint: rewriteHint ?? 'Select one commit', run: () => void reword(single!.hash) },
    { label: n > 1 ? 'Fixup Commits' : 'Fixup into Previous', icon: 'fixup', disabled: Boolean(fixupHint), hint: fixupHint, run: () => void fixup(hashes) },
    { label: 'Squash Commits…', icon: 'squash', disabled: n < 2 || rewriteOff, hint: rewriteHint ?? 'Select at least two commits', run: () => void squash(hashes) },
    { label: `Drop Commit${plural}`, icon: 'drop', disabled: rewriteOff, hint: rewriteHint, run: () => void drop(hashes) },
    {
      label: 'Interactively Rebase from Here…',
      icon: 'rebase',
      disabled: !single || rewriteOff,
      hint: rewriteHint ?? 'Select one commit',
      run: () => void rebaseFrom(single!.hash)
    },
    'separator',
    { label: 'New Branch…', icon: 'branch', disabled: !single, hint: 'Select one commit', run: () => void newBranch(single!.hash) },
    { label: 'New Tag…', icon: 'tag', disabled: !single, hint: 'Select one commit', run: () => void newTag(single!.hash) }
  )
  showMenu(x, y, entries, viewport)
}

// ---------- Toolbar & host events ----------

treeToggle.addEventListener('click', () => {
  prefs.branches = !prefs.branches
  savePrefs()
  applyLayout()
})
refreshButton.addEventListener('click', () => void refreshAll())

orca.plugin.on('repo.changed', ({ root }: { root: string }) => {
  if (root === repo?.root) scheduleRefresh()
})

if (MODE === 'panel') {
  // The first event is the current context (already handled by start()); later ones mean focus moved.
  let lastContext: string | null = null
  orca.on('workspace.changed', ({ context }: { context: { workspaceId?: string; branch: string; displayName: string } | null }) => {
    const key = context ? `${context.workspaceId ?? context.displayName}\n${context.branch}` : ''
    const first = lastContext === null
    if (key === lastContext) return
    lastContext = key
    if (!first) void start()
  })
}

let lastFocusRefresh = 0
addEventListener('focus', () => {
  if (Date.now() - lastFocusRefresh < 3000) return
  lastFocusRefresh = Date.now()
  if (repo && !loading) scheduleRefresh(50)
})

bindEditorFont()
applyLayout()
renderEmpty()
void start()
