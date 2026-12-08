// Commit graph lanes: a line keeps its lane; merges and forks draw diagonals between the node and
// neighbouring lanes. Lanes never shift sideways, so a line passing through a row is one vertical
// segment. Colors follow branches, not lanes, as in JetBrains IDEs: see `branchColors`.

export interface GraphInput {
  hash: string
  parents: string[]
  /** Full ref names decorating the commit; they name the branch that owns its first-parent line. */
  refs?: string[]
}

export interface Segment {
  lane: number
  color: number
}

export interface GraphRow {
  lane: number
  color: number
  /** Lanes passing straight through the row. */
  through: Segment[]
  /** Lanes ending at the node, from the top edge (the node's children). */
  incoming: Segment[]
  /** Lanes leaving the node towards the bottom edge (its parents). */
  outgoing: Segment[]
  /** Number of lanes used by this row. */
  width: number
}

export const COLORS = 8

const TRUNK = /^(main|master|trunk)$/
const REMOTE_PREFIX = /^refs\/remotes\/[^/]+\//

/** Lower ranks claim their history first: trunk, then local branches, remote branches, tags. */
function refRank(ref: string): { rank: number; name: string } {
  if (ref === 'HEAD') return { rank: 2, name: ref }
  if (ref.startsWith('refs/heads/')) {
    const name = ref.slice(11)
    return { rank: TRUNK.test(name) ? 0 : 2, name }
  }
  if (REMOTE_PREFIX.test(ref)) {
    const name = ref.replace(REMOTE_PREFIX, '')
    return { rank: TRUNK.test(name) ? 1 : 3, name }
  }
  return { rank: 4, name: ref.replace(/^refs\/tags\//, '') }
}

function hashColor(key: string): number {
  let hash = 2166136261
  for (let i = 0; i < key.length; i++) hash = Math.imul(hash ^ key.charCodeAt(i), 16777619)
  return (hash >>> 0) % COLORS
}

/**
 * Splits the history into branches the way JetBrains IDEs do: each branch tip, in `refRank` order,
 * claims its unclaimed first-parent line, and every merged side line becomes a branch of its own.
 * A branch's color comes from its name (or tip), so it stays stable while paging; it differs from
 * the branch it forks from and the branch it was merged into.
 */
function branchColors(rows: GraphInput[]): { owner: Int32Array; colors: number[] } {
  const indexByHash = new Map(rows.map((row, i) => [row.hash, i]))
  const owner = new Int32Array(rows.length).fill(-1)
  const colors: number[] = []
  const claim = (start: number, key: string, mergedInto: number) => {
    const id = colors.length
    const line: number[] = []
    let i: number | undefined = start
    while (i !== undefined && owner[i] < 0) {
      owner[i] = id
      line.push(i)
      i = indexByHash.get(rows[i].parents[0] ?? '')
    }
    const avoid = new Set<number>()
    if (mergedInto >= 0) avoid.add(colors[mergedInto])
    if (i !== undefined) avoid.add(colors[owner[i]])
    let color = TRUNK.test(key) ? 0 : hashColor(key)
    while (avoid.has(color) && avoid.size < COLORS) color = (color + 1) % COLORS
    colors.push(color)
    // Deepest merges first, as a depth-first walk from the tip would reach them.
    for (let k = line.length - 1; k >= 0; k--) {
      for (const parent of rows[line[k]].parents.slice(1)) {
        const j = indexByHash.get(parent)
        if (j !== undefined && owner[j] < 0) claim(j, rows[j].hash, id)
      }
    }
  }
  const tips = rows
    .map((row, i) => ({ i, ...(row.refs ?? []).map(refRank).sort((a, b) => a.rank - b.rank || a.name.localeCompare(b.name))[0] }))
    .filter((tip): tip is { i: number; rank: number; name: string } => tip.name !== undefined)
    .sort((a, b) => a.rank - b.rank || a.name.localeCompare(b.name) || a.i - b.i)
  for (const tip of tips) if (owner[tip.i] < 0) claim(tip.i, tip.name, -1)
  rows.forEach((row, i) => owner[i] < 0 && claim(i, row.hash, -1))
  return { owner, colors }
}

export function computeGraph(rows: GraphInput[], linear = false): GraphRow[] {
  if (linear) {
    return rows.map((_, i) => ({
      lane: 0,
      color: 0,
      through: [],
      incoming: i > 0 ? [{ lane: 0, color: 0 }] : [],
      outgoing: i < rows.length - 1 ? [{ lane: 0, color: 0 }] : [],
      width: 1
    }))
  }
  const { owner, colors } = branchColors(rows)
  const indexByHash = new Map(rows.map((row, i) => [row.hash, i]))
  // An edge between two branches takes the color of the one claimed later: the side branch.
  const edgeColor = (child: number, parent: string) => {
    const j = indexByHash.get(parent)
    return colors[j === undefined ? owner[child] : Math.max(owner[child], owner[j])]
  }
  const lanes: (string | null)[] = []
  const laneColors: number[] = []
  const free = (avoid = -1) => {
    const index = lanes.findIndex((lane, i) => lane === null && i !== avoid)
    return index < 0 ? Math.max(lanes.length, avoid + 1) : index
  }
  const out: GraphRow[] = []
  rows.forEach((row, rowIndex) => {
    const incomingLanes: number[] = []
    lanes.forEach((hash, i) => hash === row.hash && incomingLanes.push(i))
    const lane = incomingLanes.length ? incomingLanes[0] : free()
    if (!incomingLanes.length) lanes[lane] = null
    const color = colors[owner[rowIndex]]
    const incoming = incomingLanes.map((i) => ({ lane: i, color: laneColors[i] }))
    const through: Segment[] = []
    lanes.forEach((hash, i) => hash !== null && hash !== row.hash && through.push({ lane: i, color: laneColors[i] }))
    for (const i of incomingLanes) lanes[i] = null

    const outgoing: Segment[] = []
    row.parents.forEach((parent, index) => {
      const color = edgeColor(rowIndex, parent)
      // The first parent continues the node's lane even when another lane already waits for it:
      // both lines then converge on the fork commit.
      const existing = index === 0 && lanes[lane] === null ? -1 : lanes.indexOf(parent)
      if (existing >= 0) {
        outgoing.push({ lane: existing, color })
        return
      }
      const target = index === 0 && lanes[lane] === null ? lane : free(lane)
      lanes[target] = parent
      laneColors[target] = color
      outgoing.push({ lane: target, color })
    })
    while (lanes.length && lanes[lanes.length - 1] === null) lanes.pop()
    const width = Math.max(lane + 1, ...through.map((s) => s.lane + 1), ...incoming.map((s) => s.lane + 1), ...outgoing.map((s) => s.lane + 1))
    out.push({ lane, color, through, incoming, outgoing, width })
  })
  return out
}

export const LANE_WIDTH = 14
export const ROW_HEIGHT = 24

const x = (lane: number) => lane * LANE_WIDTH + LANE_WIDTH / 2

/** One row of the graph as SVG markup; `head` draws the node as a ring. */
export function graphSvg(row: GraphRow, options: { head?: boolean; dim?: boolean; merge?: boolean } = {}): string {
  const h = ROW_HEIGHT
  const mid = h / 2
  const width = row.width * LANE_WIDTH
  const parts: string[] = []
  const line = (x1: number, y1: number, x2: number, y2: number, color: number) =>
    parts.push(`<path d="M${x1} ${y1}L${x2} ${y2}" class="edge c${color}"/>`)
  for (const s of row.through) line(x(s.lane), 0, x(s.lane), h, s.color)
  for (const s of row.incoming) line(x(s.lane), 0, x(row.lane), mid, s.color)
  for (const s of row.outgoing) line(x(row.lane), mid, x(s.lane), h, s.color)
  const r = options.merge ? 3 : 3.6
  parts.push(
    options.head
      ? `<circle cx="${x(row.lane)}" cy="${mid}" r="4.2" class="node head c${row.color}"/>`
      : `<circle cx="${x(row.lane)}" cy="${mid}" r="${r}" class="node c${row.color}"/>`
  )
  return `<svg class="graph${options.dim ? ' dim' : ''}" width="${width}" height="${h}" viewBox="0 0 ${width} ${h}">${parts.join('')}</svg>`
}
