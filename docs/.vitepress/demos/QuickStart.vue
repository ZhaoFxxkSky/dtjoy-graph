<script setup lang="ts">
import { ref } from 'vue'
import type { StrataData } from 'dtjoy-graph/headless'
import { WorkspaceCanvas } from 'dtjoy-graph/vue/workspace'
import 'dtjoy-graph/vue/workspace.css'

const data: StrataData = {
  version: 2,
  layers: [
    { id: 'service', name: '业务服务' },
    { id: 'db', name: '数据表' },
  ],
  nodes: [
    { id: 'order', layer: 'service', label: '订单服务' },
    { id: 'pay', layer: 'service', label: '支付服务' },
    { id: 'ledger', layer: 'db', label: '支付流水' },
  ],
  relations: [
    { id: 'charge', source: 'order', target: 'pay', label: '调用' },
    { id: 'write', source: 'pay', target: 'ledger', label: '写入' },
  ],
}

const ids = ref<string[]>(['pay'])
</script>

<template>
  <section style="width: 100%; max-width: 860px">
    <p role="status">已选节点 <code>{{ ids.join('、') || '无' }}</code></p>
    <WorkspaceCanvas
      :data="data"
      :layout="{ mode: 'layered', direction: 'LR' }"
      :selected-ids="ids"
      locale="zh-CN"
      light
      style="height: 340px"
      @selection-change="ids = $event"
    />
  </section>
</template>
