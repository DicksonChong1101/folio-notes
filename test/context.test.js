import test from 'node:test'
import assert from 'node:assert/strict'
import {readClipboard,writeSelection,pasteContent} from '../src/clipboard.js'
import {stateFor,inlineCommands,encode} from '../src/document.js'
import {TextSelection} from 'prosemirror-state'
test('clipboard denial does not alter the document',async()=>{
  const state=stateFor('Keep')
  const reject=async()=>{throw new Error('Denied')}
  await assert.rejects(writeSelection(state,{writeText:reject}),/Denied/)
  await assert.rejects(readClipboard({read:reject},false),/Denied/)
  assert.equal(encode(state.doc),'Keep')
})
test('plain paste discards formatting and does not interpret headings',async()=>{
  const api={readText:async()=>'# Hello\n- 你好',read:async()=>{throw Error('unexpected')}}
  const state=stateFor(''),view={state,dispatch:tr=>{view.state=view.state.apply(tr)}}
  inlineCommands.bold(view.state,view.dispatch)
  pasteContent(view,...await readClipboard(api,true),true)
  view.state.doc.forEach(n=>{assert.equal(n.type.name,'paragraph');assert.equal(n.firstChild.marks.length,0)})
  assert.equal(view.state.doc.lastChild.textContent,'- 你好')
})
test('normal paste accepts a text fallback and preserves current typing marks',()=>{
  const view={state:stateFor(''),dispatch:tr=>{view.state=view.state.apply(tr)}}
  inlineCommands.bold(view.state,view.dispatch)
  pasteContent(view,'Hello')
  assert.equal(view.state.doc.firstChild.firstChild.marks[0].type.name,'bold')
})
import {duplicateData} from '../src/cards.js'
test('duplicate preserves encoded text, strips identity and respects UTF-16 title limit',()=>{
  const original={id:8,title:'x'.repeat(112)+'😀note',content:encode(stateFor('- Test').doc),tag:'a',cover:1,pinned:1}
  const first=duplicateData(original,[original])
  const second=duplicateData(original,[original,first])
  assert.ok(first.title.isWellFormed() && first.title.length<=120)
  assert.ok(first.title.endsWith(' (Copy)') && second.title.endsWith(' (Copy 2)'))
  assert.deepEqual(first,{title:first.title,content:original.content,tag:'a',pinned:0,cover:1})
  assert.equal(original.pinned,1)
})
import {insertDivider,localStamp,decode,plain} from '../src/document.js'
import {undo,redo} from 'prosemirror-history'
test('local dates include midnight, noon and fixed combined timestamp',()=>{
  assert.equal(localStamp('both',new Date(2026,0,4,0,3)),'04/01/2026, 12:03 AM')
  assert.equal(localStamp('time',new Date(2026,11,25,12,59)),'12:59 PM')
  assert.equal(localStamp('time',new Date(2026,11,25,15,7)),'3:07 PM')
  assert.equal(localStamp('date',new Date(2026,11,25)),'25/12/2026')
})
for(const text of ['# 标题','- Hello','Body',''])test('divider persistence and history '+text,()=>{
  let state=stateFor(text)
  const dispatch=tr=>{state=state.apply(tr)}
  dispatch(state.tr.setSelection(TextSelection.atEnd(state.doc)))
  insertDivider(state,dispatch)
  const encoded=encode(state.doc)
  assert.ok(decode(encoded).eq(state.doc))
  assert.equal(state.selection.$from.parent.type.name,'paragraph')
  assert.equal(plain(encoded),(text?text+'\n':'')+'---\n')
  assert.equal(decode('---').firstChild.type.name,'paragraph')
  undo(state,dispatch)
  assert.equal(encode(state.doc),text)
  redo(state,dispatch)
  assert.equal(encode(state.doc),encoded)
  assert.ok(state.plugins.some(p=>p.props.handleKeyDown?.({state,dispatch},{key:'Backspace',keyCode:8})))
  assert.equal(state.doc.childCount,text?2:1)
})
test('forward Delete removes only the divider between rich paragraphs',()=>{
  let state=stateFor('BeforeAfter')
  const dispatch=tr=>{state=state.apply(tr)}
  dispatch(state.tr.setSelection(TextSelection.create(state.doc,1,12)))
  inlineCommands.bold(state,dispatch)
  dispatch(state.tr.setSelection(TextSelection.create(state.doc,7)))
  insertDivider(state,dispatch)
  assert.equal(plain(encode(state.doc)),'Before\n---\nAfter')
  assert.ok(decode(encode(state.doc)).eq(state.doc))
  dispatch(state.tr.setSelection(TextSelection.create(state.doc,7)))
  assert.ok(state.plugins.some(p=>p.props.handleKeyDown?.({state,dispatch},{key:'Delete',keyCode:46})))
  assert.equal(plain(encode(state.doc)),'Before\nAfter')
  state.doc.forEach(node=>assert.equal(node.firstChild.marks[0].type.name,'bold'))
})