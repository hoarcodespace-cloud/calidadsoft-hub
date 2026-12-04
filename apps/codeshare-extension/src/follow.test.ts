import assert from 'node:assert/strict'
import test from 'node:test'
import { parseFollow } from './follow.ts'

const follow = {
  hub: 'http://localhost:3000',
  projectId: 'cabcdefghij1234567890',
  projectName: 'Demo',
  fileId: 'cfileidfileidfileid12',
  filePath: 'src/main.js',
  codeshareUrl: 'https://codeshare.io/abc123',
}

test('a saved follow target is accepted as stored', () => {
  assert.deepEqual(parseFollow(follow), follow)
})

test('a follow target must point at one local project file and one CodeShare link', () => {
  assert.equal(parseFollow({ ...follow, hub: 'http://localhost:3000/project/x' }), null)
  assert.equal(parseFollow({ ...follow, filePath: '../secret' }), null)
  assert.equal(parseFollow({ ...follow, codeshareUrl: 'https://example.com/abc' }), null)
  assert.equal(parseFollow({ ...follow, projectId: 'short' }), null)
})
