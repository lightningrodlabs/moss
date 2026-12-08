import { readFileSync } from 'node:fs';
import { assert, test } from 'vitest';

import { runScenario, Conductor } from '@holochain-open-dev/tryorama';
import { AppBundleSource, encodeHashToBase64 } from '@holochain/client';

import { GROUP_HAPP_PATH } from '../shared.js';

/**
 * Measures the CPU an idle conductor uses as the number of running group cells
 * grows. Each group is its own DNA (own network seed and progenitor), as in
 * Moss, and nothing is scheduled. Holochain's scheduler queries every running
 * cell's database every 100 ms (holochain/holochain#6093), so idle CPU grows
 * with the cell count.
 *
 * Opt-in because it takes minutes: MOSS_PERF=1 yarn workspace tests vitest run src/perf
 */

const CELL_COUNTS = (process.env.MOSS_PERF_CELLS ?? '0,10,20,40').split(',').map(Number);
const SETTLE_MS = Number(process.env.MOSS_PERF_SETTLE_MS ?? 15_000);
const SAMPLE_MS = Number(process.env.MOSS_PERF_SAMPLE_MS ?? 20_000);
const CLK_TCK = 100;

function cpuTicks(pid: number): number {
  // Fields after the parenthesized comm: utime is field 14, stime field 15.
  const stat = readFileSync(`/proc/${pid}/stat`, 'utf8');
  const fields = stat.slice(stat.lastIndexOf(')') + 2).split(' ');
  return Number(fields[11]) + Number(fields[12]);
}

/** Percent of one core the process used over `ms`. */
async function sampleCpu(pid: number, ms: number): Promise<number> {
  const t0 = cpuTicks(pid);
  const start = performance.now();
  await new Promise((r) => setTimeout(r, ms));
  const elapsedS = (performance.now() - start) / 1000;
  return ((cpuTicks(pid) - t0) / CLK_TCK / elapsedS) * 100;
}

async function installGroups(conductor: Conductor, count: number, runId: string) {
  const appBundleSource: AppBundleSource = { type: 'path', value: GROUP_HAPP_PATH };
  const adminWs = conductor.adminWs();
  for (let i = 0; i < count; i++) {
    const agent = await adminWs.generateAgentPubKey();
    const appInfo = await conductor.installApp({
      appBundleSource,
      options: {
        agentPubKey: agent,
        installedAppId: `group-${runId}-${i}`,
        rolesSettings: {
          group: {
            type: 'provisioned',
            value: {
              modifiers: {
                network_seed: `idle-cpu-${runId}-${i}`,
                properties: { progenitor: encodeHashToBase64(agent) },
              },
            },
          },
        },
      },
    });
    await adminWs.enableApp({ installed_app_id: appInfo.installed_app_id });
  }
}

test.skipIf(!process.env.MOSS_PERF)(
  'idle conductor CPU by number of running group cells',
  async () => {
    const results: { cells: number; cpuPercent: number }[] = [];

    for (const cells of CELL_COUNTS) {
      await runScenario(async (scenario) => {
        const conductor = await scenario.addConductor();
        await installGroups(conductor, cells, `${Date.now()}`);
        const pid = (conductor as unknown as { conductorProcess: { pid: number } }).conductorProcess
          .pid;
        await new Promise((r) => setTimeout(r, SETTLE_MS));
        const cpuPercent = await sampleCpu(pid, SAMPLE_MS);
        results.push({ cells, cpuPercent });
        console.log(`cells=${cells} idle cpu=${cpuPercent.toFixed(1)}% of one core`);
      });
    }

    console.table(
      results.map((r) => ({
        cells: r.cells,
        'cpu %': r.cpuPercent.toFixed(1),
        'cpu % per cell over baseline':
          r.cells === 0 ? '-' : ((r.cpuPercent - results[0].cpuPercent) / r.cells).toFixed(2),
      })),
    );
    assert.equal(results.length, CELL_COUNTS.length);
  },
  30 * 60 * 1000,
);
