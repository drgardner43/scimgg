/**
 * Fortis Colosseum wave 4 gameplay capture. The player clicked a 1x1 serpent shaman
 * in both setups. Offsets are the NPCs' southwest tiles relative to the player's true tile
 * on the swing tick. The splats exclude the greater ghost's nearby projectile impacts.
 */
export const COLOSSEUM_SCYTHE_CLEAVES = [
  {
    secondary: 'manticore',
    primaryOffset: [1, 0],
    secondaryOffset: [1, 1],
    secondarySize: 3,
    swings: [
      { tick: 365, primarySplat: 32, secondarySplat: 13 },
      { tick: 370, primarySplat: 46, secondarySplat: 1 },
      { tick: 375, primarySplat: 2, secondarySplat: 4 },
    ],
  },
  {
    secondary: 'jaguar',
    primaryOffset: [0, -1],
    secondaryOffset: [-2, -2],
    secondarySize: 2,
    swings: [
      { tick: 464, primarySplat: 30, secondarySplat: 21 },
      { tick: 469, primarySplat: 4, secondarySplat: 18 },
      { tick: 474, primarySplat: 17, secondarySplat: 6 },
    ],
  },
] as const;
