import { describe, expect, it } from 'vitest'
import { actionPosition } from '../packages/core/src/bindings/workspace-node'

describe('node actions in screen coordinates', () => {
  const card = {left:220,top:160,width:160,height:60}
  const panel = {width:200,height:40}
  const place = (left:number,top:number) => actionPosition({...card,left,top},panel,600,400,56,60)
  it('centers above a card with a gap and flips below the mode controls', () => {
    expect(place(220,160)).toEqual({x:200,y:108})
    expect(place(220,80)).toEqual({x:200,y:152})
    expect(place(220,350)).toEqual({x:200,y:298})
  })
  it('keeps both horizontal edges inside the viewport, including partly visible nodes', () => {
    expect(place(-90,170)).toEqual({x:8,y:118})
    expect(place(520,170)).toEqual({x:392,y:118})
    expect(place(220,395)).toEqual({x:200,y:300})
  })
  it('hides actions on all four offscreen edges and for empty slots', () => {
    expect(place(-160,100)).toBeUndefined()
    expect(place(600,100)).toBeUndefined()
    expect(place(100,-60)).toBeUndefined()
    expect(place(100,400)).toBeUndefined()
    expect(actionPosition(card,{width:0,height:0},600,400,56,60)).toBeUndefined()
  })
  it('bounds a tall action panel when neither side of the card is large enough', () => {
    const result = actionPosition(card,{width:250,height:190},600,320,56,60)!
    expect(result.y).toBeGreaterThanOrEqual(56)
    expect(result.y + 190).toBeLessThanOrEqual(260)
  })
})
