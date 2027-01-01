import type { Place } from '../../../shared/actions.ts';
import { placeChain } from '../data/store.ts';

interface Props {
  places: Place[];
  value: number | '';
  onChange: (id: number | '') => void;
  /** This place and everything inside it cannot be chosen. */
  exclude?: number;
}

export function PlaceSelect({ places, value, onChange, exclude }: Props) {
  const options = places
    .map((place) => ({ place, chain: placeChain(places, place.id) }))
    .filter(({ chain }) => !chain.some((p) => p.id === exclude))
    .map(({ place, chain }) => ({ id: place.id, label: chain.map((p) => p.name).join(' › ') }))
    .sort((a, b) => a.label.localeCompare(b.label));
  return (
    <select required value={value} onChange={(e) => onChange(e.target.value ? Number(e.target.value) : '')}>
      <option value="">Choose a place</option>
      {options.map((option) => (
        <option key={option.id} value={option.id}>
          {option.label}
        </option>
      ))}
    </select>
  );
}
