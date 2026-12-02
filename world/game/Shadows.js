/* Shadows.js — the sun's drop shadows in two maps, so the shadow pass draws only what moves.
   - Still things (the buildings, the trees, the course, the signposts, the desk, the hangar) sit on layer STILL and are
     drawn into the sun's own map (Stage.sun) only when that map has to move: the view has gone MARGIN m from where it
     was last drawn, the sun has turned, or something still has changed (Juice wobbles a tree or squashes a house,
     the hangar's roof stops casting). Its box is MARGIN larger on every side, so the view never reaches its edge.
   - Everything else (the robot, the truck, the jet, the glider, people, crates, letters, tokens, props) stays on layer 0
     and is drawn every frame into a second light's map, which follows the view as the single map used to.
   MeshDefaultMaterial multiplies every shadow it receives, so the two maps read as one. Both maps' boxes snap to their
   own texels, so a shadow's edge does not crawl when the box moves. */
import * as THREE from 'three/webgpu'
import { Game } from '../engine/Game.js'

export const STILL = 3                      // the layer the still casters live on (the view camera sees it too)
const HALF = 40                             // m: the moving map's half width, as the single map had
const MARGIN = 10                           // m the view may travel before the still map is drawn again
const TURN = 0.005                          // rad the sun may turn before the still map is drawn again
const SIZE = 2560                           // the still map is wider (HALF + MARGIN), so more texels keep the same sharpness

export class Shadows
{
    constructor()
    {
        const g = this.game = Game.getInstance(), st = g.stage, sun = this.sun = st.sun
        // the still map: the sun itself, drawn on demand
        sun.shadow.autoUpdate = false
        sun.shadow.mapSize.set(SIZE, SIZE)
        const c = sun.shadow.camera, R = HALF + MARGIN
        c.left = - R; c.right = R; c.top = R; c.bottom = - R; c.updateProjectionMatrix()
        c.layers.set(STILL)
        // the moving map: a second light along the same direction (no light of its own: only its shadow is read)
        const mover = this.mover = new THREE.DirectionalLight('#ffffff', 0)
        mover.castShadow = true
        mover.shadow.mapSize.set(2048, 2048)
        const m = mover.shadow.camera; m.left = - HALF; m.right = HALF; m.top = HALF; m.bottom = - HALF; m.near = c.near; m.far = c.far; m.updateProjectionMatrix()
        m.layers.set(0); m.layers.enable(STILL + 1)        // layer 0 only would mean "the view camera's layers" to three
        for(const k of [ 'bias', 'normalBias', 'radius' ]) mover.shadow[k] = sun.shadow[k]
        g.scene.add(mover, mover.target)

        this.centre = new THREE.Vector3(Infinity, 0, 0)
        this.direction = new THREE.Vector3()
        this.dirtyFrames = 0
        this.basis = new THREE.Matrix4(); this.x = new THREE.Vector3(); this.y = new THREE.Vector3(); this.p = new THREE.Vector3()
        g.ticker.events.on('tick', () => this.update(), 996)           // just before Rendering (998)
    }

    // the still things: every mesh under these roots moves to layer STILL. Called once the world is built and merged
    // (parts whose name matches `live`, and all below them, stay with the moving things: doors, a spinning dish, a windsock)
    still(roots, live)
    {
        let n = 0
        const walk = (o) => { if(live && live.test(o.name || '')) return; o.layers.set(STILL); if(o.isMesh) n++; for(const c of o.children) walk(c) }
        for(const r of roots) if(r && r.isObject3D) walk(r)
        this.dirty()
        return n
    }

    // something still has moved: draw the still map again (for a few frames, so a wobble's last pose lands)
    // (x, z: where; a change outside the still map's box is ignored)
    dirty(frames = 2, x, z)
    {
        const R = HALF + MARGIN
        if(x !== undefined && (Math.abs(x - this.centre.x) > R || Math.abs(z - this.centre.z) > R)) return
        this.dirtyFrames = Math.max(this.dirtyFrames, frames)
    }

    // place a light `offset` from `centre`, with the centre snapped to the light's texels
    aim(light, centre, offset, texel)
    {
        this.basis.lookAt(this.p.copy(centre).add(offset), centre, THREE.Object3D.DEFAULT_UP)
        this.x.setFromMatrixColumn(this.basis, 0); this.y.setFromMatrixColumn(this.basis, 1)
        const u = centre.dot(this.x), v = centre.dot(this.y)
        const du = Math.round(u / texel) * texel - u, dv = Math.round(v / texel) * texel - v
        this.p.copy(centre).addScaledVector(this.x, du).addScaledVector(this.y, dv)
        light.target.position.copy(this.p)
        light.position.copy(this.p).add(offset)
    }

    update()
    {
        const g = this.game, st = g.stage, f = g.view.focusPoint.smoothedPosition
        for(const cam of [ g.view.camera, g.view.defaultCamera ]) if(cam.layers.isEnabled(0) !== cam.layers.isEnabled(STILL)) cam.layers.toggle(STILL)   // still things show whenever the world does (Reveal)
        const at = (g.room && g.room.sunAt) || f, offset = st.sunOffset
        this.aim(this.mover, at, offset, HALF * 2 / this.mover.shadow.mapSize.x)
        const turned = this.direction.angleTo(offset) > TURN || !this.direction.lengthSq()
        // in the air the still map is the heaviest thing drawn (the whole box of buildings and trees again every 10 m, at 70 m/s
        // that is every few frames, each a stall on a slow GPU): there it waits at least half a second between draws, and the
        // view may travel further (up to the box's own edge less the view's reach) before it is forced
        const air = g.mode === 'fly' || g.mode === 'glide', now = performance.now()
        const dist = Math.hypot(at.x - this.centre.x, at.z - this.centre.z), up = Math.abs(at.y - this.centre.y)
        const moved = air ? ((dist > MARGIN || up > MARGIN) && now - (this.drawnAt || 0) > 600) || dist > MARGIN * 2.2 : dist > MARGIN || up > MARGIN
        const opening = g.reveal && g.reveal.active !== false                  // the sweep cuts shadows at its edge every frame
        // a change inside (a wobble, a fade) is drawn every other frame: 30 updates a second hold a sway's shadow
        const dirty = this.dirtyFrames > 0 && (this.odd = !this.odd)
        if(turned || moved || opening || dirty)
        {
            if(this.dirtyFrames > 0) this.dirtyFrames--
            this.centre.copy(at); this.direction.copy(offset)
            this.aim(this.sun, at, offset, (HALF + MARGIN) * 2 / this.sun.shadow.mapSize.x)
            this.sun.shadow.needsUpdate = true; this.drawnAt = now
        }
    }
}
