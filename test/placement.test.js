import test from 'node:test'
import assert from 'node:assert/strict'
import {placement} from '../src/placement.js'
test('selection edges, margin and mobile dock',()=>{
  const bounds={left:0,top:70,right:375,bottom:800},box={width:330,height:44}
  const rect={left:4,right:25,top:300,bottom:330}
  assert.deepEqual(placement(rect,box,bounds,false),{left:'6px',top:'248px'})
  assert.deepEqual(placement({...rect,top:78,bottom:110,right:374,left:350},box,bounds,false),{left:'39px',top:'118px'})
  assert.equal(placement(rect,box,bounds,true).top,'750px')
})