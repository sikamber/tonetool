# Third-party material

The app serves instrument samples that it downloads at build time (`npm run samples`, see
`frontend/samples.json`, which pins every file by SHA-256). They are not stored in this repository.

| Samples | Where `npm run samples` gets them | Licence |
|---|---|---|
| Grand piano (the Splendid Grand Piano, one velocity layer, as Ogg and M4A) | [smpldsnds](https://github.com/smpldsnds/sfzinstruments-splendid-grand-piano), a converted copy of the sfzinstruments Splendid Grand Piano set | Public domain: Akai released the underlying Steinway samples into the public domain in the early 2000s |

The files are used as they are, unmodified.

The samples are played with [smplr](https://github.com/danigb/smplr) (MIT).

The recording of a piece is slowed down or sped up with [Signalsmith Stretch](https://github.com/Signalsmith-Audio/signalsmith-stretch)
(MIT), through its npm package `signalsmith-stretch`, which is bundled into the frontend.
