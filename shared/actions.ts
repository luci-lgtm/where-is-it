// The request format and field types shared by the app, the server and (later) the assistant.
import { z } from 'zod';
import type { Plan, Point } from './floor-plan.ts';

export const id = z.number().int().positive();
export const name = z.string().trim().min(1).max(100);
export const unit = z.enum(['piece', 'pack', 'kg', 'g', 'l', 'ml']);
export const placeKind = z.enum(['level', 'cabin', 'room', 'furniture', 'compartment']);
/** Quantities are whole thousandths: 1.5 litres is 1500. */
export const quantity = z.number().int().min(0).max(1_000_000_000);
export const date = z.iso.date();
/** What the app's own requests may state. */
export const source = z.enum(['manual', 'assistant']);

/** One action: its `type` picks the schema for the other fields. */
export const action = z.looseObject({ type: z.string().min(1) });

export const actionRequest = z.strictObject({
  source,
  actions: z.array(action).min(1).max(50),
});

export type ActionRequest = z.infer<typeof actionRequest>;
/** Where a change came from. `claude` is set by the server only. */
export type Source = ActionRequest['source'] | 'claude';

export interface HistoryEntry {
  id: number;
  person_id: number;
  person_name: string;
  at: string;
  source: Source;
  action: string;
  summary: string;
  undoes_id: number | null;
  undone: boolean;
}

export interface HistoryPage {
  changes: HistoryEntry[];
  /** There are older ones. */
  more: boolean;
  /** Everyone who appears in the history. */
  people: { id: number; name: string }[];
}

export interface ChangeSummary {
  id: number;
  summary: string;
}

export interface Person {
  id: number;
  email: string;
  name: string | null;
  picture_url: string | null;
}

export type Unit = z.infer<typeof unit>;
export type PlaceKind = z.infer<typeof placeKind>;

export interface Place {
  id: number;
  parent_id: number | null;
  kind: PlaceKind;
  name: string;
  sort_order: number;
  /** Where it is on its level's map. */
  shape: Point[] | null;
  /** The drawing of a level or cabin. */
  plan: Plan | null;
}

export interface Product {
  id: number;
  name: string;
  unit: Unit;
  is_food: 0 | 1;
  minimum: number | null;
  last_place_id: number | null;
  tag_ids: number[];
}

export interface StockEntry {
  id: number;
  product_id: number;
  place_id: number;
  quantity: number;
  expires_on: string | null;
}

export interface Tag {
  id: number;
  name: string;
}

export interface Snapshot {
  revision: number;
  people: Person[];
  places: Place[];
  products: Product[];
  stock: StockEntry[];
  tags: Tag[];
  /** Everything still to buy, and what was ticked off in the last week. */
  shopping: ShoppingEntry[];
}

export interface ShoppingEntry {
  id: number;
  product_id: number;
  quantity: number;
  origin: 'automatic' | 'manual';
  ticked_at: string | null;
}

/** Claude's permission to act for the signed-in person. */
export interface ClaudeConnection {
  id: number;
  /** claude.ai on the web, desktop and phone, or Claude Code. */
  client: 'claude' | 'claude_code';
  created_at: string;
}

export interface ClaudeConnections {
  /** What to enter in Claude. */
  address: string;
  connections: ClaudeConnection[];
}
