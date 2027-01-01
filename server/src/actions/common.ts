import { AppError } from '../errors.ts';
import type { Recorder, Table } from './recorder.ts';

export function mustGet<T>(record: Recorder, table: Table, id: number): T {
  const row = record.get(table, id);
  if (!row) throw new AppError('not_found', 'It is not there any more. Someone may have changed it');
  return row as T;
}
