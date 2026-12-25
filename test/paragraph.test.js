import test from 'node:test'
import assert from 'node:assert/strict'
import {stateFor,encode,decode,plain,setParagraph} from '../src/document.js'
import {TextSelection} from 'prosemirror-state'
import {undo,redo} from 'prosemirror-history'
import {fitsNote} from '../server/content.js'

test('local overrides across heading, highlighted list and paragraph',()=>{
  const text='# 标题\n- \uFFF9Item\uFFFB\nBody'
  let state=stateFor(text)
  const dispatch=tr=>{state=state.apply(tr)}
  dispatch(state.tr.setSelection(TextSelection.create(state.doc,1,state.doc.content.size-1)))
  setParagraph({align:'justify',spacing:1.62})(state,dispatch)
  const saved=encode(state.doc)
  assert.ok(decode(saved).eq(state.doc))
  assert.equal(plain(saved),'# 标题\n- Item\nBody')
  state.doc.forEach(n=>assert.equal(n.attrs.align,'justify'))
  undo(state,dispatch)
  assert.equal(encode(state.doc),text)
  redo(state,dispatch)
  assert.equal(encode(state.doc),saved)
  setParagraph({align:null,spacing:null})(state,dispatch)
  assert.equal(encode(state.doc),text)
})
for(const prefix of ['','- ']) test('inherit on Enter '+prefix,()=>{
  let state=stateFor(prefix+'Text')
  const dispatch=tr=>{state=state.apply(tr)}
  dispatch(state.tr.setSelection(TextSelection.atEnd(state.doc)))
  setParagraph({align:'right',spacing:2})(state,dispatch)
  assert.ok(state.plugins.some(p=>p.props.handleKeyDown?.({state,dispatch},{key:'Enter',keyCode:13})))
  assert.equal(state.doc.childCount,2)
  assert.equal(state.doc.lastChild.attrs.align,'right')
  assert.equal(state.doc.lastChild.attrs.spacing,2)
  assert.ok(fitsNote(encode(state.doc)+'x'.repeat(20000-plain(encode(state.doc)).length)))
})
