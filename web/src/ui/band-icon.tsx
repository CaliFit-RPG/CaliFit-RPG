import { BAND_ART, type BandItemId } from "./band-art";

export { BAND_ART, BAND_ITEMS, type BandItemId } from "./band-art";

export function BandIcon(props: { id: BandItemId }) {
  return <img class="band-art" src={BAND_ART[props.id]} alt="" width={46} height={46} aria-hidden="true" />;
}
