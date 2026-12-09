import { assert, test } from 'vitest';

import { runScenario } from '@holochain-open-dev/tryorama';
import { AppBundleSource } from '@holochain/client';

import { getCellByRoleName, GROUP_HAPP_PATH } from '../../shared.js';
import { installAppWithProgenitor } from './common.js';

const EXTRA_APPS = 4;
const ROUNDS = 15;

// Disabling a group in Moss disables each of its apps in turn while other cells
// keep serving zome calls. Every zome call writes its nonce to the conductor
// database, the same database that app status changes write to. A conductor
// that reads the app status before it takes the write lock answers
// "database is locked" when a nonce is written in between.
//
// Opt-in, because the conductor that Moss ships (the fork release pinned in
// holochain-checksums.json, mdns.16 or later) passes and the stock conductor
// that `nix develop` puts on PATH does not. Put the shipped `holochain` on
// PATH and run:
//   MOSS_FORK_CONDUCTOR=1 yarn workspace tests vitest run src/group/group/disable_under_load
const shippedConductorOnPath = process.env.MOSS_FORK_CONDUCTOR === '1';

test.skipIf(!shippedConductorOnPath)(
  'Apps can be disabled and enabled while zome calls are running',
  async () => {
    await runScenario(async (scenario) => {
      const appBundleSource: AppBundleSource = { type: 'path', value: GROUP_HAPP_PATH };

      const [alice] = await installAppWithProgenitor(scenario, appBundleSource, ['group'], false);
      const adminWs = alice.conductor.adminWs();

      const appIds: string[] = [];
      for (let i = 0; i < EXTRA_APPS; i++) {
        const appInfo = await alice.conductor.installApp({
          appBundleSource,
          options: {
            installedAppId: `extra-${i}`,
            networkSeed: `extra-${i}`,
            rolesSettings: {
              group: {
                type: 'provisioned',
                value: { modifiers: { properties: { progenitor: null } } },
              },
            },
          },
        });
        await adminWs.enableApp({ installed_app_id: appInfo.installed_app_id });
        appIds.push(appInfo.installed_app_id);
      }

      const groupCell = getCellByRoleName(alice, 'group');
      const readGroupProfile = () =>
        groupCell.callZome({
          zome_name: 'group',
          fn_name: 'get_group_profile',
          payload: { input: null },
        });
      // The first call authorizes the signing credentials, which must not run concurrently.
      await readGroupProfile();

      let keepCalling = true;
      let zomeCalls = 0;
      const load = Array.from({ length: 8 }, async () => {
        while (keepCalling) {
          await readGroupProfile();
          zomeCalls++;
        }
      });

      const failures: string[] = [];
      try {
        for (let round = 0; round < ROUNDS; round++) {
          for (const installed_app_id of appIds) {
            try {
              await adminWs.disableApp({ installed_app_id });
            } catch (e) {
              failures.push(`disable ${installed_app_id} round ${round}: ${e}`);
            }
          }
          for (const installed_app_id of appIds) {
            try {
              await adminWs.enableApp({ installed_app_id });
            } catch (e) {
              failures.push(`enable ${installed_app_id} round ${round}: ${e}`);
            }
          }
        }
      } finally {
        keepCalling = false;
        await Promise.all(load);
      }

      assert.isAbove(zomeCalls, 0, 'the zome call load must actually run');
      assert.deepEqual(failures, []);
    });
  },
);
