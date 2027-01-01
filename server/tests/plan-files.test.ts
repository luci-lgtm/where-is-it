import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { PlanError, readPlans, writePlans } from '../src/plan-files.ts';
import { samplePlan } from './sample-plan.ts';

const folders: string[] = [];
afterEach(() => {
  for (const folder of folders.splice(0)) {
    rmSync(folder, { recursive: true });
  }
});

function house() {
  const folder = mkdtempSync(join(tmpdir(), 'plans-'));
  folders.push(folder);
  writeFileSync(join(folder, 'floor-0.json'), JSON.stringify(samplePlan()));
  writeFileSync(join(folder, 'floor-1.json'), JSON.stringify({ ...samplePlan(), name: 'Floor 2' }));
  return folder;
}

describe('the floor plan files', () => {
  it('are replaced together, and the version follows their contents', () => {
    const folder = house();
    const { floors, version } = readPlans(folder);
    floors[1]!.order = 2;
    const saved = writePlans(folder, floors);
    expect(saved).not.toBe(version);
    expect(readPlans(folder)).toEqual({ floors, version: saved });
    expect(readdirSync(folder)).toEqual(['floor-0.json', 'floor-1.json']);
  });

  it('stay as they were when a save is refused or fails', () => {
    const folder = house();
    const before = readFileSync(join(folder, 'floor-1.json'), 'utf8');
    const { floors } = readPlans(folder);
    expect(() => writePlans(folder, [floors[0]!, floors[0]!])).toThrow(PlanError);
    rmSync(join(folder, 'floor-0.json'));
    mkdirSync(join(folder, 'floor-0.json', 'in-the-way'), { recursive: true });
    expect(() => writePlans(folder, floors)).toThrow();
    expect(readdirSync(folder)).toEqual(['floor-0.json', 'floor-1.json']);
    expect(readFileSync(join(folder, 'floor-1.json'), 'utf8')).toBe(before);
  });

  it('say which file cannot be read', () => {
    const folder = house();
    writeFileSync(join(folder, 'floor-1.json'), '{');
    expect(() => readPlans(folder)).toThrow('floor-1.json');
  });
});
