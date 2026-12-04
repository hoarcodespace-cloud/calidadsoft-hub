import * as decoding from 'lib0/decoding'
import * as encoding from 'lib0/encoding'
import * as awarenessProtocol from 'y-protocols/awareness'
import * as syncProtocol from 'y-protocols/sync'
import * as Y from 'yjs'
import type { Role } from '@calidad/shared'

export const messageSync = 0
export const messageAwareness = 1
export const messageQueryAwareness = 3
export const textName = 'monaco'

export type CollabConnection = {
  role: Role
  send: (message: Uint8Array) => void
}

export type CollabRoom = {
  doc: Y.Doc
  awareness: awarenessProtocol.Awareness
  conns: Set<CollabConnection>
}

export function createRoom(): CollabRoom {
  const doc = new Y.Doc()
  const awareness = new awarenessProtocol.Awareness(doc)
  const room: CollabRoom = { doc, awareness, conns: new Set() }
  doc.on('update', (update: Uint8Array, origin: unknown) => {
    const encoder = encoding.createEncoder()
    encoding.writeVarUint(encoder, messageSync)
    syncProtocol.writeUpdate(encoder, update)
    const message = encoding.toUint8Array(encoder)
    for (const conn of room.conns) {
      if (conn !== origin) conn.send(message)
    }
  })
  awareness.on('update', ({ added, updated, removed }: { added: number[]; updated: number[]; removed: number[] }, origin: unknown) => {
    const changed = [...added, ...updated, ...removed]
    if (changed.length === 0) return
    const encoder = encoding.createEncoder()
    encoding.writeVarUint(encoder, messageAwareness)
    encoding.writeVarUint8Array(encoder, awarenessProtocol.encodeAwarenessUpdate(awareness, changed))
    const message = encoding.toUint8Array(encoder)
    for (const conn of room.conns) {
      if (conn !== origin) conn.send(message)
    }
  })
  return room
}

export function handleMessage(room: CollabRoom, conn: CollabConnection, message: Uint8Array) {
  const decoder = decoding.createDecoder(message)
  const messageType = decoding.readVarUint(decoder)
  if (messageType === messageSync) {
    const encoder = encoding.createEncoder()
    encoding.writeVarUint(encoder, messageSync)
    if (conn.role === 'VIEWER') {
      const syncType = decoding.readVarUint(decoder)
      if (syncType === syncProtocol.messageYjsSyncStep1) syncProtocol.readSyncStep1(decoder, encoder, room.doc)
    } else {
      const syncType = syncProtocol.readSyncMessage(decoder, encoder, room.doc, conn)
      if (syncType === syncProtocol.messageYjsSyncStep1) {
        const follow = encoding.createEncoder()
        encoding.writeVarUint(follow, messageSync)
        syncProtocol.writeSyncStep1(follow, room.doc)
        conn.send(encoding.toUint8Array(follow))
      }
    }
    if (encoding.length(encoder) > 1) conn.send(encoding.toUint8Array(encoder))
    return
  }
  if (messageType === messageAwareness) {
    awarenessProtocol.applyAwarenessUpdate(room.awareness, decoding.readVarUint8Array(decoder), conn)
    return
  }
  if (messageType === messageQueryAwareness) {
    const encoder = encoding.createEncoder()
    encoding.writeVarUint(encoder, messageAwareness)
    encoding.writeVarUint8Array(
      encoder,
      awarenessProtocol.encodeAwarenessUpdate(room.awareness, Array.from(room.awareness.getStates().keys())),
    )
    conn.send(encoding.toUint8Array(encoder))
  }
}

export function seedText(doc: Y.Doc, content: string, state: Uint8Array | null) {
  if (state && state.byteLength > 0) {
    Y.applyUpdate(doc, state)
    return
  }
  if (content) doc.getText(textName).insert(0, content)
}
