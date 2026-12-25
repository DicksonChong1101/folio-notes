import {DOMParser,DOMSerializer,Fragment,Slice} from 'prosemirror-model'
import {schema,plain} from './document.js'

// Parse an inert template through an allowlist. Never mount clipboard HTML.
const rules=[
  ...['strong:bold','b:bold','em:italic','i:italic','u:underline','strike:strike','s:strike','del:strike'].map(pair=>{
    const [tag,mark]=pair.split(':')
    return {tag,mark}
  }),
  {tag:'hr',node:'divider'},
  {tag:'mark',mark:'highlight',getAttrs:el=>color(el.dataset.hl)||{}},
  {tag:'span[data-fg]',mark:'font',getAttrs:el=>color(el.dataset.fg)},
  {tag:'script,style,object,svg,iframe,template,video,audio,canvas',ignore:true},
  ...['p.bullet:bullet','li:bullet','p:paragraph','h1:h1','h2:h2','h3:h3'].map(pair=>{
    const [tag,node]=pair.split(':')
    return {tag,node,getAttrs:el=>{
      const {textAlign,lineHeight}=el.style
      return {align:['left','center','right','justify'].includes(textAlign)?textAlign:null,
        spacing:+lineHeight>=1 && +lineHeight<=3?Number(Number(lineHeight).toFixed(2)):null}
    }}
  })
]
function color(value){return /^([0-6]|#[\da-f]{6})$/i.test(value)?{color:value}:false}
const parser=new DOMParser(schema,rules)
export function pasteContent(view,text='',html='',literal=false){
  const {state,dispatch}=view
  let slice
  if(html && !literal){
    const template=document.createElement('template')
    template.innerHTML=html.replace(/[\uFFF9\uFFFB]/g,'')
    slice=parser.parseSlice(template.content,{preserveWhitespace:true})
  }
  if(!slice?.size){
    const value=plain(text)
    if(!value)return false
    if(!literal && !/[\r\n]/.test(value)){
      dispatch(state.tr.insertText(value).scrollIntoView())
      return true
    }
    const blocks=value.split(/\r\n?|\n/).map(line=>schema.nodes.paragraph.create(null,line?schema.text(line):null))
    slice=new Slice(Fragment.fromArray(blocks),1,1)
  }
  dispatch(state.tr.replaceSelection(slice).scrollIntoView())
  return true
}
export async function writeSelection(state,api){
  const {from,to}=state.selection
  const text=state.doc.textBetween(from,to,'\n','---')
  if(!api?.write || typeof ClipboardItem==='undefined')return api.writeText(text)
  const box=document.createElement('div')
  box.append(DOMSerializer.fromSchema(schema).serializeFragment(state.selection.content().content))
  await api.write([new ClipboardItem({
    'text/plain':new Blob([text],{type:'text/plain'}),
    'text/html':new Blob([box.innerHTML],{type:'text/html'})
  })])
}
export async function readClipboard(api,literal){
  if(literal||!api?.read)return [await api.readText(),'']
  const [item]=await api.read()
  const get=async type=>item?.types.includes(type)?(await item.getType(type)).text():''
  return Promise.all([get('text/plain'),get('text/html')])
}
