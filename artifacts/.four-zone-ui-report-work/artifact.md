# Template execution contract — 四区前端 UI 真实化设计报告

## Reference

- Retained DOCX: `/Users/limou/Downloads/game-system-two/artifacts/.four-zone-ui-report-work/reference.docx`
- Source asset: `/Users/limou/.codex/plugins/cache/openai-curated-remote/openai-templates/0.1.0/skills/artifact-template-design-report/assets/reference.docx`
- SHA-256: `ba1e11258ff52659318a321462a5e598c7bed33cf991329eb91150788fcd1a7b`
- Baseline page count: 6; section count: 2.
- Render evidence: `/Users/limou/Downloads/game-system-two/artifacts/.four-zone-ui-report-work/template-reference-render/`
- Style evidence: `/Users/limou/Downloads/game-system-two/artifacts/.four-zone-ui-report-work/template-style-evidence.json`
- Audits run: section, style, heading, image, field, footnote/endnote, and content-control inventories.

## Page system

- US Letter portrait, `8.50 × 11.00 in`, for both sections.
- Margins: `1.00 in` on all four sides. Header/footer distance: `0.50 in`.
- Section 1 starts on a new page and is the cover. It has a blank footer and no visible header.
- Section 2 starts on a new page. Its recurring header contains the short report title at left and date at right; its footer contains a right-aligned `PAGE` field whose displayed numbering begins at 1 on the contents page.
- Section breaks, header/footer references, page size, orientation, and margins are preserve-only. Additional report pages may flow inside section 2 using source-derived Heading 1 page breaks.

## Typography

- Latin font system: embedded `Helvetica Neue` regular, bold, italic, and bold italic.
- Use the installed `Arial Unicode MS` family for Chinese and mixed-language report text so the headless renderer and desktop Word both retain glyph coverage.
- `Title`: 40 pt, bold, black, 1.158 line spacing, 5 pt after, keep with next.
- `Heading 1`: Helvetica Neue 24 pt, regular, black, 18 pt before, 10 pt after, keep with next/keep lines. Source section starts additionally use page-break-before.
- `Heading 2`: Helvetica Neue 15 pt, regular, black, 14 pt before, 6 pt after, keep with next/keep lines.
- Body (`normal`): source direct formatting resolves to Helvetica Neue 11 pt, black, approximately 1.15 line spacing. Body paragraphs use 6–8 pt after for rhythm.
- Caption/metadata role: 9 pt, `#595959`, left aligned, 3–5 pt after.
- Header role: 8–9 pt, `#7f7f7f`; short title left and date right.
- Keep exotic punctuation out of body text; use standard Chinese punctuation and ASCII slashes where technical paths appear.

## Lists and tables

- Bullet source pattern: `word/document.xml` source paragraphs 10–12, left indent `0.375 in`, hanging indent `0.1875 in`, 11 pt, 1.15 line spacing, 5 pt after.
- Numbered recommendation source pattern: source paragraphs 29–31, same indent/hanging rules, 9 pt after; first run is bold, remainder regular.
- Comparison table source pattern: second body table, grid widths `1800 / 3300 / 4020 twips`, 3 columns, 4 rows, gray header fill, light gray borders, compact 11 pt text. It may be cloned but its widths and header treatment must remain source-derived.
- Cover metadata table source pattern: first body table, 1 row × 3 columns. Its grid contains non-integer legacy values (`4305 / 901.666… / 4153.333…`); preserve this table in place and edit cell text only. Do not reconstruct its grid.
- Avoid adjacent tables and avoid long prose inside cells.

## Components

- Cover hero: inline image at `6.60 × 6.37 in`, centered. Replace the image content in place and use source-rectangle cropping rather than stretching.
- Cover title: source `Title` paragraph immediately after the hero image.
- Cover metadata: preserved 3-column table; subtitle at left, spacer center, author/date at right.
- Contents: source `Contents` paragraph plus the existing TOC content control and `TOC` field. Preserve the field instruction and set `w:updateFields=true`; cached results must be checked after render.
- Recurring header: `word/header1.xml`, content control tag `goog_rdk_0`, plain-text slots `Report title` and `Date`.
- Recurring footer: `word/footer1.xml`, `PAGE` field. The cover footer in `word/footer2.xml` stays blank.
- Key takeaway: source body paragraph 23, light gray fill with dark left rule; preserve two-run structure (bold label + regular explanation).
- Zone figure: full-width screenshot, `6.50 in` wide with aspect ratio preserved, followed by a compact gray caption; image paragraph keeps with caption.

## Content flow

1. Cover — project screenshot, title, purpose, author/date.
2. Contents — auto-refreshing TOC.
3. Executive summary — outcome, scope, at-a-glance bullets, key takeaway.
4. Shared design principles — invariants, realism layers, comparison table.
5. 工作室大厅 — current-state figure, preserved structure, detail design, real-state behavior.
6. 工位区 — current-state figure, preserved structure, detail design, movement/status behavior.
7. 协作室 — current-state figure, preserved structure, collaboration details, truthful occupancy/consensus behavior.
8. 评审区 — current-state figure, preserved structure, evidence/decision details, truthful queue behavior.
9. Cross-zone interaction and state truth — shared state mapping, NPC/Agent interaction, performance/accessibility.
10. Recommendations — phased implementation and acceptance gates.
11. Appendix — code/screenshot evidence and explicit non-implementation note.

## Slot map

- `word/document.xml` first drawing paragraph (`w:body/w:p[1]`, relationship to `word/media/image1.png`): rewrite hero image; preserve drawing geometry and relationship ID; add symmetric horizontal `a:srcRect` crop.
- `word/document.xml` title paragraph with style `Title` and source text `Report title`: rewrite with the Chinese report title; preserve paragraph style.
- First body table cell 1: rewrite with purpose subtitle. Cell 2 remains intentionally blank. Cell 3: rewrite with preparer/date.
- First section break paragraph: preserve unchanged.
- Contents heading paragraph and TOC SDT: localize heading to `目录`; preserve SDT, field code, bookmarks, and field structure. Cached results may change after refresh.
- Body after the TOC SDT: replace with task content built from cloned Heading 1, Heading 2, normal, bullet, numbered, table, callout, and image patterns.
- `word/header1.xml` content control `goog_rdk_0`: rewrite only the two verified plain-text nodes for short title/date; preserve SDT and all run/paragraph properties.
- `word/footer1.xml` `PAGE` and `word/footer2.xml` blank cover footer: preserve.
- Optional source placeholders are removed because no external publications were supplied; the appendix instead records local code and runtime screenshots as evidence.

## Text coverage

- Body paragraphs, both body tables, the cover drawing, section properties, TOC field/SDT, header SDT, both footers, and relationship-backed images were inventoried.
- Header and TOC text inside SDTs is not visible through `Document.paragraphs`; it is addressed by package part + SDT tag/text locator.
- No footnotes, endnotes, comments, or drawing text boxes are present.
- Fields present: one `TOC` in `word/document.xml` and one `PAGE` in `word/footer1.xml`.
- Images present at baseline: one inline image in `word/document.xml`, relationship target `word/media/image1.png`.

## Package preservation inventory

| Part | Bytes | SHA-256 | Classification |
|---|---:|---|---|
| `word/header1.xml` | 5686 | `3010e591f2a36dffc2b64e362fe20e67a65e993a8607f06b63a8daa061bb393a` | editable only at two text nodes |
| `word/footer1.xml` | 3248 | `bf540216c35427463c8c0641aec21807b95db0d662051dcc4dbf1c8ec53bdbbc` | preserve-only |
| `word/footer2.xml` | 1791 | `9b3d2efc0305fd83c2d8e706dc066614dc476c0cb3d5275537e59d50fc50f181` | preserve-only |
| `word/numbering.xml` | 5294 | `e06753dacb14f81f7fec96c6d45d9e35fe031a807121b6e5ebac5aa3d79c51ee` | preserve-only |
| `word/settings.xml` | 2152 | `fb088d0a3dbf7f5e5a5a399b898acf16aa2a6fc3b2984bc3eb0d4946f73ac005` | settings-only addition of `w:updateFields` allowed |
| `word/fontTable.xml` | 2143 | `43f86ee5fbc73932537006fb375424be633a07b66ab157c1f63194dfcf7fcc5d` | preserve-only |
| `word/_rels/fontTable.xml.rels` | 739 | `6287d4b5dba5a4965a3c4581749ed74393d8e7832e0c4d292c6f009845045c6d` | preserve-only |
| `word/styles.xml` | 6707 | `89f4471adfbd672d18aa2cb7aa969543133b6ff3e31e720582bb23ecf259f91b` | preserve-only |
| `word/document.xml` | 67073 | `e3aaa8fc42f0fe391f97c652e965e7376ad2211c1815b98a8eef4c92bb3d1f93` | editable body/cover/TOC cache |
| `word/_rels/document.xml.rels` | 1329 | `636f3b58420223a4801ff80504e3e5789eb4a11e97ef784d2b1a9c231e54ff1d` | may add screenshot relationships only |
| `_rels/.rels` | 298 | `77494e8e16bbf29213e494792349e3d49d2397a4007b2816a058337d804e79a1` | preserve-only |
| `word/fonts/HelveticaNeue-bold.ttf` | 89720 | `d55d0ca5a027475c35cfc5a9ebf038e5d0d7c5140083ec2732a67727eaeb20c5` | preserve-only |
| `word/fonts/HelveticaNeue-regular.ttf` | 90892 | `f4b06f1a460c24da8a2a62210250f662064d1ec9ed3b0ef1d673f281e5445426` | preserve-only |
| `word/fonts/HelveticaNeue-boldItalic.ttf` | 91516 | `ba7822562fd8133eef9d83d197cdb19e55cfc5a4077029e081aa38f07a7981e5` | preserve-only |
| `word/fonts/HelveticaNeue-italic.ttf` | 92888 | `a627c106749fdc7c3893c3e1385de3f73f7c311c8cf841c5a2176f55a6883cae` | preserve-only |
| `word/theme/theme1.xml` | 7642 | `742bf86bb312d06389e21644f7e861273fe4f124f422c57cce0c28360b06f32d` | preserve-only |
| `word/media/image1.png` | 2711351 | `2216d532a1983232b57b9fc9f5763d7ecc1592dbe55a1a4c4e7d29291327302e` | editable cover image slot |
| `[Content_Types].xml` | 1669 | `817fdf94119684bbf6273ffc41f29c687ffb90948e62c2896c08f8cd8fb2d853` | may add PNG defaults/overrides only if needed |

## Fidelity gates

- The retained reference and plugin source must remain byte-for-byte unchanged at the recorded SHA-256.
- Page size, margins, section count, cover/contents/body pattern, embedded fonts, theme, numbering, footer PAGE field, and header/footer geometry remain source-derived.
- All final pages must be rendered and inspected at 100% zoom; no clipping, overlap, broken table, stretched screenshot, missing Chinese glyph, stale placeholder, or incorrect page number is acceptable.
- Expected diffs: cover image/text, localized contents text and refreshed TOC cache, header text/date, rewritten body, new zone screenshot relationships, and `w:updateFields`.
- Unexplained changes to footer parts, embedded fonts, theme, numbering, root relationships, or section geometry are a failure.
