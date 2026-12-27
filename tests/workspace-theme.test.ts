import { describe, expect, it } from 'vitest'
import { workspaceTokens, workspaceVariables } from '../packages/core/src/workspace-theme.js'
import css from '../packages/core/src/workspace.css?raw'

describe('Workspace palettes',()=>{
  for(const theme of ['default','ocean','orchid','sunset'] as const) {
    for(const light of [true,false]) it(theme+(light?' light':' dark')+' matches the existing SVG theme',()=>{
      const palette=workspaceTokens(theme,light)
      const selector='.ec-surface'+(theme==='default'?'':'[data-theme="'+theme+'"]')+(light?'[data-light="true"]':'')
      const block=css.split(selector+' {')[1].split('}')[0]
      const vars=workspaceVariables(palette)
      expect(Object.keys(vars)).toHaveLength(9)
      for (const [key,value] of Object.entries(vars)) expect(block).toContain(key+': '+value+';')
      for (let i=0;i<3;i++) expect(block).toContain('--ec-tone-'+i+': '+palette.layerColors[i]+';')
    })
  }
  it('copies instance overrides and retains unspecified defaults',()=>{
    const colors=['#012345']
    const a=workspaceTokens('ocean',false,{layerColors:colors,edge:'#010203',accent:undefined})
    colors[0]='#456789'
    const b=workspaceTokens('ocean',false)
    expect(a.layerColors).toEqual(['#012345'])
    expect(a.accent).toBe(b.accent)
    expect(b.edge).not.toBe(a.edge)
    expect(workspaceTokens('ocean',false,{layerColors:[]})).toEqual(b)
    expect(workspaceVariables({border:'#abc',edge:'#def'},true)).toEqual({'--eco-line':'#abc','--eco-border':'#abc'})
    expect(workspaceVariables()).toEqual({})
  })
})
