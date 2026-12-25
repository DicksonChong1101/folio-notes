// Prefer the free edge of a selection. On touch, dock away from native handles.
export function placement(rect,box,bounds,touch){
  const {left,right,top,bottom}=bounds
  const x=Math.max(left+6,Math.min((rect.left+rect.right-box.width)/2,right-box.width-6))
  const above=rect.top-box.height-8,below=rect.bottom+8
  const low=bottom-box.height-6
  let y=above>=top+6 ? above : below
  if(touch) y=rect.bottom+8<=low || above<top+6 ? low : top+6
  if(y>low) y=rect.top-top>bottom-rect.bottom ? top+6 : low
  return {left:x+'px',top:Math.max(top+6,y)+'px'}
}