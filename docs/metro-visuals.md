# Tbilisi metro visual specification

## Lasting visual rules

Use the existing flat-vector style. Each represented station needs distinct structure, not only a new color or caption.
Use a clear red M outside; street artwork has no new words. Existing platform signs use the chosen game language.
Keep source URLs, reference periods and uncertainty beside each drawing. Never present a historic finish as a 2026 survey.
The drawings simplify architectural forms. They do not reproduce photographs or the exact designs of copyrighted reliefs.
Do not use AI recreations or unlabeled photographs as evidence of a particular station.
Platform architecture uses an 800×330 SVG viewport starting at source y=90, clipping the source's upper strip.
It keeps its ground baseline and fits uniformly below both the top 15 percent and the current clock/goal HUD.
This crops actual vector content rather than hiding a full-height image behind the HUD.
Platform views place architecture behind the carriage, with its separate door drawing in front of the carriage.
The platform carriage and its doors share a three-quarter perspective scale; carriage-interior drawings keep their original scale.
At 800×600, the carriage spans x=100–700 and y=187.5–420; its door spans x=336.25–463.75 and y=210–420.
This leaves the architecture band y=90–187.5 and the side panels outside x=100–700 clear of a standing train.
The vault/light rhythms and column heads remain above the roof; decorative panels use clear side or overhead spaces.
Isani's decorative panel and Rustaveli's poet relief use the clear right side, outside the left stairs.
Technical University's two mosaic panels fit above the roof and between the possible stairs, including the home-stop variant.
Each station still needs the source-led two-cue recognition check; these bounds are not visual or device acceptance.

## Street world and geography

Every exterior room has a fixed width of 3200 reference units. The reference height remains 600.
The character's center is a world position. Body-safe limits subtract its drawn half-width from each end.
Normal views follow within the middle 35–65 percent. Wider views center the complete world without stretching buildings.
The scale remains the room scale; the screen position is the scaled world position minus the local view offset.
Doors, hands, players, carried objects and high-five stars share that projection. HUD and controls do not.
Zero-sized windows suspend exterior movement and publication. Restoring a window preserves world positions.

| Feature | World center | Arrangement |
|---|---|---|
| House or club door | 400 | Left destination; retained room identity. |
| Home-street apple | 800 | One independent source/return hand, separate from the house door and metro entrance. |
| Metro entrance | 1200 | Interior of the world, with walkable street on both sides. |
| McDonald's | 1600 | Between the club and the corner, using its existing door and ordering flow. |
| City sight | 1700 | One complete 800×420 setting, with its own houses and terrain, on the ground baseline. |
| Avlabari school | 2200 | Reserved frontage gap, on both home and visitor streets. |
| First-street corner | 2800 | Continue right to the landmark street. |
| Landmark-street corner | 400 | Turn left to return to the first street, then left again toward the platform. |

Existing room links remain unchanged. No continuous foot route joins two stations.
Station Square's first platform reaches the street; its passage reaches the second platform.
Technical University keeps the separate home stairs and club approach. The club street still runs left from its corner.
School and restaurant exits return beside their actual exterior portal, clear of immediate reentry reach.
Exterior arrivals leave ten reference units between the drawn body and the actual aperture edge.
The restaurant return uses the aperture's left side. School returns retain their original street identity.
Pavement and landmark-backdrop tiles preserve source aspect and repeat to cover wide or portrait views.
Decorative shop windows, stalls and cafes in street frontage are noninteractive scenery; they add no menu, prices or new room. Retained shopping centres such as Isani's landmark are interactive through their nearby entrance doorway and walkable interior: [metro.md](metro.md).
Existing sights use the incoming complete scenery and backdrop around their world anchor, without overlapping generic foreground houses.
Landmark streets select station-specific sight frontage (`tbilisi-frontage-<station>-sight.svg`), and the club street selects `tbilisi-frontage-clubStreet.svg`, so every room respects its reserved apertures (metro entrances, School No. 98, McDonald's, club door and street corners) without leaving large empty-sky gaps or slicing neighboring buildings across internal seams (`x=1300` and `x=2100`).
Native source crops draw the landmark frontage's left `x=0–1300` and right `x=2100–3200` spans; every local building group, roof, window and stroke stays complete on one side of every internal seam.
Varketili retains substantial multi-storey residential blocks alongside its playground rather than low shed-like substitutes; Isani pairs its shopping centre with complete multi-storey glazed and residential neighbors on both sides. Added neighborhood housing, balconies, canopies and park greenery across all eleven station contexts are artistic choices in the existing flat-vector style, below the top HUD strip.
Both cropped drawings share the same world origin and scale, behind the single central landmark setting.
The central 800-unit setting remains untouched; neither its artwork nor its houses repeat or mirror.
The landmark street keeps its own finite world-end walls. Its setting appears once without mirroring or tiling.
Street dogs retain their local visible-street roaming and never become network peers.
The apple drawing and its legitimate source hand use the same world anchor before and after acquisition.
Space still selects the nearest eligible hand; no door/source priority exception replaces that policy.
The source stays `street.apple`, with the existing explicit return, full-inventory refusal and four-slot rules.

## Evidence labels

Research date: December 12, 2026. A photograph's upload directory is not its capture date.
**Image** means the planning mission inspected visible photo pixels. **Text** means an accessible source described the feature.
The art uses the reference periods below. Current renovations, exact tenants, colors in monochrome photos and unreadable details remain unverified.

Shared secondary description: [Red Fedora Diary, 13 Tbilisi Metro Stations](https://www.redfedoradiary.com/tbilisi-metro-stations-georgia/).
The article identifies some illustrations as AI recreations. Its lazy-loaded image placeholders and AI images are not visual evidence.
[UrbanRail's Tbilisi page](https://www.urbanrail.net/as/tbil/tbilisi.htm) identifies the linked entrance and Station Square photographs.

| Station and drawing suffix | Platform cues | Entrance cues and period | Setting and limits |
|---|---|---|---|
| Varketili / `varketili` | Image: broad open vault, blue upper lighting, hanging lamps; grey wall bands. | Image, 2007: open stairs, light parapets, separate red M pole. | Housing, market stalls and playground sight. Current renovation finish is not verified. |
| Samgori / `samgori` | Image: low transverse beams, rectangular white columns, dark red wall panels. | Text: direct market-side stair entrance; no standalone pavilion. | Market stalls and bus-stop furniture; existing market sight and two dogs. Other sources describe white/gold renovation; art uses the photographed red-wall period. Exterior finish remains a text-based interpretation. |
| Isani / `isani` | Text: white/blue column hall and ceramic decorative panel near escalators. | Image from the 2022 architecture post: sail-like curved roof, corner supports, blue glass grid. | Glazed shopping frontage and existing shopping-center sight. Sources disagree about panel attribution/subject; the game uses an original abstract panel. |
| 300 Aragveli / `aragveli300` | Text: short pylon hall, light marble and copper relief. | Image, late 1960s: rectangular flat-roof glazed pavilion with substantial supports. | Park trees, designed cafe frontage, existing memorial and white dog. No claim that the historic pool survives; current facade colors and later restaurant layout remain unverified. |
| Avlabari / `avlabari` | Image: dark supports, blue vault accents and multicolored end screen. | Image, Craig Moore reference: broad white fascia, glass wall, grouped doors and planted upper edge. | Balcony housing, cathedral sight and fictional School No. 98. The photo does not verify the reported 2022–2024 lobby rebuild. |
| Liberty Square / `libertySquare` | Text: deep column hall and rose symbol from the 2007 renewal. | Image, 2010: broad stone canopy, grouped glass doors, stairs at the right. | Civic frontage, existing golden-rider square and brown dog. Current mall integration and exact platform finish remain unverified. |
| Rustaveli / `rustaveli` | Text: white vaults, reddish-brown marble and poet relief. | Image, 2010: deep portico, pale side piers, relief above glass doors. | Arched avenue frontage, designed cafe awnings and existing opera sight. The relief is a simplified original motif, not an exact sculpture copy. |
| Marjanishvili / `marjanishvili` | Text: ivory marble, dark inner arches, stone bench and bronze portrait. | Text plus historical square image: entrance embedded in the administrative building, not a freestanding stair shed. | Enclosing urban block, arched shop windows and theatre sight. Exact entrance door count and current colors remain unverified. |
| Station Square 1 / `stationSquare` | Image, 2022: rounded arches, pale upper hall, brown lower band and overhead sign rhythm. | Text: vestibule embedded in railway administrative building. | Market frontage and existing railway sight. Only existing surface links remain; current door rhythm is an interpretation. Passage shares this architecture. |
| Station Square 2 / `stationSquare2` | Text: broad single vault, no columns, terracotta end relief. | Shares the first platform's represented surface context. | Distinct from first-platform arches and the university's geometric vault. Exact relief details remain unverified. |
| Tsereteli / `tsereteli` | Image, 2006-11-25 collection: turquoise curved ceiling, central light strip and dark square columns. | Image, same collection: curved light parapet, descending opening and dark right wall. | Avenue shops and residential frontage; retained garden/wheel/train sight. Do not confuse this with Didube's entrance on Tsereteli Avenue. |
| Technical University / `technicalUniversity` | Text: rhombus-patterned open vault and art/science/sport mosaic relief panels. | Text: underpass entrances around Pekini/Bakhtrioni and Kostava/Sports Palace. | Campus-style glass frontage and designed seating; retained club/McDonald's geography. Exact stair fixtures are artistic choices, not photo-verified details. |

## Source URLs by station

- Varketili platform: [identified gallery](https://structurae.net/en/structures/varketili-metro-station/media), [inspected image](https://files.structurae.net/files/350high/commons/2023/06/21/varketili-metrostation.jpg), [second image](https://files.structurae.net/files/350high/commons/2023/06/21/station-varketili.jpg).
  Entrance: [2007 image](https://archive.org/download/4_20250304_20250304_1440/4.jpg), [identity/date metadata](https://archive.org/metadata/4_20250304_20250304_1440).
  [Structure description](https://metrogo.uz/en/tbilisi/stations/varketili/), [housing/market context](https://tbilisimetro.org/line-1/varketili/).
- Samgori: [identified gallery](https://structurae.net/en/structures/samgori-metro-station/media), [inspected platform](https://files.structurae.net/files/350high/commons/2023/06/21/samgori.jpg), [passage/structure description](https://metrogo.uz/en/tbilisi/stations/samgori/).
  Market entrance description: Samgori section of the shared Red Fedora guide.
- Isani: [architecture page](https://www.kathmanduandbeyond.com/isani-metro-station-tbilisi-georgia/), [inspected entrance](https://www.kathmanduandbeyond.com/wp-content/uploads/2022/04/Isani-Metro-Station-Tbilisi-Georgia-8.jpg), [historical entrance](https://www.urbanrail.net/as/tbil/tbilisi-isani.jpg), [hall description](https://metrogo.uz/en/tbilisi/stations/isani/).
- 300 Aragveli: [Tbilisi Architecture Archive](https://taa.net.ge/en/archive-geo/metro-station-300-aragveli/), [inspected late-1960s facade](https://taa.net.ge/wp-content/uploads/2022/12/MET_300A_F_3-500x313.jpg), [platform description](https://metrogo.uz/en/tbilisi/stations/300-aragveli/).
- Avlabari: [identified gallery](https://structurae.net/en/structures/avlabari-metro-station/media), [inspected platform](https://files.structurae.net/files/350high/commons/2023/06/21/avlabari.jpg), [inspected entrance](https://www.urbanrail.net/as/tbil/Tbilisi-Metro-Avlabari1.jpg), [restoration description](https://metrogo.uz/en/tbilisi/stations/avlabari/).
- Liberty Square: [inspected 2010 entrance](https://www.urbanrail.net/as/tbil/Tavisuplebis-Moedani1.jpg), [platform/rose description](https://metrogo.uz/en/tbilisi/stations/liberty-square/).
- Rustaveli: [inspected 2010 entrance](https://www.urbanrail.net/as/tbil/Rustaveli1.jpg). Platform marble, vault and relief descriptions: Rustaveli section of the shared Red Fedora guide.
- Marjanishvili: [Tbilisi Architecture Archive](https://taa.net.ge/en/archive-geo/metro-station-marjanishvili/), [inspected historical square](https://taa.net.ge/wp-content/uploads/2023/10/MET_MAR_F_09-500x332.jpg). The archive describes the entrance's building, arches, stone and portrait; the photograph does not resolve the door detail.
- Station Square 1: [inspected 2022 hall](https://www.urbanrail.net/as/tbil/Metro-Tbilisi9.jpg), [inspected track-side view](https://www.urbanrail.net/as/tbil/Metro-Tbilisi10.jpg). Entrance context: Station Square section of the shared Red Fedora guide.
- Station Square 2: Station Square 2 section of the shared Red Fedora guide describes the open vault and terracotta relief.
- Tsereteli: [inspected platform](https://archive.org/download/tseretlis-gamziri-a/TseretlisGamziri_a.jpg), [inspected entrance](https://archive.org/download/tseretlis-gamziri-a/TseretlisGamziri-entr.jpg), [identity/date metadata](https://archive.org/metadata/tseretlis-gamziri-a), [structure/park description](https://metrogo.uz/en/tbilisi/stations/tsereteli/), [street context](https://tbilisimetro.org/line-2/tsereteli/).
- Technical University: [structure/mosaic description](https://metrogo.uz/en/tbilisi/stations/technical-university/). The shared guide's Technical University section corroborates the vault, geometric pattern, mosaics and exit streets.
  [UrbanRail Entr2](https://www.urbanrail.net/as/tbil/Tbilisi-Metro-Entr2.jpg) has an unidentified caption. It is not proof of this station's entrance identity.

## Source and device limits

Wikipedia and Commons returned HTTP 429 during research. Some search providers required JavaScript or CAPTCHA.
The direct image and text URLs above succeeded selectively. They do not resolve every modern finish or relief detail.
No live browser server or iPad Safari device was available to this builder. Source-backed art still needs real visual acceptance.

## Manual acceptance checklist

1. Hide station captions and compare two structural cues on every platform, with and without a standing train.
2. Compare all 11 entrances and their home variants against the dated references. Record unresolved text-only details honestly.
3. Walk both directions on every exterior. Check continuous pavement, local frontage, clear portals and visible finite ends.
4. Rotate a phone and iPad midway. Confirm body containment, stable landmarks and fixed HUD/control positions.
5. Meet on two devices at the same entrance and side building. Resize one device; check nearby and offscreen high-five hands.
6. Return from school, McDonald's and the club. Check the same doorway, forward/reverse geography and carried objects.
7. Check all four languages, touch hold/release, keyboard blur and text-field exclusion. Verify dog touch pass-through.

Automated scene observations do not prove architectural recognition, visual layering, Safari behavior or human acceptance.
