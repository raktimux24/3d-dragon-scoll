# Custom Dragon GLB Model Drop-In

Place a rigged Western dragon `.glb` file at:

```
public/models/dragon.glb
```

`src/scene/DragonRig.js` automatically attempts to load `/models/dragon.glb` using `GLTFLoader` + `DRACOLoader` (with local decoders served from `/draco/`).

## Expected Bone / Node Names (case-insensitive, flexible aliases)
- `Head` (aliases: `head`, `skull`, `cranium`)
- `Neck` (aliases: `neck`, `neck_01`, `neckbase`)
- `NeckUpper` (optional: `neck_02`, `neck_upper`, `neckmid`)
- `Jaw` (aliases: `jaw`, `mandible`, `lower_jaw`)
- `Wing_L` (aliases: `wing_l`, `leftwing`, `wing.l`, `l_wing`)
- `Wing_R` (aliases: `wing_r`, `rightwing`, `wing.r`, `r_wing`)
- `Chest` (aliases: `chest`, `spine`, `torso`, `upperbody`)
- `Mouth` / `MouthAnchor` (optional — if missing, an anchor is attached forward-down in `Head` local space)

If `/models/dragon.glb` is absent or fails to load, the built-in articulated procedural volcanic dragon rig activates seamlessly with full mouse tracking, jaw opening, breathing, backlit wing membranes, magma veins, and scroll-driven fire breath.
