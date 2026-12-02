/* Reveal.js — the hand-off from loading to play. There is no opening animation: the front page's wipe is the intro.
   When the world is ready, the person is placed beside the jet in the start hangar, the camera is on them at the play
   zoom, and the callbacks waiting on `then()` run. The page's loader (index.html) fades out over the scene.
   ?skip=1, ?go=…, #skip and #from-<door> (back from a door's page) leave the person where the room puts them. */
import * as THREE from 'three/webgpu'
import { Game } from '../engine/Game.js'
import { HANGAR } from './Stage.js'

const START = { x: HANGAR.x - 1, y: HANGAR.y, z: HANGAR.z - 3 }   // the jet on its lead-in line in the start hangar (Jet.park)

export class Reveal
{
    constructor()
    {
        this.game = Game.getInstance()
        this.step = -1
        this.active = true                          // true until the world is ready
        this.waiting = []
        this.skip = /[?&]skip=1/.test(location.search) || /[?&]go=\w/.test(location.search) || /skip|^#from-/i.test(location.hash)
    }

    // run once the world is ready (or now, if it already is)
    then(callback) { if(this.active) this.waiting.push(callback); else callback() }

    start()
    {
        const g = this.game, zoom = g.view.zoom
        if(!this.skip) this.seat()
        // the camera starts on the person, not gliding in from wherever the loader left it
        const f = g.view.focusPoint, p = g.walker.position
        f.trackedPosition.set(p.x, p.y, p.z); f.position.copy(f.trackedPosition); f.smoothedPosition.copy(f.trackedPosition)
        zoom.baseRatio = zoom.smoothedRatio = 0      // his play zoom: all the way out
        g.inputs.filters.clear(); g.inputs.filters.add('wandering')
        this.finish()
    }

    // the person stands just in front of the jet
    seat()
    {
        const g = this.game, j = g.jet, w = g.walker
        if(!j || !w) return
        const p = j.position.clone().add(new THREE.Vector3(8.6, 1.2, 3.4))
        w.moveTo(p, Math.PI * 0.25)
    }

    finish()
    {
        this.active = false
        this.step = 2
        this.game.chaseOn = true                    // the third-person camera behind you (Chase.js)
        for(const callback of this.waiting.splice(0)) callback()
    }
}
