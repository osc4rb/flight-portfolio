/* Reveal.js — the cut every material makes at `distance` from the start (folio-2025's Reveal, Bruno Simon, MIT). The
   opening itself is Opening.js: the world opens white and fades straight into the hangar office; there is no ring, grid or
   label any more (owner, 28 Nov night). Every MeshDefaultMaterial discards fragments farther than `distance` from the
   start (engine/Materials/MeshDefaultMaterial.js → revealDiscardNodeBuilder); the few other materials get a plain mask
   from mask(). `distance` is set to 99999 when the opening starts, so the cut is a no-op in play.
   ?skip=1 (or #skip, #from-<door>, ?go=<door>) opens the world straight away. */
import * as THREE from 'three/webgpu'
import { uniform, vec2, color, positionWorld } from 'three/tsl'
import { Game } from '../engine/Game.js'
import { START_SPOT } from './Stage.js'

const START = START_SPOT                   // upstairs in the start hangar's office (Stage.js)

export class Reveal
{
    constructor()
    {
        this.game = Game.getInstance()
        this.active = true                          // true until the opening has finished
        this.waiting = []
        this.skip = /[?&]skip=1/.test(location.search) || /[?&]go=\w/.test(location.search) || /skip|^#from-/i.test(location.hash)
        this.position = this.game.respawns.getDefault().position.clone()
        this.position2Uniform = uniform(vec2(this.position.x, this.position.z))
        this.distance = uniform(0)
        this.thickness = uniform(0.05)
        this.color = uniform(color('#5f7dff'))
        this.intensity = uniform(12)
    }

    // run once the opening is over (or now, if it already is)
    then(callback) { if(this.active) this.waiting.push(callback); else callback() }

    // materials that are not MeshDefaultMaterial get a plain cut at the same distance (no glow band); every
    // material's shadow pass is cut too, so hidden things cast no shadow into the disc
    mask(root = this.game.scene)
    {
        const center = this.position2Uniform, distance = this.distance
        const inside = positionWorld.xz.sub(center).length().lessThan(distance)
        const seen = new Set()
        root.traverse(o =>
        {
            if(!o.material || o.userData.noReveal) return
            for(const m of Array.isArray(o.material) ? o.material : [ o.material ])
            {
                if(seen.has(m)) continue
                seen.add(m)
                if(m.isMeshDefault || m.hasReveal) m.maskShadowNode = inside
                else m.maskNode = inside            // copied into the node version when the renderer builds it
                m.needsUpdate = true
            }
        })
    }

    boot() {}                                      // nothing draws while the world loads: the page is white (world/index.html)
    progress() {}

    start()
    {
        const g = this.game
        this.position.set(START.x, START.y ?? 0, START.z); this.position2Uniform.value.set(START.x, START.z)
        const f = g.view.focusPoint
        f.trackedPosition.copy(this.position); f.smoothedPosition.copy(this.position); f.position.copy(this.position)
        this.distance.value = 99999
        if(this.skip) { this.finish(); return }
        g.opening.direct().catch(e => console.error('opening', e)).finally(() => this.finish())
    }

    finish()
    {
        if(!this.active) return
        this.active = false
        this.game.chaseOn = true                                   // the camera from behind starts once the opening is over
        for(const callback of this.waiting.splice(0)) callback()
    }
}
