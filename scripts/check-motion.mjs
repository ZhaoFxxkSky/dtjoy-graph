// Inspect actual WebGL attributes after each render. This correctness check does not measure throughput.
import { mkdir, writeFile } from 'node:fs/promises'
import { cpus } from 'node:os'
import { resolve } from 'node:path'
import { chromium } from '@playwright/test'
import { createServer } from 'vite'

const port = Number(process.env.DTJOY_TEST_PORT ?? 5354)
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid test port')
const channel = process.env.PLAYWRIGHT_CHANNEL || undefined
const url = 'http://127.0.0.1:' + port + '/?lang=zh&stress=8333&worker=1&layout=force&bench=stream'
const viewport = { width: 1440, height: 900 }
const server = await createServer({
  configFile: resolve('demo/vite.config.ts'), configLoader: 'runner', cacheDir: resolve('node_modules/.cache/vite-motion'),
  server: { host: '127.0.0.1', port, strictPort: true, hmr: false, watch: null, open: false },
})
let browser
const errors = [], warnings = []
try {
  await server.listen()
  console.log('Isolated Vite listening on', server.httpServer.address().port)
  browser = await chromium.launch({ channel, headless: true })
  console.log(channel || 'chromium', browser.version())
  const page = await browser.newPage({ reducedMotion: 'no-preference', viewport })
  page.on('pageerror', e => { errors.push(e.message); console.error(e.message) })
  page.on('console', msg => {
    const content = msg.text()
    if (msg.type() === 'error') { errors.push(content); console.error(content) }
    else if (msg.type() === 'warning' && warnings.length < 12) warnings.push(content.slice(0, 380))
    else if (content.startsWith('MOTION ')) console.log(content)
  })
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 })
  await page.waitForFunction(() => window.strata?.layoutInfo?.pending === false && window.strataRipple, null, { timeout: 150000 })
  const check = page.evaluate(async () => {
    const s = window.strata, ripple = window.strataRipple
    const c = s.core, renderer = c.renderer, gl = renderer.gl.getContext()
    const ext = gl.getExtension('WEBGL_debug_renderer_info')
    const webgl = {
      version: gl.getParameter(gl.VERSION),
      renderer: ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER),
      drawingBuffer: [gl.drawingBufferWidth, gl.drawingBufferHeight],
      noPreference: matchMedia('(prefers-reduced-motion: no-preference)').matches,
    }
    const ensure = (ok, message) => { if (!ok) throw new Error(message) }
    const round = x => +x.toFixed(6)
    const tick = () => new Promise((resolve, reject) => {
      const timer = setTimeout(() => { off(); reject(new Error('No WebGL tick within 15s')) }, 15000)
      const off = s.on('tick', time => { off(); clearTimeout(timer); resolve(time) })
    })
    const pixels = () => {
      const width = 192, height = 128, rgba = new Uint8Array(width * height * 4)
      gl.readPixels((gl.drawingBufferWidth - width) >> 1, (gl.drawingBufferHeight - height) >> 1, width, height, gl.RGBA, gl.UNSIGNED_BYTE, rgba)
      let min = 255, max = 0, sum = 0
      for (let i=0; i<rgba.length; i+=4) {
        const brightness = (rgba[i] + rgba[i+1] + rgba[i+2]) / 3
        min = Math.min(min, brightness)
        max = Math.max(max, brightness)
        sum += brightness
      }
      return { width, height, min: round(min), max: round(max), mean: round(sum / (width * height)), glError: gl.getError() }
    }
    ensure(webgl.noPreference && !s.reducedMotion, 'Unexpected reduced-motion mode')
    ensure(s.data.nodes.length === 10000 && s.layoutInfo.worker && !s.layoutInfo.error, 'Initial Worker layout failed')
    const initial = { nodes: s.data.nodes.length, edges: c.model.base.edges.length, strategy: s.layoutInfo.strategy, worker: s.layoutInfo.worker, observedEntering: s.transitioning }
    console.log('MOTION initial', JSON.stringify({ initial, webgl }))
    while (s.transitioning) await tick()
    // Wait for the initial layer pose to settle before taking an exact Float32 world-space baseline.
    let settle = 0
    while (!c.looks || renderer.scales.some((v, i) => Math.abs(v - renderer.goalScale(i)) > 1e-12)) {
      ensure(++settle <= 300, 'Layer scales did not settle')
      await tick()
    }
    await tick()
    const old = c.model.base.nodes.map(({id}, i) => ({
      id, x: c.looks.nodes[i].x, z: c.looks.nodes[i].z,
      wx: renderer.world[i*3], wz: renderer.world[i*3 + 2],
    }))
    const snapshot = s.data
    const table = snapshot.nodes.find(n => n.id === 't0')
    const appended = Array.from({length:16}, (_, i) => ({ ...table, id:'batch' + i, label:'batch' + i }))
    const links = appended.map(({id}, i) => ({source:id, target:i ? 'batch' + (i-1) : 't0', type:'fk'}))
    const next = { ...snapshot, nodes:snapshot.nodes.concat(appended), relations:snapshot.relations.concat(links) }
    console.log('MOTION entrance and layer pose settled', settle)
    const issues = s.setData(next, { cooperative:true })
    await s.ready()
    const model = c.model
    const chain = {
      nodes: model.base.nodes.length, edges: model.base.edges.length, strategy:s.layoutInfo.strategy,
      cooperative:s.layoutInfo.cooperative, worker:s.layoutInfo.worker, issues:issues.length,
      scheduledNodes:c.morph?.change?.nodes.size, scheduledEdges:c.morph?.change?.edges.length,
      durationSeconds:c.morph?.duration,
    }
    console.log('MOTION committed', JSON.stringify(chain))
    ensure(s.data === next && s.transitioning && chain.nodes === 10016 && chain.strategy === 'insert', 'Expected local animated insertion')
    const {start, duration} = c.morph
    const indexes = appended.map(node => model.index.get(node.id))
    const edgeIndexes = model.base.edges.map((e, i) => indexes.includes(e.s) ? i : -1).filter(i => i >= 0)
    ensure(edgeIndexes.length === 16, 'Missing chain edge')
    const oldIndexes = old.map(p => model.index.get(p.id))
    const previous = new Map(), movedOnScreen = new Set(), grownEdges = new Set(), changingShaderCenters = new Set()
    const samples = []
    const motion = {
      observedTicks: 0, oldNodesCheckedPerTick: old.length,
      maxOldModelDriftCount: 0, maxOldLiveDriftCount: 0, maxOldWorldXZDriftCount: 0,
      maxNodeBufferMismatchCount: 0, maxEdgeEndpointMismatchCount: 0, oldPartiallyDrawnEdges: 0,
    }
    let nextSample = 0, middleBuffer = null
    const addedEdgeSet = new Set(edgeIndexes)
    do {
      await tick()
      motion.observedTicks++
      const u = Math.min(1, (c.time - start) / duration)
      const looks = c.looks
      const attrs = renderer.nodes.geo.attributes
      const centers = attrs.iCenter.array
      let modelDrift = 0, liveDrift = 0, worldDrift = 0, centerDrift = 0, inaccurateEnds = 0
      for (let j=0; j<old.length; j++) {
        const p=old[j], i=oldIndexes[j], q=model.layout.nodes.get(p.id), l=looks.nodes[i]
        if (!q || p.x !== q.x || p.z !== q.z) modelDrift++
        if (!l || p.x !== l.x || p.z !== l.z) liveDrift++
        if (p.wx !== centers[i*3] || p.wz !== centers[i*3 + 2]) worldDrift++
      }
      for (let i=0; i<looks.nodes.length; i++) {
        const l=looks.nodes[i], sc=renderer.scales[l.layer]
        if (centers[3*i] !== Math.fround(sc*l.x) || centers[3*i+2] !== Math.fround(sc*l.z)) centerDrift++
      }
      let drawn=0, partial=0
      const attrsEdge = renderer.edges.geo.attributes
      for (let j=0; j<looks.edges.length; j++) {
        const e=looks.edges[j]
        if (!addedEdgeSet.has(j) && e.progress !== 1) partial++
        if (!e.visible || e.alpha <= 0.003) continue
        const {s:a,t:b} = model.base.edges[j]
        if (addedEdgeSet.has(j)) {
          const progress = attrsEdge.iFlow.getX(drawn)
          if (progress > 0 && progress < 1 && attrsEdge.iFlow.getY(drawn) === 1) grownEdges.add(j)
          if (attrsEdge.iA.getX(drawn) !== centers[a*3] || attrsEdge.iA.getZ(drawn) !== centers[a*3+2] ||
              attrsEdge.iB.getX(drawn) !== centers[b*3] || attrsEdge.iB.getZ(drawn) !== centers[b*3+2]) inaccurateEnds++
        }
        drawn++
      }
      motion.maxOldModelDriftCount = Math.max(motion.maxOldModelDriftCount, modelDrift)
      motion.maxOldLiveDriftCount = Math.max(motion.maxOldLiveDriftCount, liveDrift)
      motion.maxOldWorldXZDriftCount = Math.max(motion.maxOldWorldXZDriftCount, worldDrift)
      motion.maxNodeBufferMismatchCount = Math.max(motion.maxNodeBufferMismatchCount, centerDrift)
      motion.maxEdgeEndpointMismatchCount = Math.max(motion.maxEdgeEndpointMismatchCount, inaccurateEnds)
      motion.oldPartiallyDrawnEdges = Math.max(motion.oldPartiallyDrawnEdges, partial)
      let visible = 0
      for (const i of indexes) {
        const node=looks.nodes[i], p=model.layout.nodes.get(model.base.nodes[i].id)
        const alpha=attrs.iParams.getY(i)
        if (alpha > 0) visible++
        if (alpha > 0 && node.scale > 0 && node.scale < 1 && node.visible && (node.x !== p.x || node.z !== p.z)) movedOnScreen.add(i)
        const prior = previous.get(i)
        if (prior && prior.alpha > 0 && alpha > 0 && u < 1 && (prior.x !== centers[i*3] || prior.z !== centers[i*3+2])) changingShaderCenters.add(i)
        previous.set(i, {x:centers[i*3],z:centers[i*3+2],alpha})
      }
      if (u >= nextSample || !s.transitioning) {
        const sample = i => ({x:round(centers[i*3]),z:round(centers[i*3+2]),alpha:round(attrs.iParams.getY(i)),size:round(attrs.iSize.getX(i))})
        samples.push({ elapsedFraction:round(u), visibleAdditions:visible, batch0:sample(indexes[0]),batch15:sample(indexes[15]),firstEdgeProgress:round(looks.edges[edgeIndexes[0]].progress) })
        nextSample += 0.25
      }
      if (!middleBuffer && u >= 0.45 && u < 0.75) middleBuffer = pixels()
    } while (s.transitioning)
    Object.assign(motion, {
      visibleIntermediateNodes:movedOnScreen.size, changingVisibleNodeInstanceCenters:changingShaderCenters.size,
      addedEdgesObservedGrowingFromTarget:grownEdges.size, samples,
    })
    const settled = () => ({
      transitioning:s.transitioning,
      wrongPosition:c.looks.nodes.filter((l,i) => { const p=model.layout.nodes.get(model.base.nodes[i].id);return l.x!==p.x || l.z!==p.z }).length,
      wrongScale:c.looks.nodes.filter(l => l.scale !== 1).length,
      incompleteEdges:c.looks.edges.filter(e => e.progress !== 1).length,
    })
    const final = settled()
    console.log('MOTION insertion ended', JSON.stringify({ ...motion, samples:undefined, final, middleBuffer }))
    const wave={ started:ripple.play('t0',{duration:2.8,maxHops:4,direction:'incoming'}) }
    ensure(wave.started && ripple.playing, 'Ripple did not start')
    const startWave = c.time
    do { await tick() } while (c.time-startWave < 0.22 && ripple.playing)
    Object.assign(wave,{
      observedPlaying:ripple.playing,
      marks:c.looks.extra.marks.length,
      partialMarks:c.looks.extra.marks.filter(m=>m.progress>0 && m.progress<1 && m.alpha>0.003).length,
      plateRipples:c.looks.ripples.length,
      rootScale:round(c.looks.nodes[model.index.get('t0')].scale),
    })
    s.setMotion(false)
    wave.stoppedImmediately = !ripple.playing
    await tick()
    wave.residualMarks=c.looks.extra.marks.length
    wave.residualRipples=c.looks.ripples.length
    wave.blockedWhileDisabled = !ripple.play('t0')
    s.setMotion(true)
    const replay = { started:s.replayEntrance(1.15) }
    await tick()
    replay.intermediateNodes = c.looks.nodes.filter(n => n.scale < 1).length
    replay.observedEntering = s.transitioning
    s.setMotion(false)
    await tick()
    replay.afterInterrupt = settled()
    const finalBuffer = pixels()
    webgl.contextLost = gl.isContextLost()
    webgl.middleBuffer = middleBuffer
    webgl.finalBuffer = finalBuffer
    console.log('MOTION ripple and replay', JSON.stringify({ wave, replay }))
    return { webgl, initial, chain, motion, final, wave, replay }
  })
  const result = await Promise.race([check, new Promise((_, reject) => setTimeout(() => reject(new Error('Acceptance timed out')), 300000).unref())])
  const {webgl,chain,initial,motion,final,wave,replay} = result
  const atRest = state => !state.transitioning && !state.wrongPosition && !state.wrongScale && !state.incompleteEdges
  const checks = {
    webgl: !webgl.contextLost && [webgl.middleBuffer,webgl.finalBuffer].every(p=>p && !p.glError && p.max>p.min),
    workerAndInsertion: initial.worker && chain.cooperative && !chain.worker && !chain.issues && chain.scheduledNodes===16 && chain.scheduledEdges===16,
    stableOriginal: !motion.maxOldModelDriftCount && !motion.maxOldLiveDriftCount && !motion.maxOldWorldXZDriftCount && !motion.oldPartiallyDrawnEdges,
    addedNodes: motion.visibleIntermediateNodes===16 && motion.changingVisibleNodeInstanceCenters===16 && !motion.maxNodeBufferMismatchCount,
    addedEdges: motion.addedEdgesObservedGrowingFromTarget===16 && !motion.maxEdgeEndpointMismatchCount,
    completed: atRest(final),
    wave: wave.started && wave.observedPlaying && wave.partialMarks>0 && wave.plateRipples>0 && wave.stoppedImmediately && wave.blockedWhileDisabled && !wave.residualMarks && !wave.residualRipples,
    interrupted: replay.started && replay.observedEntering && replay.intermediateNodes>0 && atRest(replay.afterInterrupt),
    noBrowserErrors: !errors.length,
  }
  const report = {
    browser:channel || 'chromium',version:browser.version(),platform:process.platform,cpu:cpus()[0].model,headless:true,viewport,
    reducedMotion:'no-preference', query:new URL(url).search, runs:1,
    methodology:'Post-render ticks on a live WebGL canvas. Node and edge samples use Three.js instance attributes. Pixel summaries use WebGL readPixels on the central rectangle and establish a nonempty frame, not individual node visibility. Old x/z checks are by stable node id after layer scales settle. Tick count is a coverage measure only.',
    ...result, errors, warnings, checks, passed:Object.values(checks).every(Boolean),
  }
  console.log(JSON.stringify({ checks, warnings, errors, passed:report.passed }))
  await mkdir('artifacts', { recursive: true })
  const output = report.passed ? 'benchmark-motion-10000.json' : 'benchmark-motion-10000-failure.json'
  await writeFile(resolve('artifacts', output), JSON.stringify(report, null, 2) + '\n')
  if (!report.passed) process.exitCode=1
} finally {
  await browser?.close()
  await server.close()
}
