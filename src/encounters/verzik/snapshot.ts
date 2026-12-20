export interface VerzikPublicState {
  /**
   * The fight's stage while it is active. A run started in Phase 2 reads 2, then 2.5 once the Reds
   * have started or her HP is at their threshold, until the Phase 3 actor spawns (its transition
   * included); from then on, and for a run started in Phase 3, it reads 3. Absent once the fight is
   * over.
   */
  readonly stage?: 2 | 2.5 | 3;
  /**
   * The tick of the last practice jump. The renderer drops the replaced fight's cues, those issued
   * before it (`VerzikSceneCompositor`). Kept after the kill, so a replay seek still drops them.
   */
  readonly cueCutBeforeTick?: number;
}

export interface VerzikVisuals {
  /**
   * A direct Phase 3 start's opening attack tick, published only while the opener is visible: after
   * the active form's spawn tick and before that tick, with no attack yet, not enraged and the fight
   * active. Absent otherwise, including Phase 2 starts, Webs, Enrage and natural progression.
   */
  readonly openingAttackTick?: number;
}
