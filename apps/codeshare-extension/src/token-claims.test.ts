import assert from 'node:assert/strict'
import test from 'node:test'
import { readTokenClaims } from './token-claims.ts'

test('a collaboration token exposes the role and expiry', () => {
  const body = btoa(JSON.stringify({ role: 'EDITOR', exp: 123, name: 'Ada' })).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_')
  assert.deepEqual(readTokenClaims(`${body}.signature`), { role: 'EDITOR', exp: 123 })
  assert.equal(readTokenClaims('not-a-token'), null)
  assert.equal(readTokenClaims(`${btoa(JSON.stringify({ role: 'guest', exp: 1 }))}.sig`), null)
})
