import assert from 'node:assert/strict'
import test from 'node:test'
import { allowedCollabOrigin } from './origins.ts'

const extension = `chrome-extension://${'a'.repeat(32)}`

test('the collaboration socket accepts the IDE and the CodeShare extension', () => {
  assert.equal(allowedCollabOrigin(undefined), true)
  assert.equal(allowedCollabOrigin('http://localhost:3000'), true)
  assert.equal(allowedCollabOrigin('http://127.0.0.1:3000'), true)
  assert.equal(allowedCollabOrigin('http://localhost:3001', 'http://localhost:3001'), true)
  assert.equal(allowedCollabOrigin(extension), true)
})

test('the collaboration socket rejects other pages', () => {
  assert.equal(allowedCollabOrigin('https://codeshare.io'), false)
  assert.equal(allowedCollabOrigin('http://evil.example'), false)
  assert.equal(allowedCollabOrigin('chrome-extension://short'), false)
  assert.equal(allowedCollabOrigin(`chrome-extension://${'A'.repeat(32)}`), false)
})
