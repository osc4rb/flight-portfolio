# Music in the rooms: sources and licences

The site is hosted in the US (GitHub Pages), so every file here must be free to use in the US: CC0, public domain
in the US, or a Creative Commons licence that allows reuse. Recordings that are public domain only in the EU
(for example pre-1972 recordings, protected in the US by the Music Modernization Act until 2032 to 2067) are not used.

Each piano file is mono 96 kbps MP3, about 70 to 80 s long, trimmed, faded and levelled. Each `*.keys.json` file
holds the studio piano's key motion as a flat list `[start ms, key 0..87 (A0..C8), length ms, ...]`.

| File | Piece | What it is | Source | Licence |
|---|---|---|---|---|
| `chopin-scherzo-1.mp3` | Chopin, Scherzo No. 1 in B minor, Op. 20 | Recording, 0:00 to 1:14.4. Alice Hwang (Musopen, 2016) | https://commons.wikimedia.org/wiki/File:Chopin_-_Scherzo_no._1_in_B_minor,_Op._20.ogg | CC0 1.0 |
| `liszt-liebestraum-3.mp3` | Liszt, Liebestraum No. 3 in A-flat, S. 541/3 | Recording, 0:08.6 to 1:29.2. Martha Goldstein on an 1851 Erard piano (Al Goldstein collection) | https://commons.wikimedia.org/wiki/File:Franz_Liszt_-_Liebestraum,_Ab_Major.ogg | CC BY-SA 2.0. Attribution: Martha Goldstein. This excerpt is shared under the same licence. |
| `beethoven-op2-no2.mp3` | Beethoven, Piano Sonata No. 2 in A, Op. 2 No. 2, I. Allegro vivace | A rendering of the score, bars 1 to 84 at a quarter note of 146, on a sampled grand piano. It is not a performance. The notes come from the public-domain Durand edition of 1915 (ed. Paul Dukas), as encoded in Humdrum by Craig Stuart Sapp; that encoding states no licence, and a faithful transcription of a public-domain score adds no new copyright in the US. The piano is the YDP Grand Piano (Zenph Studios' Yamaha Disklavier Pro samples, FreePats). | https://github.com/craigsapp/beethoven-piano-sonatas (`kern/sonata02-1.krn`); https://freepats.zenvoid.org/Piano/acoustic-grand-piano.html | The piano samples are CC BY 3.0. Attribution: FreePats (roberto@zenvoid.org), from the Zenph Studios Yamaha Disklavier Pro samples for OLPC. The rendering itself is CC BY 3.0 on the same terms. |
| `strum.mp3` | One G major chord on a steel-string acoustic guitar | the whole file, 2 s | https://commons.wikimedia.org/wiki/File:G_chord.ogg | CC BY-SA 3.0. Attribution: Silcon. This copy is shared under the same licence. |

Key motion: for the Chopin and Liszt recordings it is derived from the audio by a harmonic pitch-salience pass,
so it is believable rather than exact (no free MIDI of these passages exists). For the Beethoven rendering it is
the score's own notes, so the keys match what plays.

## Waiting for a file

- `mozart-k414.mp3` (Mozart, Piano Concerto No. 12, K. 414, I. Allegro, the piano part). No recording that is free
  in the US could be fetched automatically.
  - Commons and IMSLP hold Casadesus/Szell (1955/57), Serkin (1957) and Haebler (1955). These are public domain in
    the EU only.
  - IMSLP also holds Michael Stenov's solo-piano K. 414 I. Allegro (11:13, CC BY-SA 4.0). That is the right one, but
    IMSLP puts its downloads behind a human check.
  - No free score encoding exists to render from. The only public-domain score online is an 18th-century manuscript
    for two harpsichords.
  - Until the file is here, the piano's list leaves the Mozart out.
  - To add it, download the Stenov file from https://imslp.org/wiki/Piano_Concerto_No.12_in_A_major,_K.414/385p_(Mozart,_Wolfgang_Amadeus)
    (Recordings, Michael Stenov, 1. Allegro). Then run `tools/blender-scripts/room_music.py` (its header shows the
    command) with the soloist's first entry as the start, and add a row here (Michael Stenov, CC BY-SA 4.0,
    attribution, share-alike).
  - The same script swaps the Beethoven rendering for a recording, for example Vlada Vassilieva's Op. 2 No. 2 on
    IMSLP (CC BY-SA 4.0).
- `neon.mp3`: Oscar's own recording of his cover of the "Neon" intro, set in `site.js` → `world.music.neon`. Until it
  is here, the guitar plays `strum.mp3`. John Mayer's own recording is not used.

Fetched on 1 Dec 2026.
