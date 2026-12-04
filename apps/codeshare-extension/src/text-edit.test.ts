import assert from 'node:assert/strict'
import test from 'node:test'
import * as Y from 'yjs'
import { fitsMirror, normalizeBuffer, replaceText, adoptText, selectionField, absoluteSelection, sameBuffer, textEdit, textField } from './text-edit.ts'

test('a buffer edit keeps the shared prefix and suffix', () => {
  assert.equal(textEdit('hello', 'hello'), null)
  assert.deepEqual(textEdit('abcdef', 'abXYef'), { index: 2, remove: 2, insert: 'XY' })
  assert.deepEqual(textEdit('aaa', 'aaaa'), { index: 3, remove: 0, insert: 'a' })
  assert.deepEqual(textEdit('aaaa', 'aaa'), { index: 3, remove: 1, insert: '' })
  assert.deepEqual(textEdit('hello', ''), { index: 0, remove: 5, insert: '' })
})

test('replacing the monaco text leaves the document equal to the buffer', () => {
  const doc = new Y.Doc()
  const text = doc.getText(textField)
  text.insert(0, 'hello')
  assert.equal(replaceText(text, 'hello'), false)
  assert.equal(replaceText(text, 'hello!'), true)
  assert.equal(text.toString(), 'hello!')
  const other = new Y.Doc()
  Y.applyUpdate(other, Y.encodeStateAsUpdate(doc))
  assert.equal(other.getText(textField).toString(), 'hello!')
  doc.destroy()
  other.destroy()
})

test('adopting a CodeShare buffer clears the previous Calidad file text', () => {
  const doc = new Y.Doc()
  const text = doc.getText(textField)
  text.insert(0, 'calidad original\nsecond line')
  assert.equal(adoptText(text, 'from codeshare'), true)
  assert.equal(text.toString(), 'from codeshare')
  assert.equal(adoptText(text, 'from codeshare'), false)
  assert.equal(adoptText(text, ''), true)
  assert.equal(text.toString(), '')
  doc.destroy()
})

test('a cursor is a relative position inside the buffer', () => {
  const doc = new Y.Doc()
  const text = doc.getText(textField)
  text.insert(0, 'hello')
  const field = selectionField(text, 1, 4)
  assert.ok(field)
  assert.deepEqual(absoluteSelection(doc, field), { anchor: 1, head: 4 })
  assert.equal(selectionField(text, -1, 0), null)
  assert.equal(selectionField(text, 0, 9), null)
  doc.destroy()
})

test('the mirror refuses a file larger than the project limit', () => {
  assert.equal(fitsMirror('abc', 3), true)
  assert.equal(fitsMirror('abcd', 3), false)
})

test('line endings do not count as a different buffer', () => {
  assert.equal(normalizeBuffer('a\r\nb'), 'a\nb')
  assert.equal(sameBuffer('a\r\nb', 'a\nb'), true)
  assert.equal(sameBuffer('a\nb', 'a\nbx'), false)
})
