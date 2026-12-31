export type RGB = [number, number, number];
export interface Hit { ago: number; lanes: number; held: boolean; next: number }
export interface Moment { t: number; dt: number; beat: number; count: number; energy: number; solo: number; sing: number; fail: number; calm: boolean; low: boolean; hits: { guitar: Hit; bass: Hit; drums: Hit } }
export class Band { get ready() { return false; } draw(_g: CanvasRenderingContext2D, _m: Moment, _l: { key: RGB; rim: RGB }) {} }
