import {colorDOM} from './colors.js'
import {Schema} from 'prosemirror-model'
import {EditorState,TextSelection} from 'prosemirror-state'
import {history, undo, redo} from 'prosemirror-history'
import {keymap} from 'prosemirror-keymap'
import {baseKeymap, splitBlockAs, toggleMark} from 'prosemirror-commands'
import {inputRules, InputRule, undoInputRule} from 'prosemirror-inputrules'

export const prefixes = {paragraph:'',h1:'# ',h2:'## ',h3:'### ',bullet:'- '}
// Keep old Markdown lines readable. Reserved Unicode annotation delimiters
// avoid interpreting ordinary equality signs or HTML as highlighting.
const open = '\uFFF9', close = '\uFFFB'
// A single opener is legacy highlight. A double opener carries one private-use
// character encoding the exact set of marks on this run. Keep bit order stable.
const dividerToken=open+open+'D:'+close
const markNames = ['highlight','bold','italic','underline','strike']
const maskBase = 0xe000
import {plain} from '../server/content.js'
export {plain}
export const alignments=[null,'left','center','right','justify']
const block = (tag,cls=null) => ({
  group:'block',content:'text*',attrs:{align:{default:null},spacing:{default:null}},
  toDOM:({attrs})=>[tag,{class:cls,style:'text-align:'+(attrs.align||'var(--align,left)')+';line-height:'+(attrs.spacing||'var(--line)')},0]
})
export const schema = new Schema({
  nodes:{
    doc:{content:'block+'},paragraph:block('p'),h1:block('h1'),h2:block('h2'),h3:block('h3'),
    divider:{group:'block',atom:true,toDOM:()=>['hr']},
    bullet:block('p','bullet'),text:{group:'inline'}
  },
  marks:{
    highlight:{attrs:{color:{default:'0'}},inclusive:false,toDOM:m=>colorDOM('highlight',m.attrs.color)},
    bold:{toDOM:()=>['strong',0]},
    italic:{toDOM:()=>['em',0]},
    underline:{toDOM:()=>['u',0]},
    strike:{toDOM:()=>['s',0]},
    font:{attrs:{color:{}},toDOM:m=>colorDOM('font',m.attrs.color)},
  }
})
export function decode(text) {
  return schema.node('doc',null,text.split(/\r?\n/).map(line=>{
    if(line===dividerToken)return schema.nodes.divider.create()
    const type = Object.keys(prefixes).find(k=>prefixes[k] && line.startsWith(prefixes[k])) || 'paragraph'
    const body=line.slice(prefixes[type].length)
    const meta=/^\uFFF9\uFFF9P([0-4])(\d{3}):/.exec(body)
    const height=Number(meta?.[2])/100
    const attrs=meta ? {align:alignments[meta[1]],spacing:height>=1 && height<=3 ? height : null} : null
    const pieces = body.slice(meta?.[0].length || 0).split(/(\uFFF9(?:\uFFF9[\uE000-\uE01F]|\uFFF9C[\uE000-\uE01F](?:[0-6-]|#[\da-fA-F]{6}){2}:)?[^\uFFF9\uFFFB]*\uFFFB)/)
    const nodes = pieces.flatMap((part,i)=>{
      const value = plain(part)
      if (!value) return []
      const color=i%2 && /^\uFFF9\uFFF9C([\uE000-\uE01F])([0-6-]|#[\da-fA-F]{6})([0-6-]|#[\da-fA-F]{6}):/.exec(part)
      const mask = color ? color[1].charCodeAt(0)-maskBase : i%2 ? (part[1]===open ? part.charCodeAt(2)-maskBase : 1) : 0
      const marks = markNames.flatMap((name,bit)=>mask & (1<<bit) ? [schema.marks[name].create()] : [])
      if(color){
        if(color[2]!=='-') marks.push(schema.marks.font.create({color:color[2]}))
        if(color[3]!=='-') marks.push(schema.marks.highlight.create({color:color[3]}))
      }
      return [schema.text(value,marks)]
    })
    return schema.node(type,attrs,nodes)
  }))
}
export function encode(doc) {
  const lines=[]
  doc.forEach(block=>{
    if(block.type===schema.nodes.divider){lines.push(dividerToken);return}
    let line=prefixes[block.type.name]
    const {align,spacing}=block.attrs
    if(align || spacing) line+=open+open+'P'+alignments.indexOf(align)+String(Math.round(spacing*100)).padStart(3,'0')+':'
    block.forEach(t=>{
      const font=schema.marks.font.isInSet(t.marks)?.attrs.color
      const highlight=schema.marks.highlight.isInSet(t.marks)?.attrs.color
      const mask=markNames.reduce((bits,name,i)=>schema.marks[name].isInSet(t.marks)?bits|(1<<i):bits,0)
      if(font || (highlight && highlight!=='0')){
        line+=open+open+'C'+String.fromCharCode(maskBase+(mask & ~1))+(font||'-')+(highlight||'-')+':'+t.text+close
        return
      }
      if (!mask) line+=t.text
      else line+=(mask===1 ? open : open+open+String.fromCharCode(maskBase+mask))+t.text+close
    })
    // A literal prefix exposed by clearing marks must not change the block on reload.
    if (block.type===schema.nodes.paragraph && /^(#{1,3}|-) /.test(line))
      line=open+open+String.fromCharCode(maskBase)+line[0]+close+line.slice(1)
    lines.push(line)
  })
  return lines.join('\n')
}
// A bullet is a flat text block here, not a nested list item.
export function setParagraph(attrs, type) {
  return (state,dispatch)=>{
    const {from,to}=state.selection
    const tr=state.tr
    state.doc.nodesBetween(from,to,(node,pos)=>{
      if(node.isTextblock) tr.setNodeMarkup(pos,type||node.type,{...node.attrs,...attrs})
    })
    if(state.storedMarks) tr.setStoredMarks(state.storedMarks)
    if(dispatch && tr.docChanged) dispatch(tr)
    return true
  }
}
const splitStyled = splitBlockAs(node=>({type:node.type,attrs:node.attrs}))
function enterBullet(state, dispatch) {
  const {$from, $to} = state.selection
  if (!$from.sameParent($to)) return false
  if ($from.parent.type===schema.nodes.paragraph) return splitStyled(state,dispatch)
  if ($from.parent.type!==schema.nodes.bullet) return false
  if (!$from.parent.textContent.trim()) {
    if (dispatch) {
      const tr = state.tr.delete($from.start(), $from.end())
      dispatch(tr.setBlockType($from.start(), $from.start(), schema.nodes.paragraph,$from.parent.attrs).scrollIntoView())
    }
    return true
  }
  return splitStyled(state, dispatch)
}

export function setColor(kind,value){
  return (state,dispatch)=>{
    const type=schema.marks[kind], {from,to,empty}=state.selection
    const tr=state.tr
    if(empty){
      if(value) tr.addStoredMark(type.create({color:value}))
      else tr.removeStoredMark(type)
    }else if(value) tr.addMark(from,to,type.create({color:value}))
    else tr.removeMark(from,to,type)
    if(dispatch) dispatch(tr)
    return true
  }
}

export function clearFormatting(state, dispatch) {
  const {from,to,empty}=state.selection
  if (dispatch) {
    const tr=state.tr
    if (!empty) tr.removeMark(from,to)
    dispatch(tr.setStoredMarks([]))
  }
  return true
}

export const inlineCommands = {
  bold:toggleMark(schema.marks.bold), italic:toggleMark(schema.marks.italic),
  underline:toggleMark(schema.marks.underline), strike:toggleMark(schema.marks.strike),
  clear:clearFormatting
}
export function localStamp(kind,now=new Date()){
  const pad=n=>String(n).padStart(2,'0')
  const date=pad(now.getDate())+'/'+pad(now.getMonth()+1)+'/'+now.getFullYear()
  const h=now.getHours()
  const time=(h%12||12)+':'+pad(now.getMinutes())+(h<12?' AM':' PM')
  return kind==='date'?date:kind==='time'?time:date+', '+time
}
export function insertDivider(state,dispatch){
  const tr=state.tr.deleteSelection()
  const {$from}=tr.selection
  if(!$from.parent.isTextblock)return false
  const node=$from.parent,offset=$from.parentOffset
  const start=$from.before()
  const left=node.cut(0,offset),right=node.cut(offset)
  const before=offset?[left]:[]
  const after=right.content.size && node.type!==schema.nodes.paragraph?[right]:[]
  const body=schema.nodes.paragraph.create(node.attrs,after.length?null:right.content)
  tr.replaceWith(start,$from.after(),[...before,schema.nodes.divider.create(),body,...after])
  tr.setSelection(TextSelection.create(tr.doc,start+(offset?left.nodeSize:0)+2))
  if(dispatch)dispatch(tr.scrollIntoView())
  return true
}
function removeDivider(back){
  return (state,dispatch)=>{
    const {$cursor}=state.selection
    if(!$cursor || $cursor.parentOffset!==(back?0:$cursor.parent.content.size))return false
    const pos=back?$cursor.before()-1:$cursor.after()
    if(pos<0 || state.doc.nodeAt(pos)?.type!==schema.nodes.divider)return false
    if(dispatch)dispatch(state.tr.delete(pos,pos+1).scrollIntoView())
    return true
  }
}
export function stateFor(text) {
  const rules = Object.entries(prefixes).filter(([,p])=>p).map(([type,p])=>
    new InputRule(type==='bullet' ? /^[-*\u2022] $/ : new RegExp('^'+p+'$'),(state,match,start,end)=>
      state.tr.delete(start,end).setBlockType(start,start,schema.nodes[type],state.doc.resolve(start).parent.attrs)))
  const keys = {Enter:enterBullet,'Mod-z':undo,'Mod-y':redo,'Shift-Mod-z':redo,Backspace:(s,d)=>removeDivider(true)(s,d)||undoInputRule(s,d),Delete:removeDivider(false),
    'Mod-b':inlineCommands.bold,'Mod-i':inlineCommands.italic,'Mod-u':inlineCommands.underline,
    'Mod-Shift-x':inlineCommands.strike,'Mod-\\':inlineCommands.clear,
    'Mod-Shift-h':toggleMark(schema.marks.highlight), 'Shift-Enter':baseKeymap.Enter}
  ;['paragraph','h1','h2','h3'].forEach((type,i)=>{keys['Mod-Alt-'+i]=setParagraph({},schema.nodes[type])})
  return EditorState.create({doc:decode(text),plugins:[history(),inputRules({rules}),keymap(keys),keymap(baseKeymap)]})
}
