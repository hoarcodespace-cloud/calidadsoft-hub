import assert from 'node:assert/strict'
import test from 'node:test'
import { ProviderError } from './providers.ts'
import { createProviderRegistry } from './registry.ts'
import { logicalRoom } from './rooms.ts'

test('native sync is live and external editors are not', () => {
  const registry = createProviderRegistry()
  assert.equal(registry.get('native').getCapabilities().realtimeSync, true)
  assert.equal(registry.get('native').getCapabilities().cursors, true)
  assert.equal(registry.get('vscode').getCapabilities().realtimeSync, true)
  assert.equal(registry.get('codeshare').getCapabilities().realtimeSync, false)
  assert.equal(registry.get('codesandbox').getCapabilities().realtimeSync, false)
  assert.equal(registry.get('stackblitz').getCapabilities().realtimeSync, false)
  assert.equal(registry.get('github').getCapabilities().realtimeSync, false)
  assert.equal(registry.get('github').getCapabilities().exportFiles, false)
})

test('external providers refuse a fake live connection', async () => {
  const codeshare = createProviderRegistry().get('codeshare')
  await assert.rejects(() => codeshare.subscribe('project', 'index.js', () => {}), ProviderError)
  await assert.rejects(() => codeshare.pushChanges('project', 'index.js', 'nope'), ProviderError)
})

test('native sync refuses whole-file replacement', async () => {
  await assert.rejects(
    () => createProviderRegistry().get('native').pushChanges('project', 'index.js', 'replaced'),
    /incremental Yjs updates/,
  )
})

test('logical rooms keep the project and file path together', () => {
  assert.equal(logicalRoom('abc123', 'src/index.ts'), 'project:abc123:file/src/index.ts')
  assert.throws(() => logicalRoom('abc123', '../secret'))
})
