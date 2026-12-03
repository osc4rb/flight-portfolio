/* HangarDoors.js — the runway hangar at the road's first stop (garage.glb, placed by Stage.setTown). Its open front
   faces the stop's pad; the two door leaves slide shut when nobody is near and apart as you come up, and walking in
   between them (or E at the opening) goes into the hangar page's room, as the old door on its back wall did.

   garage.glb keeps each part as its own node until Game.js merges the buildings, so the leaves and their hazard
   stripes (door, door001, stripe…) are moved here into two groups whose names keep them out of that merge. Its own
   metres, glTF axes (y up, the open front toward -z): the leaves stand at x ±6 on the line z -6.25, slid half open
   (tools/blender-scripts/bake_models.py garage()). */
import * as THREE from 'three/webgpu'

const LEAF = /^(door|stripe)\d*$/      // the parts that slide
const LINE = - 6.25                     // the doors' line
const SHUT = 4.12                       // each leaf slides this far in to meet the other in the middle
const INSIDE = - 4                      // the door's anchor, inside the opening (Portal aims from the front to it)
const OPEN_AT = 12                      // m from the opening: the doors slide apart (16 in the truck)
const SPEED = 0.9                       // of the full travel per second

// the walls the truck and the walker meet: [ size, centre ] in the model's metres. The front between the leaves is open
const WALLS = [
    [ [ 16.8, 6.0, 0.6 ], [ 0, 3.0, 6.0 ] ],             // back wall
    [ [ 1.3, 3.0, 12.6 ], [ - 7.65, 1.5, 0 ] ],          // the arch's low sides
    [ [ 1.3, 3.0, 12.6 ], [ 7.65, 1.5, 0 ] ],
    [ [ 16.4, 1.0, 12.6 ], [ 0, 5.3, 0 ] ],              // the arch's top
    [ [ 3.1, 3.1, 4.3 ], [ 9.6, 1.55, - 3.6 ] ],         // the office annex
    [ [ 3.8, 4.8, 0.36 ], [ - 6.0, 2.5, LINE ] ],        // the leaves, slid open
    [ [ 3.8, 4.8, 0.36 ], [ 6.0, 2.5, LINE ] ],
]

export function hangarWalls(game, obj)
{
    obj.updateMatrixWorld(true)
    const k = obj.scale.x
    for(const [ size, centre ] of WALLS)
        game.objects.add(null, { type: 'fixed', friction: 0.5, colliders: [ { shape: 'cuboid', parameters: size.map(v => v / 2 * k), position: obj.localToWorld(new THREE.Vector3(...centre)), quaternion: obj.quaternion.clone() } ] })
}

export class HangarDoors
{
    // room: Room.js; d: the hangar's site.js door entry; obj: the placed hangar
    constructor(room, d, obj)
    {
        this.room = room; this.game = room.game; this.obj = obj
        this.open = 0
        const anchor = new THREE.Group(); anchor.name = 'hangar-doors'; anchor.position.set(0, 0, INSIDE)
        obj.add(anchor)
        this.leaves = this.cut(anchor)
        obj.updateMatrixWorld(true)
        const k = obj.scale.x, g = this.game
        // the white light fills the whole opening (Portal.measure)
        anchor.userData.opening = { light: obj.localToWorld(new THREE.Vector3(0, 2.4, LINE + 0.2)), size: new THREE.Vector2(7.6 * k, 4.4 * k) }
        d.obj = anchor
        d.front = obj.localToWorld(new THREE.Vector3(0, 0, LINE - 1.8))
        d.front.y = g.stage.height(d.front.x, d.front.z)
        d.top = obj.localToWorld(new THREE.Vector3(0, 6.4, LINE))
        d.face = obj.rotation.y + Math.PI                 // out of the opening
        d.lift = 0.6
        this.door = d
        this.centre = obj.localToWorld(new THREE.Vector3(0, 0, LINE))
        this.set(0)
        g.ticker.events.on('tick', () => this.update(), 999)
    }

    // the leaves: two groups under the anchor, each holding one door and its stripes where the model has them
    cut(anchor)
    {
        const parts = []; this.obj.traverse(c => { if(c.isMesh && LEAF.test(c.name)) parts.push(c) })
        if(!parts.length) return []
        const leaf = side =>
        {
            const g = new THREE.Group()
            g.name = side < 0 ? 'DoorLeafL' : 'DoorLeafR'            // Door…: Game.js LIVE_PARTS keeps them out of the merge
            g.position.z = - INSIDE; g.dir = side
            anchor.add(g)
            for(const m of parts) if(Math.sign(m.position.x) === side) { m.removeFromParent(); g.add(m) }   // the parts sit at the model's root
            return g
        }
        return [ leaf(- 1), leaf(1) ]
    }

    // 0 shut, 1 slid apart (where the model has them)
    set(v)
    {
        this.open = v
        const e = v * v * (3 - 2 * v)
        for(const m of this.leaves) m.position.x = - m.dir * SHUT * (1 - e)
    }

    update()
    {
        const g = this.game, r = this.room
        if(!this.leaves.length || !g.modes || (r.state && r.state !== 'off')) return
        const p = g.modes.activePosition(), far = g.mode === 'drive' ? 16 : OPEN_AT
        const want = g.mode !== 'fly' && g.mode !== 'glide' && Math.hypot(p.x - this.centre.x, p.z - this.centre.z) < far ? 1 : 0
        if(want !== this.open)
        {
            const s = Math.min(1, Math.max(0, this.open + Math.sign(want - this.open) * SPEED * g.ticker.delta))
            this.set(s)
        }
        // on foot, between the open leaves: in, as at any door
        if(g.mode !== 'foot' || this.open < 0.85 || g.modes.locked) return
        const L = this.obj.worldToLocal(g.walker.position.clone())
        if(Math.abs(L.x) < 3.6 && L.z > LINE - 0.3 && L.z < LINE + 2.5) r.go(this.door)
    }
}
