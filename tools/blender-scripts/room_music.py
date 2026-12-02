"""room_music.py - turn a downloaded recording into a piano piece for the studio (world/rooms/music/): an excerpt,
trimmed, faded and levelled, as mono 96 kbps MP3, plus its key motion (<name>.keys.json, the studio piano's keys:
[start ms, key 0..87 (A0..C8), length ms, ...], from a harmonic pitch-salience pass over the audio).

    tools/blender/blender-4.5.17-windows-x64/blender.exe -b --factory-startup -P tools/blender-scripts/room_music.py -- \
        <input audio> <name> <start s> <end s>

Example, Michael Stenov's K. 414 (IMSLP, CC BY-SA 4.0), from the soloist's first entry:
    ... room_music.py -- PMLP15367-01_Mozart-Klavierkonzert_12A-1.mp3 mozart-k414 <start> <end>
Writes world/rooms/music/<name>.mp3 and <name>.keys.json; add its source and licence to SOURCES.md.
Runs inside Blender because its audaspace decodes and encodes MP3/OGG/FLAC with nothing installed."""
import aud, sys, os, json
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.abspath(os.path.join(HERE, '..', '..', 'world', 'rooms', 'music'))
SR = 44100


def excerpt(path, a, b):
    d = aud.Sound(path).rechannel(aud.CHANNELS_MONO).resample(SR, True).data()[:, 0].astype(np.float64)
    x = d[int(a * SR):int(b * SR)].copy()
    fi, fo = (int(0.04 * SR) if a == 0 else int(0.6 * SR)), int(2.5 * SR)
    x[:fi] *= np.linspace(0, 1, fi); x[-fo:] *= np.linspace(1, 0, fo) ** 1.5
    x -= x.mean()
    x *= min(0.12 / max(np.sqrt(np.mean(x ** 2)), 1e-6), 0.95 / np.abs(x).max())
    return x


def keys(x, sr=22050, hop=256, win=4096):
    """Note events from the audio: per frame the strongest piano keys by harmonic sum, overtones of picked keys
    skipped, at most five at once; runs of three frames or more become presses."""
    x = x[::2]
    f0 = 27.5 * 2 ** (np.arange(88) / 12)
    w = np.hanning(win); n = 1 + (len(x) - win) // hop
    frames = np.lib.stride_tricks.as_strided(x, (n, win), (x.strides[0] * hop, x.strides[0]))
    M = np.log1p(np.abs(np.fft.rfft(frames * w, axis=1)).T * 200 / (win / 2))
    df = sr / win
    S = np.zeros((88, n))
    for k in range(88):
        for h, wt in ((1, 1.0), (2, 0.6), (3, 0.4), (4, 0.25)):
            bpos = f0[k] * h / df
            if bpos >= M.shape[0] - 1: break
            i = int(bpos); fr = bpos - i
            S[k] += wt * ((1 - fr) * M[i] + fr * M[i + 1])
    S = np.maximum(S - np.median(S, axis=1, keepdims=True), 0)
    on = np.zeros_like(S, bool)
    glob = np.percentile(S[S > 0], 70) if (S > 0).any() else 1
    for j in range(n):
        c = S[:, j]; top = c.max()
        if top < glob: continue
        picked = []
        for k in np.argsort(-c)[:24]:
            if c[k] < max(0.55 * top, glob) or len(picked) >= 5: break
            if 0 < k < 87 and (c[k] < c[k - 1] or c[k] < c[k + 1]): continue
            if any(k - p in (12, 19, 24, 28, 31) for p in picked): continue
            picked.append(k)
        on[picked, j] = True
    ms = hop / sr * 1000; ev = []
    for k in range(88):
        r = on[k].astype(int); r[1:-1] |= (r[:-2] & r[2:])
        d = np.diff(np.concatenate([[0], r, [0]]))
        for s, e in zip(np.where(d == 1)[0], np.where(d == -1)[0]):
            if e - s >= 3: ev.append([int(s * ms + 46), k, int(min(e - s, 400) * ms)])
    ev.sort()
    return [v for e in ev for v in e]


if __name__ == '__main__':
    src, name, a, b = sys.argv[sys.argv.index('--') + 1:][:4]
    x = excerpt(src, float(a), float(b))
    mp3 = os.path.join(OUT, name + '.mp3')
    aud.Sound.buffer(x.astype(np.float32).reshape(-1, 1), SR).write(mp3, SR, aud.CHANNELS_MONO, aud.FORMAT_S16, aud.CONTAINER_MP3, aud.CODEC_MP3, 96000, 1024)
    notes = keys(x)
    json.dump({'notes': notes}, open(os.path.join(OUT, name + '.keys.json'), 'w'), separators=(',', ':'))
    print('MUSIC %s: %.1f s, %d KB, %d presses' % (name, len(x) / SR, os.path.getsize(mp3) // 1024, len(notes) // 3))
