// Writes invented floors for the browser test of the layout page.
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { samplePlan } from './sample-plan.ts';

const folder = process.env.HOUSE_PLANS;
if (!folder?.startsWith('/tmp/')) throw new Error('Only a temporary folder is ever overwritten');
rmSync(folder, { recursive: true, force: true });
mkdirSync(folder);
writeFileSync(join(folder, 'floor-0.json'), JSON.stringify(samplePlan()));
writeFileSync(join(folder, 'floor-1.json'), JSON.stringify({ ...samplePlan(), name: 'Floor 2' }));
