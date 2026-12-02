"""Writes world/preload.json: what the home page fetches ahead of the world (modules on idle, models and textures when
the pointer comes to Fly in). Run after adding or removing a file under world/: python tools/make_preload.py"""
import json, re, pathlib
root = pathlib.Path(__file__).resolve().parent.parent
w = root / 'world'
imap = re.search(r'<script type="importmap">(.*?)</script>', (w / 'index.html').read_text(encoding='utf-8'), re.S)
cdn = sorted({v for v in json.loads(imap.group(1))['imports'].values() if v.startswith('http')})
mods = sorted(p.relative_to(root).as_posix() for d in ('engine', 'game') for p in (w / d).rglob('*.js') if 'decoders' not in p.parts)   # the Draco/Basis decoders are classic scripts the loaders fetch themselves
assets = sorted(p.relative_to(root).as_posix() for d, e in (('models', '*.glb'), ('textures', '*.jpg')) for p in (w / d).glob(e))
(w / 'preload.json').write_text(json.dumps({'cdn': cdn, 'modules': mods, 'assets': assets}, indent=0), encoding='utf-8')
print(len(cdn), len(mods), len(assets))
