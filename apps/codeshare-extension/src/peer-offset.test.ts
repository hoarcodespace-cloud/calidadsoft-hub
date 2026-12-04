import assert from 'node:assert/strict'
import test from 'node:test'
import { pickPeerOffset } from './peer-offset.ts'

test('the peer that just moved is preferred for CodeShare', () => {
  const peers = [
    { clientId: 1, anchor: 10, head: 10, color: '#111111', name: 'A' },
    { clientId: 2, anchor: 0, head: 50, color: '#222222', name: 'B' },
  ]
  assert.deepEqual(pickPeerOffset(peers, 2), { anchor: 0, head: 50, color: '#222222', name: 'B' })
  assert.deepEqual(pickPeerOffset(peers, 1), { anchor: 10, head: 10, color: '#111111', name: 'A' })
})

test('without a preferred peer the widest selection wins', () => {
  const peers = [
    { clientId: 3, anchor: 1, head: 2, color: '#111111', name: 'A' },
    { clientId: 4, anchor: 0, head: 40, color: '#222222', name: 'B' },
  ]
  assert.deepEqual(pickPeerOffset(peers, null), { anchor: 0, head: 40, color: '#222222', name: 'B' })
  assert.equal(pickPeerOffset([], null), null)
})
