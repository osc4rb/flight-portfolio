/* Game.js — our replacement for folio-2025's Game.js (Bruno Simon, MIT; see LICENSE-folio-2025.md).
   The engine modules in this folder are his, copied as-is apart from the small patches listed in world/README.md;
   they all call Game.getInstance(), so this file gives them the members they expect. Systems we did not bring over
   (his audio, achievements, tracks, weather, water...) are small stubs here. Our own world lives in ../game/. */
import './threejs-override.js'
import * as THREE from 'three/webgpu'
import RAPIER from '@dimforge/rapier3d-compat'
import { Events } from './Events.js'
import { Ticker } from './Ticker.js'
import { Time } from './Time.js'
import { Viewport } from './Viewport.js'
import { Inputs } from './Inputs/Inputs.js'
import { Rendering } from './Rendering.js'
import { View } from './View.js'
import { Objects } from './Objects.js'
import { Physics } from './Physics/Physics.js'
import { PhysicsVehicle } from './Physics/PhysicsVehicle.js'
import { Player } from './Player.js'
import { Stage, prefetchModels } from '../game/Stage.js'
import { CarVisual } from '../game/CarVisual.js'
import { Tracks } from '../game/Tracks.js'
import { Explosions } from '../game/Explosions.js'
import { Treasure } from '../game/Treasure.js'
import { Water, WaterSurface } from '../game/Water.js'
import { Walker } from '../game/Walker.js'
import { Jet } from '../game/Jet.js'
import { Hangar } from '../game/Hangar.js'
import { Glider } from '../game/Glider.js'
import { Course } from '../game/Course.js'
import { Circuit } from '../game/Circuit.js'
import { Desk } from '../game/Desk.js'
import { Room } from '../game/Room.js'
import { Portal } from '../game/Portal.js'
import { Mailbox } from '../game/Mailbox.js'
import { Achievements } from '../game/Achievements.js'
import { Letters } from '../game/Letters.js'
import { Sky } from '../game/Sky.js'
import { Quests } from '../game/Quests.js'
import { Stations } from '../game/Stations.js'
import { Tokens } from '../game/Tokens.js'
import { Stops } from '../game/Stops.js'
import { Modes } from '../game/Modes.js'
import { Chase } from '../game/Chase.js'
import { loadDetail } from '../game/Detail.js'
import { mergeStatic, mergeSkinned, instance } from '../game/Batch.js'
import { Hud } from '../game/Hud.js'
import { Sound } from '../game/Sound.js'
import { Juice } from '../game/Juice.js'
import { Grass } from '../game/Grass.js'
import { Look } from '../game/Look.js'
import { Ambience } from '../game/Ambience.js'
import { Reveal } from '../game/Reveal.js'
import { Places } from '../game/Places.js'
import { Summon } from '../game/Summon.js'
import { TruckCall } from '../game/TruckCall.js'
import { Cars } from '../game/Cars.js'
import { IslandMap } from '../game/Map.js'
import { Minimap } from '../game/Minimap.js'
import { Perf } from '../game/Perf.js'
import { Shadows } from '../game/Shadows.js'
import { TabTitle } from '../game/TabTitle.js'
import { Application } from '../game/Application.js'
import { Lanterns } from '../game/Lanterns.js'

const noop = () => {}
// parts of a building that move, glow, change colour or are looked up by name later (Room.js, Portal.js, Hangar.js)
const LIVE_PARTS = /^(Panel|Door|Doorway|knob|dark|Inside|Dish|Prop|Sock|GlowBeacon|Screen|Exit|Thing_|Focus|Baked|Lamps|Roof|WallNear|TruckDoor|OfficeDoor|OfficeFront|Mezzanine)/
const mark = (name) => performance.mark('w:' + name)   // load timeline: performance.getEntriesByType('mark')
const sound = { play: noop, playRandomNext: noop, stop: noop, volume: 0 }

export class Game
{
    static getInstance()
    {
        return Game.instance
    }

    constructor(options = {})
    {
        if(Game.instance)
            return Game.instance

        Game.instance = this
        this.options = options
        this.ready = this.init()
    }

    async init()
    {
        const report = this.options.onProgress || noop
        const progress = (k, what) => report(k, what)
        this.site = window.FLIGHT_SITE || {}
        this.domElement = document.querySelector('.game')
        this.canvasElement = this.domElement.querySelector('.js-canvas')
        this.scene = new THREE.Scene()
        this.mode = 'foot'                         // foot | drive | fly (ours: who the player controls)

        // stubs for folio-2025 systems we did not port
        this.debug = { active: false }
        this.quality = { level: matchMedia('(pointer: coarse)').matches ? 1 : 0, events: new Events() }
        // folio-2025's vehicle reports hits through this group: ours turns them into sound, dust, shake and wobble
        this.audio = { register: () => sound, groups: new Map([[ 'hitDefault', { ...sound, playRandomNext: (force, position) => this.juice && this.juice.impact(force, position) } ]]) }
        this.achievements = { setProgress: noop, addProgress: noop, groups: new Map() }
        this.tracks = { focusPoint: { set: noop } }
        this.dayCycles = { duration: 1e9 }
        this.water = new Water()                   // his Water.js: the surface height and the waterline uniforms
        this.world = { waterSurface: null }
        this.materials = { updateObject: noop }
        this.overlay = {
            show: (callback) => { this.hud && this.hud.wipe(callback) || (callback && callback()) },
            hide: noop
        }

        mark('init')
        progress(0.05, 'engine')
        // the downloads start now, before the renderer and Rapier are up: every model's bytes (Stage.loadModels parses
        // them) and the ground photographs (Look needs them only after the island is built; Detail reads their average
        // in a worker, since a canvas read-back here would wait on the GPU starting up)
        this.modelFetch = prefetchModels()
        const detail = loadDetail().catch(() => null)
        this.ticker = new Ticker()
        this.time = new Time()
        this.viewport = new Viewport(this.domElement)
        this.inputs = new Inputs([], [ 'wandering' ])
        this.rendering = new Rendering()
        const gpu = this.rendering.setRenderer().then(() => mark('renderer')), physics = RAPIER.init()   // the GPU and Rapier's WASM side by side
        this.stage = new Stage()                   // respawns first: the view and player read them
        this.stage.startGround()                   // the ground map, made in workers while the GPU starts (Stage.startGround)
        await Promise.all([ gpu, physics ])
        this.RAPIER = RAPIER
        progress(0.15, 'physics')

        mark('rapier')
        this.respawns = this.stage.respawns
        this.view = new View()
        if(!this.debug.active) this.scene.remove(this.view.cameraHelper)   // his debug-only helper: NaN while the viewport has no size
        this.rendering.setPostprocessing()
        this.rendering.start()
        this.reveal = new Reveal()                 // the hand-off from loading to play
        this.objects = new Objects()
        this.physics = new Physics()

        mark('engine')
        await this.stage.build((k) => progress(0.2 + k * 0.7, 'world'))
        mark('stage')
        this.detail = await detail                 // the ground photographs (Detail.js), requested at the start
        this.sound = new Sound()
        this.juice = new Juice()
        this.tracks = new Tracks()                 // tyre tracks (his Tracks.js): the grass and the ground read them
        this.grass = new Grass()
        for(const t of this.stage.trees.list) this.juice.addWobbler({ kind: 'tree', ...t })
        for(const h of this.stage.houses) this.juice.addWobbler({ kind: 'squash', obj: h.obj, base: h.obj.scale.x, x: h.x, z: h.z, r: h.r, y: 0, s: 1 })

        this.physicalVehicle = new PhysicsVehicle()
        this.player = new Player()
        this.hud = new Hud()
        this.achievements = new Achievements()     // small goals, kept on this device
        this.carVisual = new CarVisual()
        this.walker = new Walker()
        this.jet = new Jet()
        this.hangar = new Hangar()                 // the two-storey hangar you start in, at the runway's west end
        this.glider = new Glider()                 // bail-out or crash: a hang glider you steer down
        this.course = new Course()                 // peaks, arches, a tunnel and a timed lap of gates
        this.desk = new Desk()                     // the computer by the airstrip: the résumé on its screen
        this.room = new Room()                     // the cabin by the start, the room under the island, the doors to the other sites
        this.portal = new Portal()                 // through a door: the zoom, the white light, then the place behind it
        this.mailbox = new Mailbox()               // the letter: bump the mailbox or press E (after husam.world's)
        this.letters = new Letters()               // the name in big blocks you can knock over
        this.explosions = new Explosions()         // explosive crates and fireballs (his Explosions, Fireballs, ExplosiveCrates)
        this.treasure = new Treasure()             // the pirate chest in the bushes: rustle, open, the doubloon
        this.sky = new Sky()                       // the blimp with the links, and the secret ring
        mark('systems1')
        this.look = new Look()                     // folio-2025's lighting, fog and materials, our colours
        this.look.convert()
        mark('look')
        this.waterSurface = new WaterSurface()     // his WaterSurface: see-through shallows, ripples, the surface
        this.grass.mesh.material = this.look.grassMaterial(this.grass)
        this.stations = new Stations()
        this.grass.setMap()                        // again, now that the station houses stand
        this.ambience = new Ambience()
        // the visitor's time of day and weather (?sky=local, or a forced ?weather= / ?clock=): off by default, loaded only then
        if(/[?&](sky|weather|clock)=/.test(location.search)) import('../game/Weather.js').then(m => { this.weather = new m.Weather() })
        this.lanterns = new Lanterns()             // knock-over lanterns by the doors, the people and the plaza (his Lanterns.js)
        this.modes = new Modes()
        this.cars = new Cars()                     // every parked car can be driven (wraps modes.action and modes.leave)
        this.tokens = new Tokens()                 // the 24 tokens and the last one (wraps modes.close for its card)
        this.circuit = new Circuit()               // the truck race on his circuit, in the west meadow (loads his areas.glb behind the opening)
        this.chase = new Chase()                   // the camera low and behind you on foot and in the truck
        this.quests = new Quests()                 // messages from Oscar: one thing to do at a time
        this.places = new Places()                 // labels over the places, and an arrow toward the current quest
        this.stops = new Stops()                   // the road's ten stops: pads, names on the road, the exit sign and the way in (wraps modes.action, room.close)
        this.summon = new Summon()                 // T brings the truck, or points at a vehicle already within reach
        this.truckCall = new TruckCall()           // T (or the Truck button): the truck drives itself to you along the road
        this.map = new IslandMap()                 // M: the island from above; click a place to go there
        this.minimap = new Minimap()               // the round map in the corner: found places, and the closeness cue
        this.perf = new Perf()                     // fewer pixels if the frame rate is low
        this.tabTitle = new TabTitle()             // the scrolling tab title (his Title.js)
        this.application = new Application()       // after 12 minutes of play: black and white and a job application (once)
        this.physicalVehicle.steeringAmplitude = 0.5    // his own (husam.world keeps it too): his car on his tuning

        // the buildings: one draw per material instead of one per part (before Modes.start gives each door its own materials)
        const built = new Set([ ...this.room.doors.map(d => d.obj), ...this.stage.houses.map(h => h.obj) ].filter(Boolean))
        for(const obj of built) mergeStatic(obj, LIVE_PARTS)
        if(this.carVisual.model) mergeStatic(this.carVisual.model, /^wheel/i)   // the truck's body: its wheels turn on their own
        if(this.carVisual.model) this.carVisual.model.traverse(o => { if(/^wheel/i.test(o.name) && !o.isMesh && o.children.length > 1) mergeStatic(o) })   // each wheel: one draw
        // his car's four wheels (CarVisual.setModel): one skinned mesh per material, each wheel's container, strut and tyre a bone
        const cv = this.carVisual
        if(cv.wheelGroup && cv.ownWheels && cv.ownWheels.length) mergeSkinned(cv.wheelGroup, cv.ownWheels.flatMap(w => [ w.container, w.suspension, w.cylinder ].filter(Boolean)))
        if(this.jet.model) mergeStatic(this.jet.model)                          // the airframe (the gear is a separate group)
        // the jet's hinged parts (JetVisual.js): one skinned mesh per material instead of ~110 draws; the ladder and the pilot
        // are shown and hidden on their own, and the pilot's face gets its picture later, so they stay as they are
        const jv = this.jet.visual
        if(jv && jv.active) mergeSkinned(this.jet.model, Object.values(jv.h).map(p => p.o), o => o === jv.h.ladder?.o || o === jv.h.pilot?.o || o === jv.faceMesh)
        if(this.jet.gear) mergeStatic(this.jet.gear)                            // the three legs and wheels: one draw (the group folds as one)
        if(this.desk.group) mergeStatic(this.desk.group, /^Screen/)              // the screen carries the page
        if(this.mailbox.group) mergeStatic(this.mailbox.group, /^flag/)          // the flag swings up
        if(this.treasure.group) mergeStatic(this.treasure.group, /^Lid/)         // the lid opens
        if(this.sky.blimp) mergeStatic(this.sky.blimp)                          // the banner (its own material) waves on its own
        for(const s of this.stage.signposts) mergeStatic(s)
        // the explosive crates: one instanced draw per part instead of one per crate
        const crateParts = []; for(const c of this.explosions.crates) c.visual && c.visual.traverse(o => { if(o.isMesh) crateParts.push(o) })
        const instanced = instance(this.scene, crateParts)
        if(instanced.length) this.ticker.events.on('tick', () => { for(const i of instanced) i.sync() }, 997)
        // the shadow pass: still things are drawn into the sun's map only when it moves (Shadows.js)
        this.shadows = new Shadows()
        const st = this.stage
        this.shadows.still([ this.hangar.obj ], /^(TruckDoor|OfficeDoor)/)          // its fading parts call Shadows.dirty (Hangar.setFade)
        this.shadows.still([ ...built, this.course.group, this.desk.group, ...st.signposts, ...(st.stand ? st.stand.groups.flatMap(t => [ t.bodies, t.leaves ]) : []), st.bushes, st.undergrowth, st.flowers, this.ambience.lamps && this.ambience.lamps.poles ], LIVE_PARTS)
        for(const f of this.course.flags || []) f.traverse(o => o.layers.set(0))     // the course's flags wave: they stay with the moving things
        this.modes.start()
        this.room.arrive()                         // back from a door's page: start at that door
        // compile every shader now, behind the loader, so nothing hitches the first time it comes into view
        mark('systems2')
        progress(0.95, 'shaders')
        const t = performance.now()
        const every = this.view.camera.clone(); every.layers.enableAll()           // the camera only sees the ring while loading
        // the compile takes seconds on a slow GPU; the opening needs only the office, so wait two seconds at most and let the rest finish behind it
        // the water reads a copy of the screen. The compile has no screen to copy (it would copy the bgra8 canvas into the
        // half-float copy, which three reports as an error), so a copy asked for outside a frame (Rendering.drawing) is skipped.
        // The copy is one texture shared by every target (viewportSharedTexture). A compile still binds it, and after a
        // resize that bind rebuilds it in the canvas's format (bgra8); the frames then copy the half-float scene pass at the
        // same size, so three never rebuilt it and refused every copy. So a copy whose formats differ rebuilds it first.
        const r = this.rendering.renderer, copy = r.copyFramebufferToTexture, rendering = this.rendering
        r.copyFramebufferToTexture = function(texture, rect)
        {
            if(!rendering.drawing) return
            const b = this.backend, context = this._currentRenderContext, gpu = b.isWebGPUBackend && b.get(texture).texture
            if(gpu && context)
            {
                const source = context.renderTarget ? b.get(context.textures[0]).texture : null
                const format = source ? source.format : b.utils.getPreferredCanvasFormat()
                if(format && gpu.format !== format) texture.needsUpdate = true      // three rebuilds it in the source's format, then copies
            }
            return copy.call(this, texture, rect)
        }
        try { await Promise.race([ r.compileAsync(this.scene, every), new Promise(r => setTimeout(r, 2000)) ]) } catch(e) { console.warn('compile', e) }
        this.compileMs = Math.round(performance.now() - t)
        mark('compile')
        progress(1, 'ready')
        this.reveal.start()
    }
}
