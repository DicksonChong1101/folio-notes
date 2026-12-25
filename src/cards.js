export function duplicateData(note,notes){
  const titles=new Set(notes.map(n=>n.title))
  const base=note.title.replace(/ \(Copy(?: \d+)?\)$/,'')
  for(let n=1;;n++){
    const suffix=n===1?' (Copy)':' (Copy '+n+')'
    const title=base.slice(0,120-suffix.length).replace(/[\uD800-\uDBFF]$/,'').trimEnd()+suffix
    if(!titles.has(title))return {title,content:note.content,tag:note.tag,cover:note.cover,pinned:0}
  }
}