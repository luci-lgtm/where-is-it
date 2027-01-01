import { z } from 'zod';
import { id } from '../../../shared/actions.ts';
import { AppError } from '../errors.ts';
import { mustGet } from './common.ts';
import { defineAction } from './run.ts';

export const peopleActions = {
  'person.add': defineAction({
    schema: z.strictObject({ email: z.string().trim().toLowerCase().pipe(z.email()) }),
    apply({ db, record }, input) {
      if (db.prepare('SELECT 1 FROM person WHERE email = ?').get(input.email)) {
        throw new AppError('name_taken', `${input.email} already has access`);
      }
      return { id: record.insert('person', { email: input.email }), summary: `Gave access to ${input.email}` };
    },
  }),

  'person.remove': defineAction({
    schema: z.strictObject({ id }),
    apply({ db, record }, input) {
      const person = mustGet<{ email: string }>(record, 'person', input.id);
      const { total } = db.prepare('SELECT count(*) AS total FROM person').get() as { total: number };
      if (total === 1) throw new AppError('last_person', 'The last person cannot be removed');
      record.delete('person', input.id);
      return { id: input.id, summary: `Removed access for ${person.email}` };
    },
  }),
};
