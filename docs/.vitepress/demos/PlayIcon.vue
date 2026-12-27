<script setup lang="ts">
const paths = {
  search: 'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0Zm-2 5 6 6',
  frame: 'M8 3H4a1 1 0 0 0-1 1v4m13-5h4a1 1 0 0 1 1 1v4M3 16v4a1 1 0 0 0 1 1h4m8 0h4a1 1 0 0 0 1-1v-4M7 8h10v8H7Z',
  image: 'M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2ZM3 17l5-5 4 4 5-6 4 5M9 8a1 1 0 1 1-2 0 1 1 0 1 1 2 0',
  map: 'm3 5 6-2 6 2 6-2v16l-6 2-6-2-6 2zM9 3v16m6-14v16',
  fullscreen: 'M8 3H3v5M16 3h5v5M3 16v5h5m13-5v5h-5',
  shrink: 'M3 8h5V3M21 8h-5V3M3 16h5v5m13-5h-5v5',
  present: 'M2 4h20M4 4v12h16V4M9 21l3-5 3 5m-5-14 5 3-5 3z',
  play: 'M6 4l13 8-13 8z',
  pause: 'M8 5v14m8-14v14',
  next: 'M9 5l7 7-7 7',
  prev: 'M15 5l-7 7 7 7',
  fit: 'M7 4H4v3M17 4h3v3M4 17v3h3m13-3v3h-3M8 8h8v8H8z',
  minus: 'M5 12h14',
  folder: 'M3 17V5a1 1 0 0 1 1-1h6l2 3h8a1 1 0 0 1 1 1v1M3 19l3-8h16l-3 9H4a1 1 0 0 1-1-1Z',
  save: 'M4 3h12l5 5v12a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1ZM7 3v6h9V3M7 21v-8h10v8',
  file: 'M5 3h9l5 5v13H5zM14 3v6h5M8 13h8M8 17h5',
  history: 'M3 4v6h6M3.5 9a9 9 0 1 1 .5 7M12 7v5l3 2',
  plus: 'M12 4v16M4 12h16',
  connect: 'M3 14h6v6H3zM15 4h6v6h-6zM6 14V8q0-1 1-1h8',
  inspect: 'M4 4h16v16H4zM14 4v16M7 8h4M7 12h3',
  edit: 'M4 20l1-5L17 3l4 4L9 19zM14 6l4 4',
  trash: 'M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7',
  keyboard: 'M2 5h20v14H2zM6 9h.1M10 9h.1M14 9h.1M18 9h.1M6 12h.1M10 12h.1M14 12h.1M18 12h.1M8 15h8',
  auto: 'M3 12h5l4-9 4 9h5M7 20l5-17 5 17',
  service: 'M12 2 3 7v10l9 5 9-5V7L12 2ZM3 7l9 5 9-5M12 12v10',
  app: 'M3 4h18v16H3zM3 9h18M6 6.5h.1M9 6.5h.1',
  chart: 'M4 3v17h17M8 15v-4m5 4V5m5 10V8',
  people: 'M9 4a4 4 0 1 0 .01 0M2 20c0-8 14-8 14 0m0-15a4 4 0 0 1 0 7m2 3c3 1 4 2 4 5',
  cloud: 'M6 19a5 5 0 0 1-.5-10 6.5 6.5 0 0 1 12.6 1 4.5 4.5 0 1 1 0 9H6Z',
  empty: 'M5 19 19 5',
  data: 'M4 6C4 1.5 20 1.5 20 6S4 10.5 4 6ZM4 6V18C4 22.5 20 22.5 20 18V6M4 12C4 16.5 20 16.5 20 12',
  code: 'M7.5 6.5 2 12l5.5 5.5m9-11L22 12l-5.5 5.5M14.5 4l-5 16',
  arrow: 'M6 18 18 6M7 6h11v11',
  undo: 'M9 5 3 11l6 6M3 11h10c5 0 7 2 7 8',
  redo: 'm15 5 6 6-6 6m6-6H11c-5 0-7 2-7 8',
  reset: 'M4 4v6h6M4.5 9a8 8 0 1 1 .7 7',
  check: 'M4 12l5 5L20 6',
  panel: 'M3 7h5m4 0h9M3 17h9m4 0h5M8 4v6m8 4v6',
  sun: 'M12 7a5 5 0 1 0 .01 0M12 2v1.5M12 20.5V22M2 12h1.5M20.5 12H22M5 5l1 1m12 12 1 1M5 19l1-1M18 6l1-1',
  moon: 'M20.5 14a8.9 8.9 0 0 1-10.7-11A9 9 0 1 0 20.5 14Z',
  LR: 'M3 12h18m-6-6 6 6-6 6',
  TB: 'M12 3v18m6-6-6 6-6-6',
  curve: 'M3 18C14 18 10 6 21 6',
  orthogonal: 'M3 18h9V6h9',
  layered: 'M3 9h5v6H3zM16 3h5v5h-5zM16 16h5v5h-5zM8 12h4M16 5.5h-4v13h4',
  grid: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z',
  radial: 'M12 9a3 3 0 1 0 .01 0M12 2v3m0 14v3M2 12h3m14 0h3M5 5l2 2m10 10 2 2M5 19l2-2M17 7l2-2',
  close: 'M6 6l12 12M6 18 18 6',
  download: 'M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4',
  upload: 'M12 15V3m-5 5 5-5 5 5M4 16v4h16v-4',
  copy: 'M9 9h12v12H9zM5 15H3V3h12v2',
}
defineProps<{ name: keyof typeof paths }>()
</script>

<template>
  <svg width="17" height="17" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor"
    stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
    <path :d="paths[name]" />
  </svg>
</template>
