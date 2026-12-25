import test from 'node:test'
import assert from 'node:assert/strict'
import {decode,encode,plain,schema,stateFor,inlineCommands} from '../src/document.js'
import {undo,redo} from 'prosemirror-history'
import {TextSelection} from 'prosemirror-state'
import {toggleMark,setBlockType} from 'prosemirror-commands'

test('all 32 combinations round trip alongside legacy highlights and literal Markdown',()=>{
  const text='# \uFFF9旧笔记\uFFFB\n- **literal** _text_'
  assert.equal(encode(decode(text)),text)
  const runs=Array.from({length:32},(_,i)=>schema.text('中A',Object.values(schema.marks)
    .flatMap((mark,bit)=>i & (1<<bit) ? [mark.create()] : [])))
  const doc=schema.node('doc',null,[schema.node('bullet',null,runs)])
  assert.ok(decode(encode(doc)).eq(doc))
  assert.equal(plain(encode(doc)),'- '+'中A'.repeat(32))
})

test('stored marks toggle, clear at cursor, clear across blocks, undo and redo',()=>{
  let state=stateFor('# Heading\n- 内容\nBody')
  const dispatch=tr=>{state=state.apply(tr)}
  for(const name of ['bold','italic','underline','strike','italic']) inlineCommands[name](state,dispatch)
  dispatch(state.tr.insertText('中A'))
  assert.deepEqual(state.doc.firstChild.firstChild.marks.map(m=>m.type.name),['bold','underline','strike'])
  inlineCommands.clear(state,dispatch)
  dispatch(state.tr.insertText('B'))
  assert.equal(state.doc.firstChild.lastChild.marks.length,0)
  dispatch(state.tr.setSelection(TextSelection.create(state.doc,1,state.doc.content.size-1)))
  toggleMark(schema.marks.highlight)(state,dispatch)
  inlineCommands.italic(state,dispatch)
  const before=state.doc
  inlineCommands.clear(state,dispatch)
  assert.equal(encode(state.doc),'# 中ABHeading\n- 内容\nBody')
  undo(state,dispatch)
  assert.ok(state.doc.eq(before))
  redo(state,dispatch)
  assert.equal(encode(state.doc),'# 中ABHeading\n- 内容\nBody')
})

for (const marker of ['-', '*', '\u2022']) {
  test('bullet shortcut, continuation and exit for '+marker,()=>{
    const view = {state:stateFor(marker), dispatch:tr=>{view.state=view.state.apply(tr)}}
    view.dispatch(view.state.tr.setSelection(TextSelection.atEnd(view.state.doc)))
    const handle = (name,...args)=>view.state.plugins.some(p=>p.props[name]?.(view,...args))
    assert.ok(handle('handleTextInput',2,2,' '))
    assert.equal(encode(view.state.doc),'- ')
    view.dispatch(view.state.tr.insertText('First'))
    const enter = ()=>assert.ok(handle('handleKeyDown',{key:'Enter',keyCode:13}))
    enter()
    assert.equal(encode(view.state.doc),'- First\n- ')
    assert.equal(view.state.selection.$from.parent.type,schema.nodes.bullet)
    if (marker==='*') view.dispatch(view.state.tr.insertText('  '))
    enter()
    assert.equal(encode(view.state.doc),'- First\n')
    assert.equal(view.state.selection.$from.parent.type,schema.nodes.paragraph)
  })
}

test('previous notes, Unicode, newlines and literal code round trip',()=>{
  const text='## Heading\n\n- Item\n中文 🌱\nif (x == y) <mark>literal</mark>'
  assert.equal(encode(decode(text)),text)
})
test('partial highlight survives heading levels and removal',()=>{
  let state=stateFor('重要内容 abc')
  const dispatch=tr=>{state=state.apply(tr)}
  dispatch(state.tr.setSelection(TextSelection.create(state.doc,1,3)))
  toggleMark(schema.marks.highlight)(state,dispatch)
  for(const type of ['h1','h2','h3','paragraph']){
    setBlockType(schema.nodes[type])(state,dispatch)
    const doc=decode(encode(state.doc))
    assert.equal(doc.firstChild.type.name,type)
    assert.equal(doc.firstChild.firstChild.text,'重要')
    assert.equal(doc.firstChild.firstChild.marks[0].type.name,'highlight')
    assert.equal(doc.firstChild.lastChild.marks.length,0)
    assert.equal(doc.textContent,'重要内容 abc')
  }
  toggleMark(schema.marks.highlight)(state,dispatch)
  assert.equal(encode(state.doc),'重要内容 abc')
})
test('multi-line highlight does not disturb bullets or headings',()=>{
  let state=stateFor('# Begin\n## Middle\n- End')
  const dispatch=tr=>{state=state.apply(tr)}
  dispatch(state.tr.setSelection(TextSelection.create(state.doc,1,state.doc.content.size-1)))
  toggleMark(schema.marks.highlight)(state,dispatch)
  assert.equal(plain(encode(state.doc)),'# Begin\n## Middle\n- End')
  const copy=decode(encode(state.doc))
  copy.forEach(block=>assert.equal(block.firstChild.marks.length,1))
})
