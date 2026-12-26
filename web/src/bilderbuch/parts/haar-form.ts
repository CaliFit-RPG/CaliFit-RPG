export const DOME = "M26,120 C18,52 58,16 100,16 C142,16 182,52 174,120";

export type Front = {
  readonly top: string;
  readonly edge: ReadonlyArray<readonly [number, number]>;
  readonly ahoge?: boolean;
  readonly band?: boolean;
};
