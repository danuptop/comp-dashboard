# Brand asset provenance

Copied verbatim from the Up Top Search website repository `danuptop/brush-king-fern-drift`
at commit `fc0829aa590743403e695c905b0d5ce4f85c320a` (2026-09-11).

| File | Source path | SHA-256 |
|---|---|---|
| `public/mark.png` | `public/mark.png` | `a021a85209dc027efcddfb7cd91677b3a933d898c32945a224ef3b8b11291392` |
| `src/app/_fonts/Spectral-Regular.ttf` | `.grok/fonts/Spectral-Regular.ttf` | `a25b5c20bf44dacb3e1ed67a461b390ef5057cabc4b300d65fa9fa33e8bd590c` |
| `src/app/_fonts/Inter-Regular.ttf` | `.grok/fonts/Inter-Regular.ttf` | `40d692fce188e4471e2b3cba937be967878f631ad3ebbbdcd587687c7ebe0c82` |
| `src/app/_fonts/Inter-Medium.ttf` | `.grok/fonts/Inter-Medium.ttf` | `97ad806f526e41546d46365bb3a393145f75b7b1568913db74549ad8b8dba872` |

Spectral and Inter are published under the SIL Open Font License; the TTFs are used only to
render the Open Graph card at build time. Page typography loads the same families through
`next/font/google`.

## Tab icon

`src/app/icon.png` is the Up Top purple stairs favicon: the 64 px PNG (833 bytes) that Up
Top's brand rule sets for its pages and artifacts, added here on 2026-12-20. It shows the
same stairs mark as `public/mark.png`, at favicon size.

| File | SHA-256 |
|---|---|
| `src/app/icon.png` | `1d9a67d3a66fdb2d71396556c1529abc4047b584d3a9ea96535fa456a5a58b33` |

It replaces `src/app/icon.svg` and `public/favicon.svg`, a simplified three-step redrawing
copied from the website repository at the commit above (SHA-256
`a271193b58e9f0760ac59fa21f288322712a6d0aa3682b193f7a822bab6a81b5`). Both were removed, so
the stairs mark is the only tab icon this site serves. `src/lib/__tests__/brand.test.ts`
checks the hash.
