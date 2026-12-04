import assert from 'node:assert/strict'
import test from 'node:test'
import * as decoding from 'lib0/decoding'
import * as encoding from 'lib0/encoding'
import * as syncProtocol from 'y-protocols/sync'
import * as Y from 'yjs'
import { verifyCollabToken, signCollabToken } from '@calidad/shared/token'
import { createRoom, handleMessage, messageSync, seedText, textName, type CollabConnection } from './protocol.ts'

test('accepts a signed collaboration token and rejects a tampered one', () => {
  const token = signCollabToken(
    { userId: 'user', projectId: 'project', role: 'EDITOR', name: 'Ada', exp: Date.now() + 1000 },
    'secret',
  )
  assert.equal(verifyCollabToken(token, 'secret')?.role, 'EDITOR')
  assert.equal(verifyCollabToken(`${token}x`, 'secret'), null)
})

test('a second editor receives text and a viewer cannot change it', () => {
  const room = createRoom()
  seedText(room.doc, 'hello', null)
  const first = fake('EDITOR')
  const second = fake('EDITOR')
  room.conns.add(first.conn)
  room.conns.add(second.conn)
  handleMessage(room, second.conn, syncStep1(new Y.Doc()))
  const client = new Y.Doc()
  for (const message of second.sent) apply(client, message)
  assert.equal(client.getText(textName).toString(), 'hello')

  const viewer = fake('VIEWER')
  const attacker = new Y.Doc()
  attacker.getText(textName).insert(0, 'nope')
  handleMessage(room, viewer.conn, updateMessage(attacker))
  assert.equal(room.doc.getText(textName).toString(), 'hello')
  room.doc.destroy()
  client.destroy()
  attacker.destroy()
})

function fake(role: 'EDITOR' | 'VIEWER') {
  const sent: Uint8Array[] = []
  const conn: CollabConnection = {
    role,
    send(message) {
      sent.push(message)
    },
  }
  return { conn, sent }
}

function syncStep1(doc: Y.Doc) {
  const encoder = encoding.createEncoder()
  encoding.writeVarUint(encoder, messageSync)
  syncProtocol.writeSyncStep1(encoder, doc)
  return encoding.toUint8Array(encoder)
}

function updateMessage(doc: Y.Doc) {
  const encoder = encoding.createEncoder()
  encoding.writeVarUint(encoder, messageSync)
  syncProtocol.writeUpdate(encoder, Y.encodeStateAsUpdate(doc))
  return encoding.toUint8Array(encoder)
}

function apply(doc: Y.Doc, message: Uint8Array) {
  const decoder = decoding.createDecoder(message)
  if (decoding.readVarUint(decoder) !== messageSync) return
  const encoder = encoding.createEncoder()
  syncProtocol.readSyncMessage(decoder, encoder, doc, null)
}
