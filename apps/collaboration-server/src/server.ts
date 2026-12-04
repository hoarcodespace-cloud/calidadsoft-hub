import { readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { resolve } from 'node:path'
import pg from 'pg'
import { WebSocketServer, type RawData, type WebSocket } from 'ws'
import * as awarenessProtocol from 'y-protocols/awareness'
import * as Y from 'yjs'
import { LIMITS } from '@calidad/shared'
import { verifyCollabToken } from '@calidad/shared/token'
import { allowedCollabOrigin } from './origins.ts'
import { createRoom, handleMessage, seedText, textName, type CollabConnection, type CollabRoom } from './protocol.ts'

loadEnv(resolve(import.meta.dirname, '../../../apps/web/.env'))

const databaseUrl = process.env.DATABASE_URL
const secret = process.env.COLLAB_SECRET
const port = Number(process.env.COLLAB_PORT ?? 4001)
if (!databaseUrl || !secret) throw new Error('DATABASE_URL and COLLAB_SECRET are required.')
if (process.env.NODE_ENV === 'production' && secret === 'dev-collab-secret') {
  throw new Error('Choose a real COLLAB_SECRET before running in production.')
}

const pool = new pg.Pool({ connectionString: databaseUrl })
const rooms = new Map<string, LiveRoom>()

type SocketConn = CollabConnection & {
  socket: WebSocket
  clients: Set<number>
}

type LiveRoom = CollabRoom & {
  projectId: string
  fileId: string
  ready: Promise<void>
  saveTimer: ReturnType<typeof setTimeout> | null
}

const server = createServer((_request, response) => {
  response.writeHead(200, { 'content-type': 'text/plain' })
  response.end('calidad-collaboration')
})

const sockets = new WebSocketServer({ server })
sockets.on('connection', (socket, request) => {
  void accept(socket, request.url ?? '', request.headers.origin)
})

server.listen(port, '127.0.0.1', () => {
  console.log(`Collaboration server listening on ws://127.0.0.1:${port}`)
})

async function accept(socket: WebSocket, rawUrl: string, origin: string | undefined) {
  if (!allowedOrigin(origin)) {
    socket.close(4403, 'That page cannot join this project.')
    return
  }
  const url = new URL(rawUrl, 'http://127.0.0.1')
  const [projectId, fileId] = url.pathname.split('/').filter(Boolean)
  const token = verifyCollabToken(url.searchParams.get('token') ?? '', secret!)
  const tree = fileId === treeRoom
  if (!projectId || !fileId || !isId(projectId) || (!tree && !isId(fileId)) || !token || token.projectId !== projectId) {
    socket.close(4401, 'The collaboration session is not valid.')
    return
  }
  const room = getRoom(projectId, fileId)
  const conn: SocketConn = {
    role: token.role,
    socket,
    clients: new Set(),
    send: (message) => {
      if (socket.readyState === socket.OPEN) socket.send(message)
    },
  }
  const queued: Uint8Array[] = []
  let open = false
  socket.on('message', (data) => {
    const bytes = toBytes(data)
    if (!open) queued.push(bytes)
    else handleMessage(room, conn, bytes)
  })
  socket.on('close', () => leave(room, conn))
  try {
    await room.ready
  } catch {
    socket.close(4404, 'That file is not available.')
    return
  }
  if (socket.readyState !== socket.OPEN) return
  room.conns.add(conn)
  open = true
  for (const bytes of queued) handleMessage(room, conn, bytes)
}

function getRoom(projectId: string, fileId: string) {
  const key = `${projectId}:${fileId}`
  const existing = rooms.get(key)
  if (existing) return existing
  const room = createRoom() as LiveRoom
  room.projectId = projectId
  room.fileId = fileId
  room.saveTimer = null
  room.ready = room.fileId === treeRoom ? Promise.resolve() : loadFile(room)
  if (room.fileId !== treeRoom) room.doc.on('update', () => scheduleSave(room))
  room.awareness.on(
    'update',
    ({ added, updated, removed }: { added: number[]; updated: number[]; removed: number[] }, origin: unknown) => {
      if (!isSocketConn(origin)) return
      for (const id of added) origin.clients.add(id)
      for (const id of updated) origin.clients.add(id)
      for (const id of removed) origin.clients.delete(id)
    },
  )
  rooms.set(key, room)
  return room
}

async function loadFile(room: LiveRoom) {
  const result = await pool.query<{ content: string; documentState: Buffer | null; type: string }>(
    'SELECT content, "documentState", type FROM "ProjectFile" WHERE id = $1 AND "projectId" = $2',
    [room.fileId, room.projectId],
  )
  const row = result.rows[0]
  if (!row || row.type !== 'FILE') throw new Error('missing file')
  seedText(room.doc, row.content, row.documentState ? new Uint8Array(row.documentState) : null)
}

function scheduleSave(room: LiveRoom) {
  if (room.saveTimer) clearTimeout(room.saveTimer)
  room.saveTimer = setTimeout(() => {
    room.saveTimer = null
    void persist(room)
  }, 400)
}

async function persist(room: LiveRoom) {
  const text = room.doc.getText(textName).toString()
  if (Buffer.byteLength(text, 'utf8') > LIMITS.fileBytes) return
  await pool.query(
    'UPDATE "ProjectFile" SET content = $1, "documentState" = $2, "updatedAt" = NOW() WHERE id = $3 AND "projectId" = $4',
    [text, Buffer.from(Y.encodeStateAsUpdate(room.doc)), room.fileId, room.projectId],
  )
  await pool.query('UPDATE "Project" SET "updatedAt" = NOW() WHERE id = $1', [room.projectId])
}

function leave(room: LiveRoom, conn: SocketConn) {
  room.conns.delete(conn)
  if (conn.clients.size > 0) awarenessProtocol.removeAwarenessStates(room.awareness, Array.from(conn.clients), null)
  if (room.conns.size > 0) return
  if (room.saveTimer) clearTimeout(room.saveTimer)
  if (room.fileId === treeRoom) {
    rooms.delete(`${room.projectId}:${room.fileId}`)
    room.doc.destroy()
    return
  }
  void persist(room).finally(() => {
    if (room.conns.size > 0) return
    rooms.delete(`${room.projectId}:${room.fileId}`)
    room.doc.destroy()
  })
}

function isSocketConn(origin: unknown): origin is SocketConn {
  return !!origin && typeof origin === 'object' && 'clients' in origin && origin.clients instanceof Set
}

function allowedOrigin(origin: string | undefined) {
  return allowedCollabOrigin(origin, process.env.APP_ORIGIN ?? 'http://localhost:3000')
}

const treeRoom = 'tree'

function isId(value: string) {
  return /^[a-z0-9]{10,40}$/i.test(value)
}

function toBytes(data: RawData) {
  if (data instanceof ArrayBuffer) return new Uint8Array(data)
  if (Array.isArray(data)) return new Uint8Array(Buffer.concat(data))
  return new Uint8Array(data)
}

function loadEnv(file: string) {
  try {
    const text = readFileSync(file, 'utf8')
    for (const line of text.split('\n')) {
      const trimmed = line.trim()
      if (!trimmed || trimmed.startsWith('#')) continue
      const separator = trimmed.indexOf('=')
      if (separator === -1) continue
      const key = trimmed.slice(0, separator).trim()
      let value = trimmed.slice(separator + 1).trim()
      if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
        value = value.slice(1, -1)
      }
      if (process.env[key] === undefined) process.env[key] = value
    }
  } catch {
    // The process environment is enough when the file is absent.
  }
}
