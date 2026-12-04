export type PeerOffset = {
  clientId: number
  anchor: number
  head: number
  color: string
  name: string
}

export function pickPeerOffset(
  peers: PeerOffset[],
  preferredClientId: number | null,
): Omit<PeerOffset, 'clientId'> | null {
  if (peers.length === 0) return null
  const preferred = preferredClientId === null ? undefined : peers.find((peer) => peer.clientId === preferredClientId)
  if (preferred) {
    return { anchor: preferred.anchor, head: preferred.head, color: preferred.color, name: preferred.name }
  }
  let best = peers[0]
  for (const peer of peers) {
    const bestSpan = Math.abs(best.head - best.anchor)
    const span = Math.abs(peer.head - peer.anchor)
    if (span > bestSpan || (span === bestSpan && peer.clientId < best.clientId)) best = peer
  }
  return { anchor: best.anchor, head: best.head, color: best.color, name: best.name }
}
