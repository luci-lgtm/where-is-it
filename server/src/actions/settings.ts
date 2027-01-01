import { z } from 'zod';
import { DEFAULT_MODEL } from '../../../shared/assistant.ts';
import type { Db } from '../db.ts';
import { AppError } from '../errors.ts';
import { defineAction } from './run.ts';

const schema = z.strictObject({ key: z.literal('model'), value: z.string().trim().min(1).max(100) });

/** The chosen AI model. */
export function currentModel(db: Db): string {
  const row = db.prepare("SELECT value FROM setting WHERE key = 'model'").get() as { value: string } | undefined;
  return row?.value ?? DEFAULT_MODEL;
}

/** Only models already on the laptop can be chosen. Asked before the transaction, which cannot wait. */
export async function checkSettings(actions: { type: string }[], installed: () => Promise<string[]>) {
  for (const { type, ...fields } of actions) {
    if (type !== 'setting.update') continue;
    const { value } = schema.parse(fields);
    if (!(await installed()).includes(value)) throw new AppError('invalid_input', `${value} is not installed on the laptop`);
  }
}

export const settingActions = {
  'setting.update': defineAction({
    schema,
    apply({ db, record }, input) {
      const row = db.prepare('SELECT id FROM setting WHERE key = ?').get(input.key) as { id: number } | undefined;
      if (row) record.update('setting', row.id, { value: input.value });
      const id = row?.id ?? record.insert('setting', input);
      return { id, summary: `AI model: ${input.value}` };
    },
  }),
};
