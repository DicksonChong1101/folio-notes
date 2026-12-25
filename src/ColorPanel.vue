<script setup>
import {ref} from 'vue'
import {Check} from '@lucide/vue'
import {palettes,swatch,validHex,colors} from './colors'
const props=defineProps({kind:String,current:String,recent:Array})
const emit=defineEmits(['apply'])
const hex=ref(colors(props.kind,props.current || props.recent[0] || '0')[0])
</script>
<template>
  <small>{{kind==='font'?'Font color':'Highlight color'}}</small>
  <button @click="emit('apply',null)">{{kind==='font'?'Reset font color':'Remove highlight'}}</button>
  <div v-for="group in ['Palette','Recent']" :key="group">
    <small v-if="group==='Recent' && recent.length">Recent</small>
    <div class="swatches">
      <button v-for="v in (group==='Palette'?palettes[kind].map((_,i)=>String(i)):recent)" :key="v"
        :title="palettes[kind][v]?.[0] || v" :aria-label="group+' '+(palettes[kind][v]?.[0] || v)"
        :aria-pressed="current===v" :style="swatch(kind,v)" @click="emit('apply',v)">
        <Check v-if="current===v"/>
      </button>
    </div>
  </div>
  <small>Custom color</small>
  <form class="custom-row" @submit.prevent="validHex(hex) && emit('apply',hex.toUpperCase())">
    <input type="color" aria-label="Color picker" :value="validHex(hex)?hex:'#000000'" @input="hex=$event.target.value">
    <input v-model.trim="hex" aria-label="HEX" placeholder="#RRGGBB" pattern="#[a-fA-F0-9]{6}" required>
    <button :disabled="!validHex(hex)">Apply</button>
  </form>
  <div v-if="!validHex(hex)" role="alert">Use #RRGGBB</div>
</template>