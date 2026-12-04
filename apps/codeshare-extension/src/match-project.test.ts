import assert from 'node:assert/strict'
import test from 'node:test'
import { chooseFollow, type ProjectBundle } from './match-project.ts'
import type { FollowConfig } from './follow.ts'

const projectId = 'cabcdefghij1234567890'
const fileId = 'cfileidfileidfileid12'
const otherProject = 'cprojectprojectproject1'
const otherFile = 'cotherfileotherfile1234'

function bundle(id: string, name: string, file: string, path: string, url?: string): ProjectBundle {
  return {
    project: { id, name, entryPath: path, role: 'OWNER' },
    files: [{ id: file, path, type: 'FILE' }],
    workspaces: url ? [{ url }] : [],
  }
}

const saved: FollowConfig = {
  hub: 'http://localhost:3000',
  projectId,
  projectName: 'Demo',
  fileId,
  filePath: 'src/app.js',
  codeshareUrl: 'https://codeshare.io/abc123',
}

test('a saved file wins when the open CodeShare link matches it', () => {
  const choice = chooseFollow('https://www.codeshare.io/abc123/', saved, [], 'http://localhost:3000')
  assert.deepEqual(choice, { follow: saved })
})

test('an attached CodeShare link follows that project entry file', () => {
  const choice = chooseFollow(
    'https://codeshare.io/abc123',
    null,
    [bundle(otherProject, 'Other', otherFile, 'main.py', 'https://codeshare.io/zzz'), bundle(projectId, 'Demo', fileId, 'index.js', 'https://codeshare.io/abc123')],
    'http://localhost:3000',
  )
  assert.equal(choice && 'follow' in choice && choice.follow.filePath, 'index.js')
  assert.equal(choice && 'follow' in choice && choice.follow.projectId, projectId)
})

test('one project follows its entry file even before the link is attached', () => {
  const choice = chooseFollow('https://codeshare.io/abc123', null, [bundle(projectId, 'Demo', fileId, 'index.js')], 'http://localhost:3000')
  assert.equal(choice && 'follow' in choice && choice.follow.filePath, 'index.js')
})

test('several projects do not guess which file to write', () => {
  const choice = chooseFollow(
    'https://codeshare.io/abc123',
    null,
    [bundle(projectId, 'Demo', fileId, 'index.js'), bundle(otherProject, 'Other', otherFile, 'main.py')],
    'http://localhost:3000',
  )
  assert.equal(choice, null)
})
