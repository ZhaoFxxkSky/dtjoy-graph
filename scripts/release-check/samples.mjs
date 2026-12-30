import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'

export function block(markdown, language, filename, label) {
  const blocks = [...markdown.matchAll(/^```(ts|vue|tsx)(?: \[([^\]\n]+)\])?\n([\s\S]*?)^```$/gm)]
    .filter(match => match[1] === language && match[2] === label)
  assert.equal(blocks.length, 1, filename + ' needs one snippet for ' + (label ?? language))
  return blocks[0][3]
}

// 用接入项目的 Vue 编译器处理完整组件，保留示例的数据导入和模板。
export function compileVue(cwd, source, filename) {
  const { parse, compileScript } = createRequire(join(cwd, 'package.json'))('vue/compiler-sfc')
  const { descriptor, errors } = parse(source, { filename })
  assert.deepEqual(errors, [])
  return compileScript(descriptor, { id: filename, inlineTemplate: true }).content
}

// 两种安装方式共用指南里的源码。分包场景只替换导入路径。
export function writeGuideSamples(cwd, vue, split = false) {
  const files = []
  function write(file, source) {
    if (split) source = source.replace(/(['"])dtjoy-graph\/(vue|react)\//g, '$1@dtjoy-graph/$2/')
      .replace(/(['"])dtjoy-graph\//g, '$1@dtjoy-graph/core/')
    writeFileSync(join(cwd, file), source)
    files.push(file)
    return file
  }
  function sample(name, component, scripts) {
    const filename = 'docs/guide/workspace-' + name + '.md'
    const guide = readFileSync(new URL('../../' + filename, import.meta.url), 'utf8').replaceAll('\r\n', '\n')
    const source = block(guide, vue ? 'vue' : 'tsx', filename, vue ? 'Vue' : 'React')
    for (const script of scripts) {
      write(script, block(guide, 'ts', filename, script))
    }
    return vue ? write(component + '.ts', compileVue(cwd, source, component + '.vue'))
      : write(component + '.tsx', source)
  }
  const document = sample('session', 'DocumentView', ['session.ts', 'local.ts', 'review.ts'])
  const version = sample('versions', 'VersionView', ['versions.ts'])
  return { document, version, files }
}
