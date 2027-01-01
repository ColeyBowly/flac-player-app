import type { Kept } from './brush';

/** What the music is doing. Everything is 0 to 1, and falls to 0 when nothing plays, while `t` keeps going so scenes can idle. */
export interface Moment {
  t: number; dt: number; on: boolean;
  bass: number; mid: number; treb: number; voice: number; left: number; right: number;
  /** Jumps to 1 on a beat and fades. `beats` counts them, and `hit` is true for the one frame a beat lands on. */
  beat: number; beats: number; hit: boolean;
  /** How big the music is right now next to the rest of the song: 0 in a quiet verse, 1 in a full chorus. Takes about a second to change. */
  rush: number;
  /** True for the one frame on which the music breaks loose, for the scene's big moment. Never twice within 12 seconds, and about once a minute in a song that is loud all the way. */
  drop: boolean;
  /** Loudness at a place from the lowest note, 0, to the highest, 1. Rises at once and falls slowly. */
  band(u: number): number;
}
/** The part of the scene that shows. The middle 900 by 334 is always 0, 0 to 900, 334, and more of it shows to the sides and above, or a little less to the sides. */
export interface View { l: number; r: number; top: number; w: number; h: number }
export interface Bar { w: number; h: number; at: number; hover: number; wave: number[] | null; t: number }

export interface Look {
  scene: string; name: string; hint: string;
  /** How strong the film grain is, 0 to 30. */
  grain: number;
  /** The display. Must fill everything from v.l to v.r and v.top to 334. Called once for each canvas, and returns what draws a frame. */
  start(keep: Kept): (v: View, m: Moment) => void;
  /** The position in the song, in page pixels. `wave` is the song's loudness, 0 to 1, or null when it is not known. */
  seek(b: Bar): void;
  /** The volume knob, 64 by 64 around 0, 0. */
  knob(): void;
  /**
   * The border around the display, and the one around the lists, in page pixels. Draw the top left corner in 0, 0 to 24, 24 and a stretch of the top
   * and left edges as far as 36. It is mirrored to the other corners, and the stretch from 24 to 36 repeats along the edges.
   */
  frame(): void; panel(): void;
}
