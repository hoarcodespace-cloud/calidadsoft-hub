import assert from 'node:assert/strict'
import test from 'node:test'
import { codeshareKey, sameCodeshare } from './codeshare-url.ts'

test('a CodeShare link is the host plus the path', () => {
  assert.equal(codeshareKey('https://codeshare.io/abc123'), 'codeshare.io/abc123')
  assert.equal(codeshareKey('https://www.codeshare.io/abc123/'), 'codeshare.io/abc123')
  assert.equal(codeshareKey('https://codeshare.io/abc123?x=1#y'), 'codeshare.io/abc123')
  assert.equal(sameCodeshare('https://codeshare.io/abc123', 'https://www.codeshare.io/abc123/'), true)
})

test('other addresses are not a CodeShare buffer', () => {
  assert.equal(codeshareKey('https://codeshare.io/'), null)
  assert.equal(codeshareKey('http://codeshare.io/abc123'), null)
  assert.equal(codeshareKey('https://example.com/abc123'), null)
  assert.equal(sameCodeshare('https://codeshare.io/abc', 'https://codeshare.io/xyz'), false)
})
