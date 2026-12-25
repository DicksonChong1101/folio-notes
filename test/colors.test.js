import test from 'node:test'
import assert from 'node:assert/strict'
import {stateFor,setColor,encode,decode,plain,inlineCommands} from '../src/document.js'
import {palettes,luminance,readable,validHex} from '../src/colors.js'
import {TextSelection} from 'prosemirror-state'
import {undo,redo} from 'prosemirror-history'

test('color combinations, history, reset and typing',()=>{
  let state=stateFor('中English')
  const dispatch=tr=>{state=state.apply(tr)}
  dispatch(state.tr.setSelection(TextSelection.create(state.doc,1,9)))
  for(const key of ['bold','italic','underline','strike']) inlineCommands[key](state,dispatch)
  for(const fg of ['0','6','#ABCDEF']) for(const bg of ['0','5','#010203']){
    setColor('font',fg)(state,dispatch)
    setColor('highlight',bg)(state,dispatch)
    assert.ok(decode(encode(state.doc)).eq(state.doc))
    assert.equal(plain(encode(state.doc)),'中English')
    assert.equal(state.doc.firstChild.firstChild.marks.length,6)
  }
  setColor('highlight',null)(state,dispatch)
  assert.equal(state.doc.firstChild.firstChild.marks.length,5)
  undo(state,dispatch)
  assert.equal(state.doc.firstChild.firstChild.marks.length,6)
  redo(state,dispatch)
  setColor('font',null)(state,dispatch)
  assert.equal(state.doc.firstChild.firstChild.marks.length,4)
  state=stateFor('')
  setColor('font','3')(state,dispatch)
  dispatch(state.tr.insertText('Hi'))
  assert.ok(decode(encode(state.doc)).eq(state.doc))
})
test('preset contrast in both themes and strict hex validation',()=>{
  for(const i of [1,2]) for(const fg of palettes.font) for(const bg of palettes.highlight){
    const a=luminance(readable(fg[i],bg[i])),b=luminance(bg[i])
    assert.ok((Math.max(a,b)+.05)/(Math.min(a,b)+.05)>=4.5)
  }
  assert.ok(validHex('#12abEF'))
  assert.ok(!validHex('#12abcdZ'))
})