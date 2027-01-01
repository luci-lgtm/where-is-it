// The two floor plan files, read and replaced together.
import { createHash, randomUUID } from 'node:crypto';
import { readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { checkFloors, type FloorPlan, type PlanProblem } from '../../shared/floor-plan.ts';

const files = ['floor-0.json', 'floor-1.json'];

export class PlanError extends Error {
  readonly problems: PlanProblem[];

  constructor(problems: PlanProblem[]) {
    super(problems.map((p) => [p.floor, p.place, p.reason].filter(Boolean).join(': ')).join('\n'));
    this.problems = problems;
  }
}

function versionOf(contents: string[]) {
  return createHash('sha256').update(JSON.stringify(contents)).digest('hex');
}

/** The floors in the order of their files. The version changes whenever either file does. */
export function readPlans(folder: string): { floors: FloorPlan[]; version: string } {
  const contents = files.map((file) => readFileSync(join(folder, file), 'utf8'));
  const inputs = contents.map((text, i): unknown => {
    try {
      return JSON.parse(text);
    } catch (error) {
      throw new PlanError([{ floor: files[i]!, place: '', reason: (error as Error).message }]);
    }
  });
  const { floors, problems } = checkFloors(inputs);
  if (problems.length) throw new PlanError(problems);
  return { floors, version: versionOf(contents) };
}

/**
 * Replaces both files and returns the new version. Both are written to temporary files before either
 * is renamed, so that a failed write leaves the previous ones.
 */
export function writePlans(folder: string, floors: FloorPlan[]): string {
  const { problems } = checkFloors(floors);
  if (problems.length) throw new PlanError(problems);
  // Empty lists are left out, as in files written by hand.
  const contents = floors.map(
    (floor) =>
      JSON.stringify(floor, (key, value) => (key === 'places' && value.length === 0 ? undefined : value), 2) + '\n',
  );
  const temporary = files.map((file) => join(folder, `${file}.${randomUUID()}.tmp`));
  try {
    contents.forEach((text, i) => writeFileSync(temporary[i]!, text, { flush: true }));
    files.forEach((file, i) => renameSync(temporary[i]!, join(folder, file)));
  } finally {
    for (const path of temporary) rmSync(path, { force: true });
  }
  return versionOf(contents);
}
