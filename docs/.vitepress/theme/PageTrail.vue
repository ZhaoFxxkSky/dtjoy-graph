<script setup lang="ts">
import { computed } from 'vue'
import { useData, withBase } from 'vitepress'
const { frontmatter } = useData()
const sectionLink = computed(() => {
  const { home } = frontmatter.value.trail
  return withBase(home.endsWith('/') ? home : home + '.html')
})
</script>

<template>
  <nav v-if="frontmatter.trail" class="dt-trail" aria-label="所在栏目">
    <a :href="sectionLink">{{ frontmatter.trail.section }}</a>
    <template v-if="frontmatter.trail.group !== frontmatter.trail.section">
      <span aria-hidden="true">/</span>{{ frontmatter.trail.group }}
    </template>
  </nav>
</template>
