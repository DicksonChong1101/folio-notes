<script setup>
import {ref,shallowRef,nextTick,onMounted,onBeforeUnmount} from 'vue'
import {Check,ChevronRight} from '@lucide/vue'
const props=defineProps({items:Array,label:String})
const emit=defineEmits(['close','restore'])
const root=ref(),sub=ref(),point=ref(null),branch=shallowRef(null)
let trigger,owner,timer
function place(el,x,y,parent){
  const w=el.offsetWidth,h=el.offsetHeight
  if(parent && x+w>innerWidth-6) x=parent.left-w+2
  el.style.left=Math.max(6,Math.min(x,innerWidth-w-6))+'px'
  el.style.top=Math.max(6,Math.min(y,innerHeight-h-6))+'px'
  el.style.visibility='visible'
}
function close(restore=false){
  if(!point.value)return
  clearTimeout(timer)
  point.value=branch.value=null
  emit('close')
  if(restore){trigger?.focus({preventScroll:true});emit('restore')}
}
function focus(el){el?.focus({preventScroll:true});el?.scrollIntoView({block:'nearest'})}
function choices(el){return [...el.querySelectorAll('button:not(:disabled),input')]}
async function open(event,anchor=false){
  event.preventDefault()
  document.dispatchEvent(new Event('folio-menu'))
  trigger=event.currentTarget.closest('button') || event.currentTarget.querySelector('button') || event.currentTarget
  const r=trigger.getBoundingClientRect()
  point.value={x:anchor?r.left:event.clientX,y:anchor?r.bottom:event.clientY}
  await nextTick()
  if(!root.value || !point.value)return
  place(root.value,point.value.x,point.value.y)
  focus(choices(root.value)[0])
}
async function expand(item,el,keyboard=false){
  clearTimeout(timer)
  owner=el
  branch.value=item.children||item.panel?item:null
  await nextTick()
  if(!sub.value)return
  const r=el.getBoundingClientRect()
  place(sub.value,r.right+4,r.top-6,r)
  if(keyboard)focus(choices(sub.value)[0])
}
function cancelHover(){clearTimeout(timer)}
function hover(item,e){
  if(e.pointerType==='touch')return
  clearTimeout(timer)
  const el=e.currentTarget
  timer=setTimeout(()=>expand(item,el),180)
}
function run(item,e){
  if(item.children||item.panel) return expand(item,e.currentTarget,e.detail===0)
  close(true)
  item.run()
}
function key(e){
  if(!point.value||e.isComposing)return
  clearTimeout(timer)
  if(!root.value?.contains(e.target) && !sub.value?.contains(e.target)){close();return}
  const input=e.target.tagName==='INPUT'
  const child=sub.value?.contains(e.target)
  if(e.key==='Escape'||(!input && e.key==='ArrowLeft' && branch.value)){
    if(branch.value){clearTimeout(timer);branch.value=null;focus(owner)}
    else close(true)
  }else if(input && e.key!=='Tab')return
  else if(['ArrowDown','ArrowUp','Home','End','Tab'].includes(e.key)){
    if(!child)branch.value=null
    const list=choices(child?sub.value:root.value)
    const i=list.indexOf(e.target)
    const delta=e.key==='ArrowUp'||e.shiftKey?-1:1
    focus(list[e.key==='Home'?0:e.key==='End'?list.length-1:(i+delta+list.length)%list.length])
  }else if(e.key==='ArrowRight'&&!child){
    const item=props.items[Number(e.target.dataset.index)]
    if(item) expand(item,e.target,true)
  }else return
  e.preventDefault()
  e.stopPropagation()
}
function outside(e){if(!root.value?.contains(e.target)&&!sub.value?.contains(e.target))close()}
function dismiss(){close()}
function scroll(e){
  if(!point.value)return
  if(e.target===root.value){cancelHover();branch.value=null}
  else if(!sub.value?.contains(e.target))close()
}
const events=[[document,'pointerdown',outside],[document,'folio-menu',dismiss],[document,'keydown',key],[window,'resize',dismiss],[document,'scroll',scroll]]
onMounted(()=>events.forEach(([t,n,h])=>t.addEventListener(n,h,true)))
onBeforeUnmount(()=>{clearTimeout(timer);events.forEach(([t,n,h])=>t.removeEventListener(n,h,true))})
defineExpose({open,close})
</script>

<template>
  <Teleport to=".shell" defer>
    <div v-if="point" ref="root" class="folio-menu" role="menu" :aria-label="label" @contextmenu.prevent @pointerleave="cancelHover" @mousedown.prevent>
      <template v-for="(item,i) in items" :key="i">
        <div v-if="!item" class="separator" role="separator"></div>
        <button v-else role="menuitem" tabindex="-1" :data-index="i" :disabled="item.disabled" :class="{danger:item.danger,opened:branch?.label===item.label}"
          :aria-haspopup="item.children||item.panel?'menu':undefined" :aria-expanded="item.children||item.panel?branch?.label===item.label:undefined"
          @pointerenter="hover(item,$event)" @click="run(item,$event)">
          <component :is="item.icon"/>{{item.label}}<kbd v-if="item.shortcut">{{item.shortcut}}</kbd>
          <ChevronRight v-if="item.children||item.panel" class="tick"/>
        </button>
      </template>
    </div>
    <div v-if="point && branch" ref="sub" :key="branch.label" class="folio-menu child-menu" :class="{'context-panel color-panel':branch.panel==='font'||branch.panel==='highlight'}"
      role="menu" :aria-label="branch.label" @pointerenter="cancelHover" @mousedown="!$event.target.closest('input') && $event.preventDefault()" @contextmenu.prevent>
      <button v-for="item in branch.children" :key="item.label" tabindex="-1" :role="item.active==null?'menuitem':'menuitemcheckbox'" :aria-checked="item.active"
        :disabled="item.disabled" @click="run(item,$event)">
        <component v-if="item.icon" :is="item.icon"/>{{item.label}}<kbd v-if="item.shortcut">{{item.shortcut}}</kbd><Check v-if="item.active" class="tick"/>
      </button>
      <slot :panel="branch.panel"/>
    </div>
  </Teleport>
</template>

<style>
.folio-menu{position:fixed;visibility:hidden;z-index:30;background:var(--paper);color:var(--text);width:min(240px,calc(100vw - 12px));max-height:calc(100dvh - 12px);overflow:auto;scrollbar-width:thin;padding:6px;border:1px solid var(--edge);border-radius:12px;box-shadow:0 3px 8px #0001,0 12px 32px #0002}
.folio-menu.child-menu{z-index:31}
.folio-menu>button{width:100%;height:36px;font-size:13.5px;justify-content:flex-start;gap:10px;font-weight:450;padding:0 9px}
.folio-menu svg{width:16px;height:16px}
.folio-menu kbd{margin-left:auto;font:12px system-ui;color:var(--muted)}
.folio-menu kbd+.tick{margin-left:0}
.folio-menu>button:is(:hover,:focus-visible,.opened):not(:disabled){background:var(--hover)}
.folio-menu>button[aria-checked=true],.folio-menu .danger{color:var(--accent)}
.folio-menu button:disabled{opacity:.42;cursor:default}
.folio-menu{animation:folio-arrive 140ms ease-out;overscroll-behavior:contain}
.folio-menu>button:focus-visible{outline-offset:-2px}
.folio-menu .custom-row button{flex:none;width:auto}
@keyframes folio-arrive{from{opacity:0;transform:scale(.98)}to{opacity:1;transform:none}}
@media(prefers-reduced-motion:reduce){.folio-menu{animation:none}}
@media(pointer:coarse),(max-width:740px){.folio-menu>button{height:40px}}
</style>
