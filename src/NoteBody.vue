<script setup>
import ContextMenu from './ContextMenu.vue'
import {readClipboard,writeSelection,pasteContent} from './clipboard'
import {Minus,CalendarDays,Clock,CalendarClock,Plus,Ellipsis,SquareDashed,Scissors,ClipboardPaste,ClipboardType,Type,ListCollapse} from '@lucide/vue'
import {undoDepth,redoDepth} from 'prosemirror-history'
import {computed,ref,watch,onMounted,onBeforeUnmount,nextTick} from 'vue'
import {EditorView,Decoration,DecorationSet} from 'prosemirror-view'
import {TextSelection,AllSelection} from 'prosemirror-state'
import {placement} from './placement'
import ColorPanel from './ColorPanel.vue'
import {Baseline} from '@lucide/vue'
import {swatch,validHex,colors,readable} from './colors'
import {fitsNote} from '../server/content.js'
import {AlignLeft,AlignCenter,AlignRight,AlignJustify,ChevronDown} from '@lucide/vue'
import {toggleMark} from 'prosemirror-commands'
import {undo,redo} from 'prosemirror-history'
import {Highlighter, Heading1, Heading2, Heading3, Pilcrow, List, Copy, Undo2, Redo2, Eye, TextCursorInput, Check} from '@lucide/vue'
import {Bold, Italic, Underline, Strikethrough, RemoveFormatting} from '@lucide/vue'
import {schema,stateFor,encode,plain,inlineCommands,setParagraph,setColor,localStamp,insertDivider} from './document'
import 'prosemirror-view/style/prosemirror.css'
import './editor.css'

const props=defineProps({content:String,editing:Boolean,preview:Boolean,alignment:String})
const emit=defineEmits(['change','preview','notice'])
const host=ref(), panel=ref(), menu=ref(null), block=ref('paragraph'), marked=ref(false), selected=ref(false)
const options=[['paragraph','Body text',Pilcrow],['h1','Heading 1',Heading1],['h2','Heading 2',Heading2],['h3','Heading 3',Heading3],['bullet','Bullet list',List]]
const formats=[
  ['bold','Bold',Bold,'Ctrl+B'],['italic','Italic',Italic,'Ctrl+I'],
  ['underline','Underline',Underline,'Ctrl+U'],['strike','Strikethrough',Strikethrough,'Ctrl+Shift+X'],
  ['clear','Clear formatting',RemoveFormatting,'Ctrl+\\']
]
const colorTypes={font:['Font color',Baseline],highlight:['Highlight',Highlighter]}
const currentColor=ref({})
function loadRecent(k){
  try{return JSON.parse(localStorage.getItem('folioRecent'+k)).filter(v=>typeof v==='string' && (/^[0-6]$/.test(v)||validHex(v))).slice(0,5)}
  catch{return []}
}
const recent=ref({font:loadRecent('font'),highlight:loadRecent('highlight')})
function applyColor(k,value){
  setColor(k,value)(view.state,view.dispatch)
  if(value){
    recent.value[k]=[value,...recent.value[k].filter(v=>v!==value)].slice(0,5)
    localStorage.setItem('folioRecent'+k,JSON.stringify(recent.value[k]))
  }
  close()
  view.focus()
}
const alignmentIcons={left:AlignLeft,center:AlignCenter,right:AlignRight,justify:AlignJustify}
const paragraph=ref({}),kind=ref('style'),localHeight=ref('')
function applyParagraph(attrs){
  setParagraph(attrs)(view.state,view.dispatch)
  close()
  view.focus()
}
const active=ref({})
let view,frame,composing=false,dismissed=false
const floating=ref(null)
function schedule(){
  cancelAnimationFrame(frame)
  frame=requestAnimationFrame(locate)
}
function locate(){
  if(contextOpen.value || !editable() || composing || view.composing || dismissed || !selected.value){
    floating.value=null
    return
  }
  if(menu.value) return
  const selection=window.getSelection()
  if(!selection?.rangeCount || selection.isCollapsed || !view.dom.contains(selection.anchorNode) ||
    !view.dom.contains(selection.focusNode) || !selection.toString().trim()){
    floating.value=null
    return
  }
  const range=selection.getRangeAt(0)
  const rect=range.getBoundingClientRect()
  const scroll=host.value.closest('.viewport').getBoundingClientRect()
  const bar=fixedBar()
  const vv=window.visualViewport
  const left=vv?.offsetLeft||0,top=vv?.offsetTop||0
  const bounds={left,top:Math.max(top,scroll.top,bar?.getBoundingClientRect().bottom||0),
    right:left+(vv?.width||innerWidth),bottom:Math.min(scroll.bottom,top+(vv?.height||innerHeight))}
  if(rect.bottom<bounds.top || rect.top>bounds.bottom){floating.value=null;return}
  if(!floating.value) floating.value={visibility:'hidden'}
  nextTick(()=>{
    const el=host.value?.parentNode.querySelector('.floating')
    if(el && floating.value) floating.value=placement(rect,{width:el.offsetWidth,height:el.offsetHeight},bounds,
      matchMedia('(pointer:coarse), (max-width: 740px)').matches)
  })
}
function compositionStart(){context.value?.close();composing=true;floating.value=null;close()}
function compositionEnd(){composing=false;schedule()}
function moved(e){
  if(panel.value?.contains(e.target instanceof Node ? e.target : null)) return
  close()
  schedule()
}
function selectionChanged(){
  if(!menu.value && window.getSelection()?.isCollapsed) dismissed=false
  schedule()
}
const listeners=[
  [document,'selectionchange',selectionChanged],[window,'resize',moved],[window,'scroll',moved],
  [window.visualViewport,'resize',schedule],[window.visualViewport,'scroll',schedule]
]
function editable(){return props.editing && !props.preview}
function update(){
  const {doc,selection:s}=view.state
  historyState.value={undo:undoDepth(view.state),redo:redoDepth(view.state)}
  paragraph.value=s.$from.parent.attrs
  block.value=s.$from.parent.type.name
  selected.value=!s.empty
  if(s.empty) dismissed=false
  schedule()
  const marks=view.state.storedMarks ?? s.$from.marks()
  active.value=Object.fromEntries(Object.entries(schema.marks).map(([name,type])=>[
    name,s.empty ? !!type.isInSet(marks) : doc.rangeHasMark(s.from,s.to,type)
  ]))
  let first=marks
  if(!s.empty) {
    first=null
    doc.nodesBetween(s.from,s.to,n=>{if(!first && n.isText) first=n.marks})
  }
  for(const k of Object.keys(colorTypes)) currentColor.value[k]=schema.marks[k].isInSet(first||[])?.attrs.color
  marked.value=active.value.highlight
}
const context=ref(),contextOpen=ref(false),historyState=ref({})
function selectBody(){
  const {doc}=view.state
  const selection=doc.firstChild.isLeaf || doc.lastChild.isLeaf ? new AllSelection(doc)
    : TextSelection.between(doc.resolve(0),doc.resolve(doc.content.size))
  view.dispatch(view.state.tr.setSelection(selection))
  if(editable())view.focus()
  else {
    const range=document.createRange()
    range.selectNodeContents(view.dom)
    const s=window.getSelection()
    s.removeAllRanges()
    s.addRange(range)
  }
}
async function clipboard(action){
  const state=view.state,writing=action==='copy'||action==='cut'
  if(editable())view.focus()
  try{
    if(writing){
      await writeSelection(state,navigator.clipboard)
      if(action==='copy'){emit('notice','Selection copied');return}
    }
    const literal=action==='literal'
    const data=writing?null:await readClipboard(navigator.clipboard,literal)
    if(view.isDestroyed || !editable() || view.state.doc!==state.doc || !state.selection.eq(view.state.selection)){
      emit('notice','Selection changed. Please try again.')
      return
    }
    if(writing)view.dispatch(state.tr.deleteSelection().scrollIntoView())
    else if(!pasteContent(view,...data,literal))emit('notice','No text on the clipboard.')
  }catch{
    emit('notice',writing?'Clipboard unavailable. Use Ctrl+'+(action==='cut'?'X':'C')+'.':'Paste unavailable. Use Ctrl+V.')
  }
}
const editorItems=computed(()=>{
  const item=(label,icon,run,disabled=false,shortcut)=>({label,icon,run,disabled,shortcut})
  const group=(label,icon,children,panel)=>({label,icon,children,panel})
  const check=(label,icon,run,active,shortcut)=>({...item(label,icon,run,false,shortcut),active})
  const copy=item('Copy',Copy,()=>clipboard('copy'),!selected.value,'Ctrl+C')
  const all=item('Select All',SquareDashed,selectBody,false,editable()?'Ctrl+A':undefined)
  if(!editable())return [copy,null,all]
  return [
    item('Cut',Scissors,()=>clipboard('cut'),!selected.value,'Ctrl+X'),copy,
    item('Paste',ClipboardPaste,()=>clipboard('paste'),false,'Ctrl+V'),
    item('Paste as Plain Text',ClipboardType,()=>clipboard('literal')),null,
    group('Format',Type,formats.slice(0,4).map(([k,label,icon,key])=>check(label,icon,()=>act(k),active.value[k],key))),
    group('Paragraph',Pilcrow,options.slice(0,4).map(([k,label,icon])=>check(label,icon,()=>act(k),block.value===k))),
    group('Text Color',Baseline,null,'font'),group('Highlight',Highlighter,null,'highlight'),null,
    group('Alignment',AlignLeft,Object.entries(alignmentIcons).map(([a,icon],i)=>
      check(['Align Left','Align Center','Align Right','Justify'][i],icon,()=>applyParagraph({align:a}),(paragraph.value.align||props.alignment)===a))),
    group('Line Spacing',ListCollapse,[null,1.15,1.5,1.75,2].map(n=>
      check(n===null?'Default / Inherit':n===2?'2.0':String(n),null,()=>applyParagraph({spacing:n}),paragraph.value.spacing===n)),'spacing'),
    group('List',List,[check('Bullet List',List,()=>act(block.value==='bullet'?'paragraph':'bullet'),block.value==='bullet')]),
    group('Insert',Plus,[
      item('Divider',Minus,()=>{insertDivider(view.state,view.dispatch);view.focus()}),
      ...[['date','Date',CalendarDays],['time','Time',Clock],['both','Date & Time',CalendarClock]].map(([key,label,icon])=>
        item(label,icon,()=>{view.dispatch(view.state.tr.insertText(localStamp(key)).scrollIntoView());view.focus()}))
    ]),
    null,item('Clear Formatting',RemoveFormatting,()=>act('clear'),!Object.values(active.value).some(Boolean),'Ctrl+\\'),
    item('Undo',Undo2,()=>act('undo'),!historyState.value.undo,'Ctrl+Z'),
    item('Redo',Redo2,()=>act('redo'),!historyState.value.redo,'Ctrl+Y'),null,all
  ]
})
function matchMediaTouch(){return matchMedia('(pointer:coarse)').matches}
function bodyContext(event,more=false){
  if((!more && event.shiftKey)||composing||view.composing)return
  if(!more && (event.pointerType==='touch'||matchMedia('(pointer:coarse)').matches))return
  if(!more)syncNative(event)
  else if(!editable())syncNative(null)
  close()
  dismissed=true
  floating.value=null
  localHeight.value=paragraph.value.spacing || ""
  context.value.open(event,more)
  contextOpen.value=true
}
function contextApply(run){
  context.value.close()
  run()
}
function syncNative(event){
  const selection=window.getSelection()
  const root=view.dom
  if(selection.rangeCount && root.contains(selection.anchorNode) && root.contains(selection.focusNode) && !selection.isCollapsed &&
    (!event || [...selection.getRangeAt(0).getClientRects()].some(r=>event.clientX>=r.left && event.clientX<=r.right && event.clientY>=r.top && event.clientY<=r.bottom))){
    const range=selection.getRangeAt(0)
    const start=view.posAtDOM(range.startContainer,range.startOffset)
    const end=view.posAtDOM(range.endContainer,range.endOffset)
    view.dispatch(view.state.tr.setSelection(TextSelection.between(view.state.doc.resolve(start),view.state.doc.resolve(end))))
  } else if(!event){
    view.dispatch(view.state.tr.setSelection(TextSelection.atStart(view.state.doc)))
  } else if(event){
    const hit=view.posAtCoords({left:event.clientX,top:event.clientY})
    if(hit) view.dispatch(view.state.tr.setSelection(TextSelection.near(view.state.doc.resolve(hit.pos))))
  }
  update()
}
async function openMenu(event,fromToolbar=false,mode="style"){
  if(event.shiftKey || props.preview || composing || view.composing) return
  if(!fromToolbar){dismissed=true;floating.value=null}
  event.preventDefault()
  kind.value=mode
  localHeight.value=paragraph.value.spacing || ''
  if(!fromToolbar) syncNative(event)
  const anchor=event.currentTarget.getBoundingClientRect()
  const x=fromToolbar ? anchor.left : event.clientX
  const y=fromToolbar ? anchor.bottom+5 : event.clientY
  menu.value={left:'0px',top:'0px'}
  await nextTick()
  if(!panel.value) return
  const box=panel.value.getBoundingClientRect()
  const targetY=fromToolbar && y+box.height>innerHeight-6 ? anchor.top-box.height-5 : y
  menu.value={left:Math.max(6,Math.min(x,innerWidth-box.width-8))+'px',top:Math.max(6,Math.min(targetY,innerHeight-box.height-8))+'px'}
}
function close(){menu.value=null;schedule()}
function outside(e){
  if(e.target.closest?.(".folio-menu"))return
  if(panel.value?.contains(e.target)) return
  close()
  if(e.target.closest?.('.formatbar')) return
  dismissed=!view.dom.contains(e.target)
  floating.value=null
}
function escape(e){
  if((menu.value || floating.value) && e.key==='Escape' && !e.isComposing){
    e.stopPropagation()
    dismissed=true
    floating.value=null
    close()
    if(editable())view.focus()
  }
}
function act(action){
  close()
  const {state,dispatch}=view
  if(action==='copy')return clipboard(action)
  if(action==='highlight' && state.selection.empty){emit('notice','Select text to highlight first.');return}
  const command=inlineCommands[action] ?? (action==='highlight'?toggleMark(schema.marks.highlight):
    action==='undo'?undo:action==='redo'?redo:setParagraph({},schema.nodes[action]))
  command(state,dispatch)
  nextTick(()=>{if(editable())view.focus()})
}
// Contrast corrections are view-only. Never rewrite a custom HEX in the document.
let decoratedDoc,decorations
function contrast({doc}){
  if(decoratedDoc===doc) return decorations
  const spans=[]
  doc.descendants((node,pos)=>{
    if(!node.isText) return
    const fg=schema.marks.font.isInSet(node.marks)?.attrs.color
    if(!validHex(fg)) return
    const bg=schema.marks.highlight.isInSet(node.marks)?.attrs.color
    const [light,dark]=bg ? colors('highlight',bg) : ['#FFFEFA','#202122']
    const a=readable(fg,light),b=readable(fg,dark)
    if(a!==fg || b!==fg) spans.push(Decoration.inline(pos,pos+node.nodeSize,{
      class:'contrast-ink',style:'--contrast:'+a+';--contrast-dark:'+b
    }))
  })
  decoratedDoc=doc
  decorations=DecorationSet.create(doc,spans)
  return decorations
}
function fixedBar(){
  return host.value.parentNode.querySelector('.formatbar:not(.floating)')
}
function togglePreview(){
  const viewport=host.value.closest('.viewport')
  const top=viewport.scrollTop
  emit('preview')
  nextTick(()=>{
    if(editable() && !matchMediaTouch()){
      const caret=view.coordsAtPos(view.state.selection.head)
      const bar=fixedBar()
      if(caret.top>=bar.getBoundingClientRect().bottom && caret.bottom<=viewport.getBoundingClientRect().bottom)
        view.focus()
    }
    viewport.scrollTop=top
  })
}
onMounted(()=>{
  view=new EditorView(host.value,{
    state:stateFor(props.content),
    editable,
    // Account for wrapped toolbar rows when navigating upwards with the keyboard.
    handleScrollToSelection(v){
      if(!editable()) return false
      const bar=fixedBar()
      if(!bar) return false
      const delta=v.coordsAtPos(v.state.selection.head).top-bar.getBoundingClientRect().bottom
      if(delta>=0) return false
      host.value.closest('.viewport').scrollTop+=delta
      return true
    },
    attributes:()=>editable()?{role:'textbox','aria-label':'Content','aria-multiline':'true'}:{role:'document'},
    decorations:contrast,
    transformPastedText:plain,
    handlePaste(v,e){
      const data=e.clipboardData
      pasteContent(v,data?.getData('text/plain'),data?.getData('text/html'))
      return true
    },
    dispatchTransaction(tr){
      const next=view.state.apply(tr)
      if(tr.docChanged){
        const text=encode(next.doc)
        if(!fitsNote(text)){emit('notice','Note is at the 20,000 character limit.');return}
        emit('change',text)
      }
      view.updateState(next)
      update()
    }
  })
  update()
  document.addEventListener('pointerdown',outside,true)
  document.addEventListener('keydown',escape,true)
  for(const [target,event,handler] of listeners) target?.addEventListener(event,handler,true)
})
watch(()=>[props.editing,props.preview],()=>{
  context.value?.close()
  close()
  if(!props.editing) view.updateState(stateFor(props.content))
  view.setProps({editable})
  update()
})
watch(()=>props.content,text=>{
  if(!props.editing && encode(view.state.doc)!==text){view.updateState(stateFor(text));update()}
})
onBeforeUnmount(()=>{
  document.removeEventListener('pointerdown',outside,true)
  document.removeEventListener('keydown',escape,true)
  for(const [target,event,handler] of listeners) target?.removeEventListener(event,handler,true)
  cancelAnimationFrame(frame)
  view?.destroy()
})
</script>

<template>
  <button class="body-more" aria-label="More actions" aria-haspopup="menu" @mousedown.prevent @click="bodyContext($event,true)"><Ellipsis/></button>
  <template v-if="editing">
  <div v-for="floatingBar in (floating && !preview?[false,true]:[false])" :key="String(floatingBar)"
    class="formatbar" :class="{floating:floatingBar,collapsed:preview}" :style="floatingBar?floating:null" :role="preview?'group':'toolbar'"
    :aria-label="preview?'Writing mode':floatingBar?'Selection formatting':'Note formatting'" @mousedown.prevent>
    <button v-if="!floatingBar" class="mode-toggle" :class="{'back-write':preview}"
      :aria-label="preview?'Write':'Preview'" :title="preview?'Write':'Preview'" @click="togglePreview">
      <TextCursorInput v-if="preview"/><Eye v-else/><span>{{preview?'Write':'Preview'}}</span>
    </button>
    <button v-if="!floatingBar" aria-label="Text style" title="Text style" aria-haspopup="true" @click="openMenu($event,true)">
      <component :is="options.find(o=>o[0]===block)?.[2]"/> <span>⌄</span>
    </button>
    <button aria-label="Alignment" title="Alignment and line spacing" :disabled="preview" @click="openMenu($event,true,'paragraph')"><component :is="alignmentIcons[paragraph.align || alignment || 'left']"/><ChevronDown :size="12"/></button>
    <button v-for="[key,label,icon,shortcut] in formats" :key="key" :disabled="preview"
      :aria-label="label" :title="label+' ('+shortcut+')'" :aria-pressed="key==='clear'?undefined:active[key]"
      @click="act(key)"><component :is="icon"/></button>
    <div v-for="([label,icon],k) in colorTypes" :key="k" class="color-split">
      <button :disabled="preview" :aria-label="label" :aria-pressed="active[k]" :title="label"
        :style="swatch(k,currentColor[k] || recent[k][0] || '0')" @click="applyColor(k,recent[k][0] || '0')"><component :is="icon"/></button>
      <button :disabled="preview" :aria-label="label+' palette'" :title="label+' palette'" @click="openMenu($event,true,k)"><ChevronDown/></button>
    </div>
    <template v-if="!floatingBar">
    <button aria-label="Bullet list" :aria-pressed="block==='bullet'" title="Bullet list" @click="act(block==='bullet'?'paragraph':'bullet')"><List/></button>
    <button :disabled="preview" aria-label="Undo" title="Undo" @click="act('undo')"><Undo2/></button>
    <button :disabled="preview" aria-label="Redo" title="Redo" @click="act('redo')"><Redo2/></button>
    </template>
  </div>
  </template>
  <div @compositionstart.capture="compositionStart" @compositionend.capture="compositionEnd" ref="host" class="reader" :class="{writing:editable()}" @contextmenu="bodyContext($event)" @mousedown.right="!$event.shiftKey && !matchMediaTouch() && $event.preventDefault()" @keydown.shift.f10.prevent="bodyContext($event,true)"></div>
  <ContextMenu ref="context" label="Note actions" :items="editorItems" @close="contextOpen=false" @restore="editable() && view.focus()">
    <template #default="{panel:which}">
      <ColorPanel v-if="colorTypes[which]" :key="which" :kind="which" :current="currentColor[which]" :recent="recent[which]"
        @apply="v=>contextApply(()=>applyColor(which,v))"/>
      <form v-if="which==='spacing'" class="custom-row" @submit.prevent="contextApply(()=>applyParagraph({spacing:Number(localHeight)}))">
        <input v-model="localHeight" aria-label="Custom spacing" placeholder="Custom" type="number" required min="1" max="3" step="0.01">
        <button>Apply</button>
      </form>
    </template>
  </ContextMenu>
  <div v-if="menu" ref="panel" class="context-panel" :class="{'color-panel':colorTypes[kind]}" role="group" aria-label="Format selection" :style="menu" @mousedown="!$event.target.closest('input') && $event.preventDefault()" @contextmenu.prevent>
    <ColorPanel v-if="colorTypes[kind]" :key="kind" :kind="kind" :current="currentColor[kind]" :recent="recent[kind]" @apply="applyColor(kind,$event)"/>
    <template v-else-if="kind==='paragraph'">
      <small>Alignment</small>
      <div class="options">
        <button v-for="(icon,a) in alignmentIcons" :key="a" :aria-label="'Align '+a" :title="a" :aria-pressed="(paragraph.align || alignment)===a" @click="applyParagraph({align:a})"><component :is="icon"/></button>
      </div>
      <small>Line spacing</small>
      <button :aria-pressed="!paragraph.spacing" @click="applyParagraph({spacing:null})">Default (inherit)</button>
      <div class="options"><button v-for="n in [1.15,1.5,1.75,2]" :key="n" :aria-pressed="paragraph.spacing===n" @click="applyParagraph({spacing:n})">{{n===2?'2.0':n}}</button></div>
      <form class="custom-row" @submit.prevent="applyParagraph({spacing:Number(localHeight)})">
        <input v-model="localHeight" type="number" min="1" max="3" step="0.01" required placeholder="Custom" aria-label="Custom paragraph spacing">
        <button>Apply</button>
      </form>
      <div class="separator"></div>
      <button @click="applyParagraph({align:null,spacing:null})">Reset to default</button>
    </template>
    <template v-else>
    <button :disabled="!selected" @click="act('highlight')"><Highlighter/><i></i>{{marked?'Remove highlight':'Highlight yellow'}}</button>
    <div class="separator"></div>
    <button v-for="[key,label,icon] in options" :key="key" :aria-pressed="block===key" @click="act(key)">
      <component :is="icon"/>{{label}}<Check v-if="block===key" class="tick"/>
    </button>
    <div class="separator"></div>
    <button :disabled="!selected" @click="act('copy')"><Copy/>Copy selection</button>
    </template>
  </div>
</template>
