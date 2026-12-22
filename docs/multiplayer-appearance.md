# Multiplayer appearance handoff

## Live worn clothing

The live v2 protocol adds optional Outfit to Character tag 11 and ActorState tag 10.
Values are home 1, kimono 2 and school uniform 3; zero means unspecified.
Selected kimono color remains a separate profile appearance choice. Actual worn equipment determines clothing eligibility.
Uniform peers have no belt and use uniform torso and limb drawings. Missing public outfit keeps the legacy kimono appearance.
Owner uniform keeps kimono_on false; missing owner outfit derives home/kimono from that existing flag.
Character tag 13 and ActorState tag 11 carry the side the character last walked to (`Facing`: unspecified 0, left 1, right 2).
A standing kimono peer shows that side in side view; a missing side means right. Rules: [combat.md](combat.md).
The following v1 belt handoff remains diagnostic history; [multiplayer-protocol.md](multiplayer-protocol.md) defines live authority.

## Ownership and current status

TECH-140 supplies the shared appearance types and binary transport foundation.
TECH-142 owns the selected-belt rendering correction whenever the character wears the kimono, including remote avatars.
TECH-142 also supplies the selected belt through the scene's existing presence call.
TECH-141 owns the roster and public-place expansion. This handoff adds neither.

The live game uses binary Protobuf presence. TECH-140 validates and maps a supplied optional belt through Here and Players.
This transport does not change current drawing or scene publication.
TECH-142 supplies the selected belt and corrects rendering; a scene that supplies none keeps belt unknown on the wire.

## Additive contract

Source: `proto/gladius/meet/v1/meet.proto`, package `gladius.meet.v1`, version 1.
`Character` adds optional enum `belt` at tag 8. Tags 1–7 retain their types and meanings.
Both `Here.character` and `Players.players[].character` use that same Character message.
No roster field or free text carries the belt.

| Selected value in `web/src/character.ts` | Protobuf enum | Number |
|---|---|---|
| `none` | `BELT_NONE` | 1 |
| `white` | `BELT_WHITE` | 2 |
| `grey-white` | `BELT_GREY_WHITE` | 3 |
| absent or unknown selection | absent or `BELT_UNSPECIFIED` | absent or 0 |

`SharedAppearance` extends the existing `SharedCharacter` with optional `belt` using the existing `Belt` type.
`OtherPlayer` and the Here message inherit that appearance. Existing callers can continue to omit it.
`Meeting.here` keeps its original SharedCharacter input boundary, which also accepts whole character objects through structural typing.
TECH-142 can supply a typed SharedAppearance value through that existing call; no new publication method is needed.
Keeping the input boundary unchanged also preserves legacy callers with extra, untyped metadata.
Missing and unspecified mean unknown, not an explicit no-belt choice and not a white belt.
Only the explicit `none` selection means no belt.

Transport implementation must project only known selected values.
The server rejects unknown numeric client belt values; the browser drops an unknown optional server belt value without guessing a selection.
Missing or unspecified belt maps to an absent application value.
Do not infer belt from kimono color, age or gender, and do not reuse these numbers for another meaning.
TECH-141 uses envelope tags 24/25 for its separate roster. Other unused envelope tags 20–39 and Here extension tags remain available.

Before: an invented presence example using current character values:

```protobuf
character { x: 0.42 pose: POSE_STAND gender: GENDER_GIRL age: 8 kimono: "black" }
```

After: the same example with the existing grey-white selection:

```protobuf
character {
  x: 0.42 pose: POSE_STAND gender: GENDER_GIRL age: 8 kimono: "black"
  belt: BELT_GREY_WHITE
}
```

## Generated APIs and QA

- Go: `internal/meet/meetv1`, `Character.Belt *Belt`, `Character.GetBelt() Belt`, and the Belt enum.
- TypeScript: `web/src/meet/gen/gladius/meet/v1/meet_pb.ts`, optional `Character.belt`, `Belt` and `BeltSchema`.
- Application TypeScript: `SharedAppearance` in `web/src/meet/wire.ts`; Here and OtherPlayer carry its optional typed belt.
- Generated TypeScript uses `Belt.NONE`, `Belt.WHITE`, `Belt.GREY_WHITE` and `Belt.UNSPECIFIED`.
- Go's getter returns unspecified when absent. Check pointer or reflection presence when absence matters.
- Regenerate with `make proto`; lint with `make proto-lint`. Never edit generated files by hand.
- TECH-140 cross-language coverage lives in `web/src/meet/shared-time.test.ts`. Check all three selections, legacy omission and unspecified mapping.
- Check that tag 8 survives binary Here-to-Players mapping without exposing private text or changing entries and busy/progress guards.
- Keep pixel and local/remote avatar rendering acceptance in TECH-142; type/schema support alone does not prove that correction.
