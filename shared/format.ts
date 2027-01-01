export const UNIT_LABELS = { piece: 'pcs', pack: 'packs', kg: 'kg', g: 'g', l: 'l', ml: 'ml' } as const;

/** What one tap on plus or minus changes, in thousandths. */
export const STEP = { piece: 1000, pack: 1000, kg: 1000, g: 100_000, l: 1000, ml: 100_000 } as const;

/** Thousandths to text: 1500 litres → "1.5 l". */
export function formatQuantity(thousandths: number, unit: keyof typeof UNIT_LABELS): string {
  const value = (thousandths / 1000).toLocaleString('en', { maximumFractionDigits: 3 });
  return `${value} ${unit === 'piece' && thousandths === 1000 ? 'pc' : UNIT_LABELS[unit]}`;
}
