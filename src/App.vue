<script setup>
import { computed, ref, onMounted, nextTick, onUnmounted } from 'vue'
import { Plus, Layers, Pin, Hash, Search, ArrowDownWideNarrow, X, Moon, Sun, PanelLeft,
  ChevronLeft, Pencil, Trash2, Check, Maximize2, Minimize2, Image, FileText, Menu,
  CircleHelp, ArrowUpAZ, Copy, CheckCheck, SquarePen } from '@lucide/vue'
import ContextMenu from './ContextMenu.vue'
import {duplicateData} from './cards'
import {BookOpen,PinOff,Files,Ellipsis} from '@lucide/vue'
import NoteBody from './NoteBody.vue'
import {plain,alignments} from './document'
import { ListTree, ArrowUp } from '@lucide/vue'
import { request } from './api.js'

const notes = ref([]), selected = ref(null), draft = ref(null)
const query = ref(''), filter = ref('All notes'), alphabetical = ref(false)
const loading = ref(true), busy = ref(false), error = ref(''), toast = ref('')
const dark = ref(localStorage.getItem('theme') === 'dark')
const mobileRead = ref(false), drawer = ref(false), focus = ref(false), collapsed = ref(false)
const titleInput = ref(), searchBox = ref(), dialog = ref(), modal = ref(''), viewport = ref()
const preview = ref(false)
const font = ref(localStorage.getItem('folioFont') === 'serif' ? 'serif' : 'sans')
const size = ref(['small','normal','large'].includes(localStorage.getItem('folioSize')) ? localStorage.getItem('folioSize') : 'normal')
const narrow = ref(localStorage.getItem('folioNarrow') === 'yes')
const savedAlign=localStorage.getItem('folioAlignment')
const alignment=ref(alignments.includes(savedAlign) && savedAlign || 'left')
const spacingPresets = [1.15, 1.5, 1.75, 2]
const savedSpacing = Number(localStorage.getItem('folioLineSpacing'))
const spacing = ref(savedSpacing >= 1 && savedSpacing <= 3 ? Number(savedSpacing.toFixed(2)) : 1.75)
function updateSpacing(input) {
  if (input.validity.valid) preference('LineSpacing', input.valueAsNumber)
}
function preference(key,value) {
  localStorage.setItem('folio'+key,value)
  if (key === 'Font') font.value = value
  if (key === 'Size') size.value = value
  if (key === 'Narrow') narrow.value = value === 'yes'
  if (key === 'Alignment') alignment.value=value
  if (key === 'LineSpacing') spacing.value = value
}
const headings = computed(() => plain(current.value?.content || '').split(/\r?\n/).filter(line=>/^#{1,3} /.test(line)).map(line=>line.replace(/^#{1,3} /,'')))
function jump(index) {
  dialog.value.close()
  if (index < 0) viewport.value.scrollTop = 0
  else viewport.value.querySelectorAll('.reader h1,.reader h2,.reader h3')[index]?.scrollIntoView({block:'start'})
}
function excerpt(value) {
  return plain(value).slice(0,400).replace(/^(#{1,3} |- )/gm,'').replace(/\s+/g,' ').trim()
}
function changeContent(content) {
  if (!draft.value) {
    preview.value = false
    draft.value = {...active.value}
  }
  draft.value.content = content
}
let toastTimer
const tags = computed(() => [...new Set(notes.value.map(n => n.tag).filter(Boolean))].sort())
const pinned = computed(() => notes.value.filter(n => n.pinned))
const scope = computed(() => filter.value === 'Pinned' ? pinned.value :
  filter.value === 'All notes' ? notes.value : notes.value.filter(n => '#' + n.tag === filter.value))
const matches = computed(() => {
  const q = query.value.trim().toLowerCase()
  return scope.value.filter(n => (n.title + ' ' + plain(n.content) + ' ' + n.tag).toLowerCase().includes(q))
    .sort((a,b) => b.pinned-a.pinned || (alphabetical.value ? a.title.localeCompare(b.title) : b.updated-a.updated || b.id-a.id))
})
const active = computed(() => matches.value.find(n => n.id === selected.value) || matches.value[0])
const current = computed(() => draft.value || active.value)
const words = computed(() => plain(current.value?.content || '').match(/[\p{L}\p{N}]+/gu)?.length || 0)
function date(time, long=false) {
  const d = new Date(time)
  if (!long && d.toDateString() === new Date().toDateString()) return 'Today'
  return d.toLocaleDateString('en-US', {month:long?'long':'short',day:'numeric',year:long?'numeric':undefined})
}
function notify(message) {
  toast.value = message
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => toast.value = '', 2300)
}
function theme() {
  dark.value = !dark.value
  localStorage.setItem('theme', dark.value ? 'dark':'light')
}
function reset() {
  error.value = ''
  if (viewport.value) viewport.value.scrollTop = 0
}
const cardMenu=ref(),cardId=ref(null),deleting=ref(null)
const deleteTarget=computed(()=>notes.value.find(n=>n.id===deleting.value))
function confirmDelete(note){
  if(!note||draft.value||busy.value)return
  deleting.value=note.id
  show('delete')
}
function openCard(e,n,more=false){
  if((!more && e.shiftKey) || busy.value || draft.value)return
  cardId.value=n.id
  cardMenu.value.open(e,more)
}
async function duplicate(note){
  const previous=active.value?.id
  busy.value=true
  try{
    const row=await request('','POST',duplicateData(note,notes.value))
    notes.value.unshift(row)
    selected.value=previous
    notify('Note duplicated')
  }catch(e){notify(e.message+' Please retry.')}
  finally{busy.value=false}
}
const cardActions=computed(()=>{
  const note=notes.value.find(n=>n.id===cardId.value)
  if(!note)return []
  const action=(label,icon,fn,danger=false)=>({label,icon,danger,run(){
    if(!draft.value && !busy.value && notes.value.includes(note))fn(note)
  }})
  return [
    action('Open',BookOpen,choose),action('Edit',Pencil,n=>{choose(n);edit(n)}),null,
    action(note.pinned?'Unpin':'Pin',note.pinned?PinOff:Pin,n=>save({...n,pinned:+!n.pinned},true)),
    action('Duplicate',Files,duplicate),null,action('Delete',Trash2,confirmDelete,true)
  ]
})
function choose(note) {
  if (draft.value || busy.value) return
  selected.value = note.id
  mobileRead.value = true
  reset()
}
function browse(label) {
  if (draft.value || busy.value) return
  filter.value = label
  selected.value = null
  query.value = ''
  drawer.value = mobileRead.value = false
  reset()
}
async function load() {
  loading.value = true
  reset()
  try { notes.value = await request() }
  catch { error.value = 'Could not load your notes. Check your connection and retry.' }
  finally { loading.value = false }
}
async function edit(note) {
  if (busy.value || draft.value || loading.value) return
  preview.value = false
  draft.value = note ? {...note} : {title:'',content:'',tag:filter.value.startsWith('#') ? filter.value.slice(1) : '',cover:0,pinned:+(filter.value==='Pinned')}
  mobileRead.value = true
  drawer.value = false
  reset()
  await nextTick()
  titleInput.value?.focus()
}
function cancel() {
  if (!draft.value.id) mobileRead.value = focus.value = false
  draft.value = null
  reset()
}
function show(type) {
  modal.value = type
  nextTick(() => dialog.value.showModal())
}
async function save(data, pinOnly=false) {
  if (busy.value || (pinOnly && draft.value)) return
  const previous=active.value?.id
  if (!data.title.trim() || !plain(data.content).replace(/^(#{1,3} |- )/gm,'').trim()) {
    error.value = 'Add a title and some text before saving.'
    return
  }
  busy.value = true
  error.value = ''
  try {
    const row = await request(data.id ? '/' + data.id : '', data.id ? 'PUT' : 'POST', data)
    notes.value = [row, ...notes.value.filter(n => n.id !== row.id)]
    if ((!pinOnly || previous===row.id) && !matches.value.some(n=>n.id===row.id)) browseAfterSave()
    selected.value = pinOnly ? previous : row.id
    draft.value = null
    if (!pinOnly) reset()
    notify(pinOnly ? (row.pinned ? 'Note pinned' : 'Note unpinned') : 'Note saved')
  } catch (e) { error.value = e.message + ' Please retry.' }
  finally { busy.value = false }
}
function browseAfterSave() {
  filter.value = 'All notes'
  query.value = ''
}
async function erase() {
  const id = deleteTarget.value?.id
  if(!id || draft.value || busy.value)return
  const isCurrent=active.value?.id===id
  busy.value = true
  dialog.value.close()
  try {
    await request('/' + id,'DELETE')
    notes.value = notes.value.filter(n => n.id !== id)
    if (!scope.value.length) browseAfterSave()
    if(isCurrent){
      mobileRead.value = focus.value = false
      reset()
    }
    notify('Note deleted')
  } catch (e) { error.value = e.message }
  finally { busy.value = false }
}
async function copy() {
  try {
    await navigator.clipboard.writeText(active.value.title + '\n\n' + plain(active.value.content))
    notify('Copied to clipboard')
  } catch { notify('Clipboard unavailable. Select the text to copy.') }
}
function shortcuts(e) {
  if (modal.value && dialog.value.open || busy.value) return
  if (e.key === 'Escape') { drawer.value = focus.value = false }
  if (!e.ctrlKey && !e.metaKey) return
  const k = e.key.toLowerCase()
  if (k === 's' && draft.value) { e.preventDefault(); save(draft.value) }
  if (k === 'k' && !draft.value) {
    e.preventDefault()
    focus.value = mobileRead.value = drawer.value = false
    nextTick(() => searchBox.value?.focus())
  }
}
function protect(e) {
  if (draft.value) { e.preventDefault(); e.returnValue = true }
}
onMounted(() => {
  load()
  window.addEventListener('keydown', shortcuts)
  window.addEventListener('beforeunload', protect)
})
onUnmounted(() => {
  clearTimeout(toastTimer)
  window.removeEventListener('keydown', shortcuts)
  window.removeEventListener('beforeunload', protect)
})
</script>

<template>
<div class="shell" :class="[size, font, {dark,collapsed,focus,drawer,narrow,reading:mobileRead}]">
  <button v-if="drawer" class="veil" aria-label="Close menu" @click="drawer=false"></button>
  <aside>
    <div class="brand"><img src="/folio.svg" alt="">Folio<button class="icon compact" aria-label="Close sidebar" @click="drawer=false"><X/></button></div>
    <button class="primary new" :disabled="!!draft || busy || loading" @click="edit()"><SquarePen/>New note</button>
    <nav aria-label="Library" :inert="!!draft || busy">
      <small>Library</small>
      <button v-for="(count,label) in {'All notes':notes.length,Pinned:pinned.length}" :key="label"
        :class="{chosen:filter===label}" @click="browse(label)">
        <Layers v-if="label==='All notes'"/><Pin v-else/>{{ label }}<span>{{ count }}</span>
      </button>
      <small v-if="tags.length">Tags</small>
      <button v-for="(tag,i) in tags" :key="tag" :class="{chosen:filter==='#'+tag}" @click="browse('#'+tag)">
        <Hash :class="'color'+i%4"/><b>{{ tag }}</b><span>{{ notes.filter(n=>n.tag===tag).length }}</span>
      </button>
    </nav>
    <div class="settings">
      <button @click="theme"><Sun v-if="dark"/><Moon v-else/>{{ dark?'Light':'Dark' }} mode</button>
      <button @click="show('help')"><CircleHelp/>Help & shortcuts</button>
    </div>
  </aside>
  <section class="list" :inert="!!draft || busy || drawer">
    <header>
      <button class="icon compact" aria-label="Open menu" @click="drawer=true"><Menu/></button>
      <button class="icon wide" title="Toggle sidebar" aria-label="Toggle sidebar" @click="collapsed=!collapsed"><PanelLeft/></button>
      <h1>{{ filter }}</h1>
      <button class="icon" :title="alphabetical?'Sort by last edit':'Sort by title'" :aria-label="alphabetical?'Sort by last edit':'Sort by title'" @click="alphabetical=!alphabetical">
        <ArrowUpAZ v-if="alphabetical"/><ArrowDownWideNarrow v-else/>
      </button>
      <button class="icon accent quick" aria-label="Create note" @click="edit()"><SquarePen/></button>
    </header>
    <label class="search"><Search/><input ref="searchBox" v-model="query" placeholder="Search notes" aria-label="Search notes" @input="reset">
      <button v-if="query" class="icon" aria-label="Clear search" @click="query='';reset()"><X/></button><kbd v-else>Ctrl K</kbd>
    </label>
    <div class="scroll">
      <div v-if="loading" class="empty">Loading notes…</div>
      <div v-else-if="!matches.length" class="empty">
        <FileText/>{{ error || (query?'No matching notes':'No notes here yet') }}
        <button v-if="error" @click="load">Retry</button>
        <button v-else-if="query" @click="query=''">Clear search</button>
        <button v-else @click="edit()">New note</button>
      </div>
      <template v-for="(note,i) in matches" :key="note.id">
        <small v-if="!i || matches[i-1].pinned!==note.pinned">{{ note.pinned?'Pinned':alphabetical?'A – Z':'Recent' }}</small>
        <div class="note-card" @contextmenu="openCard($event,note)">
        <button class="row" aria-haspopup="menu" @keydown.shift.f10.prevent="openCard($event,note,true)" :class="{selected:active?.id===note.id && !draft || draft?.id===note.id}" @click="choose(note)">
          <strong><Pin v-if="note.pinned"/>{{ note.title }}</strong>
          <div>{{ excerpt(note.content) }}</div>
          <footer>{{ date(note.updated) }} <span v-if="note.tag"># {{ note.tag }}</span></footer>
        </button>
        <button class="card-more" :aria-label="'More actions for '+note.title" aria-haspopup="menu" @click="openCard($event,note,true)"><Ellipsis/></button>
        </div>
      </template>
    </div>
  </section>
  <ContextMenu ref="cardMenu" label="Note card actions" :items="cardActions"/>
  <main :inert="drawer">
    <div v-if="!current" class="empty">
      <img src="/folio.svg" alt=""><h2>{{ loading?'Opening Folio…':query?'No results':error?'Unable to open notes':'A fresh page' }}</h2>
      <button v-if="!loading && !error" class="primary" @click="edit()"><Plus/>New note</button>
    </div>
    <template v-else>
      <header class="tools">
        <button v-if="!draft" class="icon mobile" aria-label="Back to notes" @click="mobileRead=false"><ChevronLeft/></button>
        <button class="icon desktop" :title="focus?'Exit focus':'Focus mode'" aria-label="Toggle focus" @click="focus=!focus"><Minimize2 v-if="focus"/><Maximize2 v-else/></button>
        <span class="status"><CheckCheck v-if="!draft"/>{{ draft ? (draft.id?'Editing':'New note') : 'Saved' }}</span>
        <button class="icon typebtn" aria-label="Reading preferences" title="Reading preferences" @click="show('reading')">Aa</button>
        <template v-if="draft">
          <button class="icon" aria-label="Toggle landscape cover" title="Toggle landscape cover" :class="{accent:draft.cover}" @click="draft.cover=+!draft.cover"><Image/></button>
          <button :disabled="busy" @click="cancel">Cancel</button>
          <button class="primary" :disabled="busy" @click="save(draft)"><Check/>{{ busy?'Saving…':'Save' }}</button>
        </template>
        <template v-else>
          <button v-if="headings.length" class="icon" aria-label="Note outline" title="Note outline" @click="show('outline')"><ListTree/></button>
          <button class="icon" :class="{accent:active.pinned}" :aria-label="active.pinned?'Unpin':'Pin'" :title="active.pinned?'Unpin':'Pin'" :disabled="busy" @click="save({...active,pinned:+!active.pinned},true)"><Pin/></button>
          <button class="icon" aria-label="Copy note" title="Copy note" @click="copy"><Copy/></button>
          <button class="icon delete" aria-label="Delete note" title="Delete note" :disabled="busy" @click="confirmDelete(active)"><Trash2/></button>
          <button class="outline" :disabled="busy" @click="edit(active)"><Pencil/>Edit</button>
        </template>
      </header>
      <div v-if="error" class="error" role="alert">{{ error }}</div>
      <div ref="viewport" class="viewport">
        <article :inert="busy && !!draft" :style="{'--line':spacing,'--align':alignment}">
          <div class="meta">
            <template v-if="draft"><Hash/><input v-model="draft.tag" maxlength="24" aria-label="Tag" placeholder="Add tag" list="tags"><datalist id="tags"><option v-for="tag in tags" :key="tag">{{ tag }}</option></datalist></template>
            <button v-else-if="active.tag" class="chip" title="Show notes with this tag" @click="focus=false;browse('#'+active.tag)"><Hash :class="'color'+tags.indexOf(active.tag)%4"/>{{ active.tag }}</button>
            <time v-if="current.updated">{{ date(current.updated,true) }}</time>
          </div>
          <input v-if="draft" ref="titleInput" class="title" placeholder="Untitled" aria-label="Title" maxlength="120" v-model="draft.title">
          <h1 v-else class="title">{{ active.title }}</h1>
          <img v-if="current.cover" class="cover" src="/hills.svg" alt="">
          <NoteBody :alignment="alignment" :key="current.id ?? 'new'" :content="current.content" :editing="!!draft" :preview="!!draft && preview"
            @change="changeContent" @preview="preview=!preview" @notice="notify"/>
          <p v-if="draft && preview && !draft.content" class="status">Switch to Write to add text.</p>
        </article>
      </div>
      <footer class="counts"><span>{{ words }} {{ words===1?'word':'words' }} · {{ plain(current.content).length.toLocaleString() }} characters</span>
        <span v-if="draft">Select text to highlight</span><span v-else>Browser demo · No sensitive data</span></footer>
    </template>
  </main>
  <dialog ref="dialog" aria-labelledby="dialog-title">
    <template v-if="modal==='reading'">
      <h2 id="dialog-title">Reading preferences</h2>
      <small>Typeface</small>
      <div class="options"><button v-for="face in ['sans','serif']" :key="face" :aria-pressed="font===face" @click="preference('Font',face)">{{ face==='sans'?'Sans serif':'Serif' }}</button></div>
      <small>Text size</small>
      <div class="options"><button v-for="s in ['small','normal','large']" :key="s" :aria-pressed="size===s" @click="preference('Size',s)">{{ s }}</button></div>
      <small>Default alignment</small>
      <div class="options"><button v-for="a in alignments.slice(1)" :key="a" :aria-pressed="alignment===a" @click="preference('Alignment',a)">{{a}}</button></div>
      <small id="spacing-label">Line spacing</small>
      <div class="options" role="group" aria-labelledby="spacing-label">
        <button v-for="n in spacingPresets" :key="n" :aria-pressed="spacing===n"
          @click="preference('LineSpacing',n)">{{ n===2 ? '2.0' : n }}</button>
      </div>
      <div class="spacing-controls">
        <input type="range" aria-labelledby="spacing-label" min="1" max="3" step="0.01"
          :value="spacing" @input="updateSpacing($event.target)">
        <label for="custom-spacing">Custom</label>
        <input id="custom-spacing" type="number" inputmode="decimal" min="1" max="3" step="0.01"
          required :value="spacing" aria-describedby="spacing-hint" @input="updateSpacing($event.target)"
          @blur="$event.target.value=spacing" @keydown.enter.prevent="$event.target.blur()">
      </div>
      <div id="spacing-hint">1.00 – 3.00</div>
      <small>Page width</small>
      <div class="options"><button :aria-pressed="narrow" @click="preference('Narrow','yes')">Narrow</button><button :aria-pressed="!narrow" @click="preference('Narrow','no')">Standard</button></div>
      <footer><button class="primary" @click="dialog.close()">Done</button></footer>
    </template>
    <template v-else-if="modal==='outline'">
      <h2 id="dialog-title">Note outline</h2>
      <div class="jump">
        <button @click="jump(-1)"><ArrowUp/>Back to top</button>
        <button v-for="(heading,i) in headings" :key="i" @click="jump(i)"><Hash/>{{ heading || 'Untitled section' }}</button>
      </div>
      <footer><button @click="dialog.close()">Close</button></footer>
    </template>
    <template v-else-if="modal==='delete'">
      <h2 id="dialog-title">Delete note?</h2>
      <p>“{{ deleteTarget?.title }}” will be permanently deleted. This can’t be undone.</p>
      <footer><button autofocus @click="dialog.close()">Cancel</button><button class="primary" @click="erase">Delete</button></footer>
    </template>
    <template v-else>
      <h2 id="dialog-title">Using Folio</h2>
      <p>Notes belong to this browser’s demo cookie for up to 90 days. Clearing cookies loses access. Avoid sensitive information.</p>
      <p>Right-click in the editor to format text or insert a divider, date or time. Right-click a note to manage it. On touch screens, use More actions. Hold Shift while right-clicking for the browser menu. Changes stay in a draft until you save.</p>
      <p>Ctrl / ⌘ K · Search<br>Ctrl / ⌘ S · Save while editing<br>Esc · Leave focus mode</p>
      <footer><button class="primary" @click="dialog.close()">Got it</button></footer>
    </template>
  </dialog>
  <div v-if="toast" class="toast" role="status">{{ toast }}</div>
</div>
</template>
