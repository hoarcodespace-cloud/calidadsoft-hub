import assert from 'node:assert/strict'
import test from 'node:test'
import { parseScroll, scrollKey } from './scroll.ts'

test('scroll is a one-based top line and a left offset', () => {
  assert.deepEqual(parseScroll({ topLine: 12, left: 40.8 }), { topLine: 12, left: 41 })
  assert.deepEqual(parseScroll({ topLine: 1 }), { topLine: 1, left: 0 })
  assert.equal(parseScroll({ topLine: 0, left: 0 }), null)
  assert.equal(parseScroll(null), null)
  assert.equal(scrollKey({ topLine: 3, left: 10 }), '3:10')
})
