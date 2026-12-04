import assert from 'node:assert/strict'
import test from 'node:test'
import { collabSocketUrl, hubOrigin } from './hub.ts'

test('the hub is the origin of a local or https Calidad app', () => {
  assert.equal(hubOrigin('http://localhost:3000/project/abc'), 'http://localhost:3000')
  assert.equal(hubOrigin('http://127.0.0.1:3000'), 'http://127.0.0.1:3000')
  assert.equal(hubOrigin('https://calidad.example/app'), 'https://calidad.example')
  assert.throws(() => hubOrigin('http://calidad.example'), /https/)
  assert.throws(() => hubOrigin('not a url'), /Calidad address/)
})

test('the collaboration socket stays on localhost unless it is wss', () => {
  assert.equal(collabSocketUrl('ws://127.0.0.1:4001'), 'ws://127.0.0.1:4001')
  assert.equal(collabSocketUrl('ws://localhost:4001/ignored'), 'ws://localhost:4001')
  assert.equal(collabSocketUrl('wss://collab.example:443/socket'), 'wss://collab.example')
  assert.throws(() => collabSocketUrl('ws://collab.example'), /localhost/)
  assert.throws(() => collabSocketUrl('http://127.0.0.1:4001'), /WebSocket/)
})
