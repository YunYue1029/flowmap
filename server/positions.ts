// Where the user dragged the steps of a flow: data/positions/<project>/<flow>.json.
// Kept apart from the flow, which an agent replaces whole. A flow without this file
// is arranged by the page.
import fs from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { config } from './config.ts';
import { writeJson } from './files.ts';
import { Id } from './model.ts';

const Coordinate = z.number().int().min(-10_000).max(10_000);
export const Positions = z.record(Id, z.object({ x: Coordinate, y: Coordinate }));
export type Positions = z.infer<typeof Positions>;

// project and flow are names the store has already found.
const fileOf = (project: string, flow: string) => path.join(config.dataDir, 'positions', project, `${flow}.json`);

export function readPositions(project: string, flow: string): Positions | null {
  try {
    return Positions.parse(JSON.parse(fs.readFileSync(fileOf(project, flow), 'utf8')));
  } catch (err) {
    // A damaged file only costs the arrangement, not the chart.
    if ((err as NodeJS.ErrnoException).code !== 'ENOENT') console.error(`positions of ${project}/${flow} could not be read`, err);
    return null;
  }
}

export function writePositions(project: string, flow: string, positions: Positions | null): void {
  if (positions) writeJson(fileOf(project, flow), positions);
  else fs.rmSync(fileOf(project, flow), { force: true });
}
