import assert from 'node:assert/strict'
import test from 'node:test'
import { isInside, joinPath, normalizePath, replacePathPrefix } from './paths.ts'
import { buildTree } from './tree.ts'
import { canEdit, canManage, roleAtLeast } from './roles.ts'

test('rejects paths that leave the project', () => {
  assert.throws(() => normalizePath('../secret'))
  assert.throws(() => normalizePath('/etc/passwd'))
  assert.throws(() => normalizePath('src/../../outside'))
  assert.throws(() => normalizePath('folder\\file'))
  assert.throws(() => joinPath('src', '..'))
})

test('joins and rewrites paths inside the project', () => {
  assert.equal(joinPath('', 'index.js'), 'index.js')
  assert.equal(joinPath('src', 'app.ts'), 'src/app.ts')
  assert.equal(replacePathPrefix('src/app.ts', 'src', 'lib'), 'lib/app.ts')
  assert.equal(replacePathPrefix('src', 'src', 'lib'), 'lib')
  assert.equal(isInside('src/app.ts', 'src'), true)
  assert.equal(isInside('source', 'src'), false)
})

test('builds a folder-first tree', () => {
  const tree = buildTree([
    { id: '1', name: 'index.js', path: 'index.js', type: 'FILE' },
    { id: '2', name: 'src', path: 'src', type: 'FOLDER' },
    { id: '3', name: 'app.ts', path: 'src/app.ts', type: 'FILE' },
  ])
  assert.equal(tree[0]?.name, 'src')
  assert.equal(tree[0]?.children[0]?.name, 'app.ts')
  assert.equal(tree[1]?.name, 'index.js')
})

test('ranks collaboration roles', () => {
  assert.equal(roleAtLeast('EDITOR', 'VIEWER'), true)
  assert.equal(canEdit('VIEWER'), false)
  assert.equal(canManage('OWNER'), true)
  assert.equal(canEdit('EDITOR'), true)
})
