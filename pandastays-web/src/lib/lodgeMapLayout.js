/**
 * Pure Isometric Lodge Compound Layout Engine
 * Deterministically positions Main Reception, landscaped pathways, trees,
 * and every real room/chalet in the database onto a spacious 2.5D isometric
 * coordinate canvas without overlapping roofs or callouts.
 */

export const MAP_VIEWBOX = {
  width: 1120,
  height: 760
}

/**
 * Maps a room_category string to an architectural silhouette type.
 */
export function resolveBuildingStyle(category = 'Standard') {
  const norm = String(category || 'Standard').trim().toLowerCase()
  if (norm.includes('chalet') || norm.includes('tent') || norm.includes('cabin')) return 'chalet'
  if (norm.includes('suite') || norm.includes('executive') || norm.includes('villa')) return 'suite'
  if (norm.includes('apartment') || norm.includes('flat')) return 'apartment'
  return 'cottage'
}

/**
 * Generates deterministic isometric (x, y) placement for N rooms arranged in
 * landscaped courtyard wings around the central Main Lodge Reception pavilion.
 *
 * Returns:
 *  - viewBox: { width, height }
 *  - reception: { x, y }
 *  - gate: { x, y }
 *  - nodes: Array<{ room, x, y, style, wing, row, col, zIndex }>
 *  - paths: Array<string> (SVG path `d` strings linking reception to wings & rooms)
 *  - trees: Array<{ x, y, scale, variant }>
 */
export function computeLodgeCompoundLayout(rooms = []) {
  const list = Array.isArray(rooms) ? rooms : []
  const count = list.length

  // Scale canvas height gracefully for large lodges (>12 rooms)
  const cols = count <= 4 ? 2 : count <= 9 ? 3 : 4
  const rows = Math.max(1, Math.ceil(count / cols))

  const width = cols >= 4 ? 1280 : 1120
  const baseHeight = 740
  const extraHeight = Math.max(0, rows - 2) * 145
  const height = baseHeight + extraHeight

  const centerX = width / 2
  const reception = { x: centerX, y: 158 }

  // Isometric diamond grid centered below Main Lodge Reception
  // Using classic 2:1 isometric projection vectors u=(dx, dy), v=(-dx, dy)
  const stepX = cols >= 4 ? 152 : cols === 3 ? 172 : 196
  const stepY = cols >= 4 ? 76 : cols === 3 ? 86 : 96
  const originY = 296

  const nodes = list.map((room, idx) => {
    const row = Math.floor(idx / cols)
    const col = idx % cols
    const itemsInThisRow = Math.min(cols, count - row * cols)
    const centeredCol = col - (itemsInThisRow - 1) / 2

    // Gentle isometric stagger so adjacent buildings never visually collide
    const staggerY = (col % 2 === 1 ? 26 : 0) + (Math.abs(centeredCol) * 14)
    const x = Math.round(centerX + centeredCol * stepX * 1.18)
    const y = Math.round(originY + row * (stepY * 1.62) + staggerY)

    return {
      room,
      id: room.id,
      x,
      y,
      style: resolveBuildingStyle(room.room_category),
      row,
      col,
      wing: centeredCol < 0 ? 'west' : centeredCol > 0 ? 'east' : 'central',
      zIndex: y // Painter's algorithm: lower Y rendered first, higher Y in front
    }
  })

  // Sort back-to-front so closer roofs overlap distant decks cleanly
  nodes.sort((a, b) => a.y - b.y || a.x - b.x)

  const maxNodeY = nodes.length > 0 ? Math.max(...nodes.map((n) => n.y)) : 430
  const gate = { x: centerX, y: Math.min(height - 76, maxNodeY + 126) }

  // Courtyard spine walkway from Main Reception down to Gate + spurs to every building
  const paths = []
  paths.push(`M ${reception.x} ${reception.y + 42} L ${gate.x} ${gate.y - 24}`)

  for (const node of nodes) {
    const midY = Math.max(reception.y + 72, node.y + 26)
    paths.push(`M ${centerX} ${midY} Q ${(centerX + node.x) / 2} ${midY + 6} ${node.x} ${node.y + 30}`)
  }

  // Deterministic perimeter acacia/savannah trees framing the estate without blocking buildings
  const rawTrees = [
    { x: centerX - 245, y: 120, scale: 1.05, variant: 0 },
    { x: centerX - 185, y: 92, scale: 0.85, variant: 1 },
    { x: centerX + 220, y: 112, scale: 1.1, variant: 0 },
    { x: centerX + 295, y: 168, scale: 0.9, variant: 2 },
    { x: 112, y: 248, scale: 1.15, variant: 0 },
    { x: width - 108, y: 262, scale: 1.05, variant: 1 },
    { x: 96, y: Math.round(height * 0.56), scale: 1.0, variant: 2 },
    { x: width - 98, y: Math.round(height * 0.58), scale: 1.12, variant: 0 },
    { x: 158, y: height - 122, scale: 0.95, variant: 1 },
    { x: width - 160, y: height - 118, scale: 1.0, variant: 0 },
    { x: centerX - 185, y: gate.y + 8, scale: 0.88, variant: 2 },
    { x: centerX + 188, y: gate.y + 6, scale: 0.92, variant: 1 }
  ]

  // Drop any decorative tree that lands too close to a real room node
  const trees = rawTrees.filter(
    (t) =>
      nodes.every((n) => Math.hypot(n.x - t.x, n.y - t.y) > 98) &&
      Math.hypot(reception.x - t.x, reception.y - t.y) > 110
  )

  return {
    viewBox: { width, height },
    reception,
    gate,
    nodes,
    paths,
    trees
  }
}
