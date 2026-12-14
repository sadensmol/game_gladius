# TECH-154 verification and acceptance checks

Status: PARTIAL. Recorded remote-headless checks cover the scope below; remaining human and physical-device acceptance stays pending.
Scene fakes prove route logic only, never appearance or Safari behavior.

Run needed browser checks headlessly in the remote run environment; never use a host session for browser testing.
Reuse the recorded remote results instead of requesting blanket owner screenshots or duplicate browser evidence.
Record browser/version, device, viewport, station, actions, actual result and local screenshot paths for each check.

## Recorded remote-headless evidence

The following paths refer to local artifacts under the TECH-154 run base, not committed repository documentation.
Use `run/qa-3.md`, `run/qa-3-browser/summary.json`, `run/qa-4.md` and `run/qa-4-browser/summary.json` for detailed results and screenshot paths.

| Recorded check | Completed scope | Boundary |
|---|---|---|
| QA3 scene review | Chromium 160.0.8195.19 and headless WebKit WPE 27.2 rendered all ten settings at 1280×720, 390×844 and 1024×768. QA inspected native captures and contact sheets. | Viewport emulation, not physical phone/tablet or iPad Safari proof; aesthetic approval remains human. |
| QA3 extreme sizes | Both engines captured Samgori and Tsereteli at 1920×720, 320×600 and rotated 844×390. | These samples do not complete the extreme-view matrix for every station. |
| QA3 routes | All ten street round-trip scenarios passed with Chromium arrows/space and emulated phone touch, including obsolete-right refusal, distant taps and repeated near taps. WebKit completed the Tsereteli keyboard route. | Supplementary scenarios use direct entries into real scenes, not normal train travel to every stop. |
| QA3 ordinary travel | The phone completed intro → setup → wardrobe → house → metro → non-home Samgori landmark → left/left platform return. | The desktop journey used explicit train-checkpoint recovery. Desktop Tsereteli's final platform leg also used recovery; neither is a single uninterrupted journey. |
| QA3 destination checks | Emulated touch covered all eleven home choices, Station Square interchange both ways, school visitor out-and-back, restaurant out-and-back, the club approach and a second-line outbound ride. | Monday's club refusal passed; before-training/late-club checks and all remaining ordinary return-line/device cases are not claimed. |
| QA4 combined-tree checks | Fresh Chromium desktop/touch and WebKit checks covered the ordinary phone Samgori journey, targeted Tsereteli returns, both settings screens, exact position, worn clothing and inventory continuity. | QA4 tested the uncommitted combined merge worktree, labeled `01d832d-merge-bb015547-qa4`; it did not repeat the full ten-scene matrix at a newly committed revision. |
| QA4 HUD and inventory | Captures cover 1280×720, 390×844, 1024×768, 844×390 and 320×600. Four inventory entries and nonzero selection survived settings and reverse travel. | Mug/four-item possessions were initialized as real scene fixtures, not acquired through a claimed normal kitchen pickup. |

QA3's original WebKit matrix recorded twelve audio-device errors; its final route and QA4 recorded no runtime errors.
Chromium pre-gesture autoplay warnings remain disclosed. None of these results proves audible physical-device output.
QA3 records the pre-merge `01d832d` build; QA4 records the combined worktree. Do not relabel either as a new browser run.

## Still-pending acceptance

Keep every original case below. Completed observations satisfy only their recorded scope, not an entire partially checked criterion.

- Physical iPad Safari portrait/landscape, first-tap audible sound, real touch behavior/latency and device keyboard behavior remain unverified.
  Headless WebKit does not close these hardware obligations; they do not authorize a host-browser session or owner screenshot request.
- Final owner aesthetic acceptance and the remaining station/extreme-view/device combinations remain pending.
- Fresh live-peer meetings, high fives, matching public-place identity, private-apartment isolation and personal-text/privacy checks remain pending.
- Before-training club admission, late-entry push-ups and remaining scheduled-club/ordinary return-line browser cases remain pending.
- Adult/age-change routes, held-input release during settings, drift checks and all remaining adversarial resize/rotation/repeat combinations remain pending.
  Recorded child routes, settings position checks and selected rotation samples do not establish every such combination.
- Keep normal item-acquisition obligations distinct from initialized mug/inventory fixtures and from automated retained behavior.

## Original acceptance cases

## Visual matrix — AC1, AC2, AC6

Inspect Varketili housing/playground, Samgori market, Isani glass shopping frontage,
300 Aragveli memorial park, Avlabari golden cathedral, Liberty Square rider column,
Rustaveli striped opera, Marjanishvili columned theatre, Station Square railway station,
and Tsereteli garden/wheel/little train.

- Happy: inspect every setting at 1280×720 desktop, 390×844 phone, and 1024×768 tablet.
  Confirm the original landmark remains recognizable, with one silhouette and no rectangular insert over unrelated houses.
  Confirm consistent building scale, shared horizon, palette, shadows, paths and vegetation.
  Check the base, pavement joins and outer edges for connected ground, not floating or intersecting buildings.
- Edge: resize to 1920×720 and 320×600, then rotate the phone to 844×390 and back.
  Confirm no cropped or duplicate landmark, stretched setting, framed sky or disconnected ground.
  Confirm clock, both settings buttons, movement controls, hands and passages stay clear.
- Safari: repeat the tablet matrix on an actual iPad with Safari, in portrait and landscape.
  Confirm first-tap sound, usable taps, no unwanted keyboard and no control overlap. Chromium emulation does not satisfy this check.

## Normal navigation — AC3, AC4, AC5, AC7

- Happy: start at intro, create a character, put on the kimono, leave through the flat,
  take the lift and metro, then visit non-home Samgori.
  Use desktop arrows/space and phone movement buttons with hand and passage taps separately.
  Go platform-left → first-street-right → landmark-left → first-street-left → original platform.
  Check arrivals beside the left passage outbound and right passage inbound, with no immediate hand or bounce.
- Edge: at the landmark walk right, tap both the old hand location and passage area, and press space.
  Remain at the landmark. Return deliberately left. Tap from afar and repeat near taps rapidly.
  Expect no distant entry and exactly one intentional transition. Repeat as an 8-year-old and adult.
- Repeat the direction trace for all ten city stops. Choose a different home stop for each.
- Preserve destinations: test all eleven home-stop choices and their private home-street return.
  Ride both lines both ways through both Station Square platforms and the interchange.
  Visit Avlabari School No. 98 and return to its originating visitor or home street.
  Follow Technical University → university street → intentional turn to club street → McDonald's and club.
  Respect the club schedule and late-entry push-up rule; do not mistake a valid refusal for a broken route.
- Edge: keep the home exception and Technical University left-turn route distinct from visitor landmark routing.
  Confirm no street passage changes metro station. Repeat after rotation and a settings visit.

## Continuity — AC8

- Happy: on first and landmark streets, note player position, worn kimono, carried mug and local dogs.
  Open character settings and game settings separately; return to the same street and position with the same items.
  Confirm Samgori's two dogs, 300 Aragveli's white dog and Liberty Square's brown dog remain local.
  With two local game sessions, confirm peers share only the matching public street/place and can still high-five.
- Edge: repeat settings during a walk and after resize. Release movement in settings; do not drift after return.
  Change character age, return, and deliberately reverse route. Keep the kimono and carried item across transitions.
  Confirm private apartments do not show public peers, unrelated streets do not acquire local dogs,
  and no personal name, text or chat appears in shared presence.

Use the recorded results for completed remote checks. Keep unperformed cases pending; this checklist does not declare final human acceptance.
