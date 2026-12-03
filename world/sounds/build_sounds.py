# Builds world/sounds/*.mp3 (mono, 44.1 kHz) from Bruno Simon's folio-2025 sounds, CC0 library clips and freesound
# CC0 previews. Run with Blender's Python (audaspace + numpy):
#   blender -b --factory-startup -P build_sounds.py -- <out dir> <scratch dir> [names...]
import aud, numpy as np, sys, os
args = sys.argv[sys.argv.index('--') + 1:]
OUT = args[0]; SC = args[1]
B = 'C:/Users/C29Oscar.Basaula/flight-portfolio/vendor/folio-2025-repo/static/sounds/'
L = SC + '/dl/lib/'; F = SC + '/dl/fs/'
R = 44100
def lib(n): return L + n.replace('/', '__') + '.ogg'
# name: (source, options): seg = (start, end) s; loop = crossfade s; fade = fade-out s; norm = peak dB (None keeps
# the level); br = kbps
T = {
 # the reveal needs these two at once
 'reveal':      (B + 'reveal/reveal-1.mp3', {}),
 'click':       (B + 'mecanism/click.mp3', {}),
 # interface (his)
 'paper-in':    (B + 'paper/PaperMovement_fNAyV_01-3.mp3', {}),
 'paper-out':   (B + 'paper/PaperMovement_fNAyV_01-2.mp3', {}),
 'swoosh-in':   (B + 'swoosh/Swoosh 02.mp3', {}),
 'swoosh-out':  (B + 'swoosh/Swoosh 05.mp3', {'seg': (0, 3.2), 'fade': 0.8}),
 'achieve':     (B + 'achievements/Money Reward 2.mp3', {}),
 'count-1':     (B + 'circuit/countdown/Game Start Countdown 31-1.mp3', {}),
 'count-2':     (B + 'circuit/countdown/Game Start Countdown 31-2.mp3', {}),
 'checkpoint':  (B + 'circuit/checkpoint/Win Score 1.mp3', {}),
 'finish':      (B + 'circuit/finish/Big Win Fanfare 2.mp3', {}),
 'applause':    (B + 'circuit/applause/huge win.mp3', {'br': 80}),
 # truck (his Player.js)
 'engine':      (B + 'vehicle/engine/muscle car engine loop idle.mp3', {'br': 80}),
 'spin':        (B + 'vehicle/spin/41051 Glass stone turning loop 09-full.mp3', {'br': 80}),
 'energy':      (B + 'vehicle/energy/Energy_-_force_field_8_loop.mp3', {'br': 80}),
 'pebbles':     (B + 'vehicle/floor/wheels-on-pebbles-road.mp3', {'br': 80}),
 'rub':         (B + 'vehicle/floor/Source Stone Loop Small Rubbing Pebbles On Concrete 02.mp3', {'br': 80}),
 'honk':        (B + 'vehicle/honk/Car Horn Long 4.mp3', {}),
 'spring-1':    (B + 'vehicle/springs/HandleSqueak_BW.60329.mp3', {}),
 'spring-2':    (B + 'vehicle/springs/SpringMetalMovements_1u54Y_01.mp3', {}),
 'piston':      (B + 'vehicle/suspensions/Robotic_Lifeforms_2_-_Air_Source_-_Piston_Studio_Chair_07.mp3', {}),
 # hits (his Audio.js groups)
 'hit-1':       (B + 'hits/defaults/Stone_Hit_Crash_106-2.mp3', {}),
 'hit-2':       (B + 'hits/defaults/Stone_Hit_Crash_071-1.mp3', {}),
 'hit-3':       (B + 'hits/defaults/Stone_Hit_Crash_106-1.mp3', {}),
 'soft-1':      (B + 'hits/defaults/Impact Soft 01.mp3', {}),
 'soft-2':      (B + 'hits/defaults/Impact Soft 02.mp3', {}),
 'soft-3':      (B + 'hits/defaults/Impact Soft 03.mp3', {}),
 'soft-4':      (B + 'hits/defaults/Impact Soft 04.mp3', {}),
 'brick-1':     (B + 'hits/bricks/24445 brick light hitting-full-2.mp3', {}),
 'brick-2':     (B + 'hits/bricks/41559 Stone brick fall hit 01-full-1.mp3', {}),
 'brick-3':     (B + 'hits/bricks/41563 Stone brick fall hit 05-full-1.mp3', {}),
 'brick-4':     (B + 'hits/bricks/BrickSetDown_BW.5803-1.mp3', {}),
 'metal-1':     (B + 'hits/metal/EQUIPTact_Fire Gear_SDFIRE0411.mp3', {}),
 'metal-2':     (B + 'hits/metal/Metal Clip Hit.mp3', {}),
 'metal-3':     (B + 'hits/metal/Metalic 3.mp3', {}),
 # crates (his ExplosiveCrates.js)
 'trigger':     (B + 'clicks/Source Metal Clicks Delicate Light Sharp Clip Mid 07.mp3', {}),
 'explosion-1': (B + 'explosions/SmallImpactMediumE PE281202.mp3', {}),
 'explosion-2': (B + 'explosions/SmallImpactMediumE PE281203.mp3', {}),
 # ambience (his Audio.js)
 'bird-1':      (B + 'birdTweets/24074 small bird tweet calling-full-1.mp3', {}),
 'bird-2':      (B + 'birdTweets/24074 small bird tweet calling-full-2.mp3', {}),
 'bird-3':      (B + 'birdTweets/20711 finch bird isolated tweet-full.mp3', {}),
 'bird-4':      (B + 'birdTweets/30673 Yellowhammer bird tweet 3-full.mp3', {}),
 'bird-5':      (B + 'birdTweets/31062 Ortolan bird tweet-full.mp3', {}),
 'bird-6':      (B + 'birdTweets/31451 Ortolan bunting bird isolated tweet-full.mp3', {}),
 'crickets':    (B + 'crickets/Crickets.mp3', {'br': 64}),
 'owl':         (B + 'owl/OwlHootingReverberantSeveral_Rik8a_03.mp3', {}),
 'rooster':     (B + 'rooster/rooster-crowing.mp3', {}),
 'waves':       (B + 'waves/lake-waves.mp3', {'br': 64}),
 'wind':        (B + 'wind/13582-wind-in-forest-loop.mp3', {'br': 64}),
 # weather (his Audio.js rain, his Lightnings.js thunder)
 'rain':        (B + 'rain/soundjay_rain-on-leaves_main-01.mp3', {'br': 64}),
 'thunder-1':   (B + 'thunder/near/THUNDER_GEN-HDF-23300.mp3', {'br': 80}),
 'thunder-2':   (B + 'thunder/near/Lightning-Streak-with-Thunder-Crash_TTX028903.mp3', {'br': 80}),
 'thunder-3':   (B + 'thunder/near/ThunderSharpStrikingRumblingCrackling_JMDKp_04.mp3', {'br': 80}),
 'thunder-far-1': (B + 'thunder/distant/Thunder32GentleCr SIG014001.mp3', {'br': 80}),
 'thunder-far-2': (B + 'thunder/distant/Thunder44LowRippl SIG015201.mp3', {'br': 80}),
 'cloth':       (B + 'fire/Cloth_Movement_Hung_Clothes_Blowing_in_Wind_ODY-1520-031.mp3', {'br': 64}),
 'music':       (B + 'musics/Sudo.mp3', {'br': 64}),
 # on foot (CC0: Kenney Impact Sounds and freesound, through the JasperEngine library)
 'step-grass-1': (lib('footstep/kenney_grass_002'), {'norm': -1}),
 'step-grass-2': (lib('footstep/kenney_grass_003'), {'norm': -1}),
 'step-grass-3': (lib('footstep/kenney_grass_004'), {'norm': -1}),
 'step-paved-1': (lib('footstep/kenney_concrete_002'), {'norm': -1}),
 'step-paved-2': (lib('footstep/kenney_concrete_004'), {'norm': -1}),
 'step-paved-3': (lib('footstep/fs_545543_light_concrete_step_1'), {'norm': -1, 'seg': (0, 0.22), 'fade': 0.08}),
 'step-paved-4': (lib('footstep/fs_545543_light_concrete_step_3'), {'norm': -1, 'seg': (0, 0.22), 'fade': 0.08}),
 'step-floor-1': (lib('footstep/fs_635058_sneaker_on_wood_1'), {'norm': -1}),
 'step-floor-2': (lib('footstep/fs_635058_sneaker_on_wood_2'), {'norm': -1}),
 'step-floor-3': (lib('footstep/fs_635058_sneaker_on_wood_3'), {'norm': -1}),
 'step-sand-1': (lib('footstep/fs_777609_beach_step_1'), {'norm': -1}),
 'step-sand-2': (lib('footstep/fs_777609_beach_step_3'), {'norm': -1}),
 'step-sand-3': (lib('footstep/fs_264124_rice_sand_step_5'), {'norm': -1}),
 'step-sand-4': (lib('footstep/fs_264124_rice_sand_step_6'), {'norm': -1}),
 'jump':        (lib('whoosh/fs_475132_light_swoosh'), {'norm': -1}),
 'land-1':      (lib('thump/kenney_soft_medium_001'), {'norm': -1}),
 'land-2':      (lib('thump/kenney_soft_heavy_001'), {'norm': -1}),
 'voice':       (lib('ui/kenney_pluck_002'), {'norm': -1}),
 'coin':        (lib('pickup/fs_478647_coin_pickup'), {'norm': -1}),
 'ping':        (lib('chime/fs_237106_short_bell_ting'), {'norm': -1}),
 'found':       (lib('shimmer/fs_578803_dainty_sparkle'), {'norm': -1}),
 'message':     (lib('chime/fs_611113_pet_bell_ding'), {'norm': -1}),
 'latch':       (lib('door/fs_345311_cottage_door_4'), {'norm': -1}),
 'car-door':    (lib('door/fs_416963_car_door_slam_2'), {'norm': -1}),
 'canopy':      (lib('door/fs_191949_glass_sliding_door_3'), {'norm': -1}),
 'roll-door':   (lib('door/fs_452755_sliding_door_3'), {'norm': -1}),
 'roll-stop':   (lib('door/fs_346884_smooth_sliding_door_1'), {'norm': -1}),
 'clunk':       (lib('impact/kenney_plate_heavy_000'), {'norm': -1}),
 'rise':        (lib('riser/fs_275512_reversed_reverb_riser'), {'norm': -1}),
 'flash':       (lib('transition/fs_521040_long_soft_whoosh'), {'norm': -1}),
 'page':        (lib('paper/fs_365497_book_page_flip_5'), {'norm': -1}),
 'rumble':      (lib('boom/fs_264031_low_mid_explosion'), {'norm': -1}),
 'room-tone':   (lib('ambience/fs_332417_room_tone_ac'), {'norm': -6, 'br': 64}),
 'rush':        (lib('ambience/fs_459977_soft_wind'), {'norm': -3, 'br': 64}),
 'flyby':       (lib('swish/fs_268226_fly_by_swish'), {'norm': -1}),
 # freesound CC0 previews
 'jet':         (F + '437888.mp3', {'seg': (4.0, 14.0), 'loop': 1.0, 'norm': -3, 'br': 80}),
 'burner':      (F + '413312.mp3', {'seg': (0.0, 5.6), 'fade': 0.4, 'norm': -1, 'br': 80}),
 'burner-loop': (F + '413312.mp3', {'seg': (1.0, 5.2), 'loop': 0.8, 'norm': -1, 'br': 80}),
 'tyres':       (F + '104026.mp3', {'seg': (0.05, 1.6), 'fade': 0.5, 'norm': -1}),
 'splash':      (F + '442773.mp3', {'norm': -1}),
 'splash-small': (F + '398032.mp3', {'norm': -1}),
 'creak':       (F + '377552.mp3', {'norm': -1}),
 'bush-1':      (F + '106114.mp3', {'seg': (0.0, 0.85), 'fade': 0.25, 'norm': -1}),
 'bush-2':      (F + '106114.mp3', {'seg': (1.1, 1.95), 'fade': 0.25, 'norm': -1}),
 'flap':        (F + '50736.mp3', {'norm': -1}),
 'sail':        (F + '620310.mp3', {'seg': (0.02, 1.3), 'fade': 0.5, 'norm': -1}),
 'propeller':   (F + '457013.mp3', {'seg': (3.0, 9.0), 'loop': 0.8, 'norm': -3, 'br': 64}),
 'gulls':       (F + '166703.mp3', {'seg': (0.6, 5.0), 'fade': 1.0, 'norm': -1, 'br': 64}),
}
only = set(args[2:])
os.makedirs(OUT, exist_ok=True)
for name, (src, o) in T.items():
    if only and name not in only: continue
    s = aud.Sound(src); rate = int(s.specs[0]); d = s.data().astype(np.float32)
    if d.ndim == 1: d = d[:, None]
    m = d.mean(axis=1, keepdims=True)
    if 'seg' in o:
        a, b = o['seg']; extra = o.get('loop', 0)
        m = m[int(a * rate): int((b + extra) * rate)].copy()
    if 'loop' in o:
        n = int(o['loop'] * rate); body = m[:-n].copy(); tail = m[-n:]
        w = np.linspace(0, 1, n, dtype=np.float32)[:, None]
        body[:n] = body[:n] * np.sqrt(w) + tail * np.sqrt(1 - w)      # equal-power crossfade of the end into the start
        m = body
    if 'fade' in o:
        n = min(len(m), int(o['fade'] * rate)); m[-n:] *= (np.linspace(1, 0, n, dtype=np.float32)[:, None] ** 2)
        k = min(len(m), int(0.003 * rate)); m[:k] *= np.linspace(0, 1, k, dtype=np.float32)[:, None]
    if o.get('norm') is not None:
        pk = float(np.abs(m).max()) or 1.0; m = m * (10 ** (o['norm'] / 20) / pk)
    m = np.ascontiguousarray(m.astype(np.float32))
    snd = aud.Sound.buffer(m, rate)
    if rate != R: snd = snd.resample(R, True)
    path = os.path.join(OUT, name + '.mp3')
    snd.write(path, R, aud.CHANNELS_MONO, aud.FORMAT_S16, aud.CONTAINER_MP3, aud.CODEC_MP3, o.get('br', 96) * 1000, 4096)
    print(f'{name:14s} {os.path.getsize(path):8d}  {len(m)/rate:6.2f}s')
