export const palettes={
  font:[
    ['Red','#B83A3A','#FF9797'],['Orange','#AD5015','#FFB380'],
    ['Green','#24734A','#80DCAA'],['Blue','#285DA8','#91BEFF'],
    ['Purple','#7543A7','#D6ACFF'],['Pink','#B03970','#FF9ACA'],
    ['Grey','#646970','#C7CBD3']
  ],
  highlight:[
    ['Soft Yellow','#FFF0A8','#514322'],['Mint Green','#CDEED8','#1E4936'],
    ['Sky Blue','#CFE5FF','#233F60'],['Lavender','#E6D8FA','#44335C'],
    ['Rose Pink','#FFD6DF','#572E40'],['Peach','#FFDFC2','#563621'],
    ['Grey','#E5E7EB','#383D47']
  ]
}
export const validHex=value=>/^#[0-9a-f]{6}$/i.test(value)
export function colors(kind,value){
  if(validHex(value)) return [value,value]
  return palettes[kind][Number(value)]?.slice(1) || ['currentColor','currentColor']
}
export function swatch(kind,value){
  const [light,dark]=colors(kind,value)
  return {'--light-ink':light,'--dark-ink':dark}
}
export function luminance(hex){
  const [r,g,b]=hex.slice(1).match(/../g).map(pair=>{
    const c=parseInt(pair,16)/255
    return c<=.04045 ? c/12.92 : ((c+.055)/1.055)**2.4
  })
  return .2126*r+.7152*g+.0722*b
}
export function readable(fg,bg){
  const l=luminance(bg),f=luminance(fg)
  if((Math.max(l,f)+.05)/(Math.min(l,f)+.05)>=4.5) return fg
  const end=l>.179 ? 0 : 255
  for(let i=1;i<=20;i++){
    const hex='#'+fg.slice(1).match(/../g).map(pair=>Math.round(parseInt(pair,16)*(1-i/20)+end*i/20).toString(16).padStart(2,'0')).join('')
    const v=luminance(hex)
    if((Math.max(l,v)+.05)/(Math.min(l,v)+.05)>=4.5) return hex
  }
  return fg
}
export function colorDOM(kind,value){
  const [a,b]=colors(kind,value)
  if(kind==='highlight'){
    const ink=bg=>luminance(bg)>.179?'#101010':'#fff'
    const overrides=palettes.font.map(([,l,d],i)=>';--mix'+i+':'+readable(l,a)+';--night'+i+':'+readable(d,b)).join('')
    return ['mark',{style:'--hl:'+a+';--hl-dark:'+b+';--on-hl:'+ink(a)+';--on-hl-dark:'+ink(b)+overrides,
      'data-hl':value},0]
  }
  const light=validHex(value)?a:'var(--mix'+value+','+a+')'
  const dark=validHex(value)?b:'var(--night'+value+','+b+')'
  return ['span',{class:'font-ink',style:'--fg:'+light+';--fg-dark:'+dark,'data-fg':value},0]
}
