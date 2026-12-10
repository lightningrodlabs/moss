import { assert, expect, test } from 'vitest';

import { dhtSync, runScenario } from '@holochain-open-dev/tryorama';
import { AgentPubKey, encodeHashToBase64, Record as HolochainRecord } from '@holochain/client';
import { StewardPermission } from '@theweave/group-client';

import { installGroup, localKeypair, prospectiveMember, redeemInvite } from './common.js';
import {
  addSteward,
  appBundleSource,
  delegateInvite,
  groupCell,
  groupWithPolicy,
  issueStewardPermission,
  joinWith,
  settledJoinStatus,
  signJoin,
  stewardCredential,
} from './membrane_proof_helpers.js';

test('Steward policy: first steward joins with its own permission, then admits others', async () => {
  await runScenario(async (scenario) => {
    const group = await groupWithPolicy(scenario, { type: 'Steward' });
    const [bob, bobKey] = await addSteward(scenario, group);
    expect(await settledJoinStatus(group.alice, bobKey)).toBe('Valid');
    const [, charlieKey] = await joinWith(scenario, group, async (k) => [await signJoin(bob, k)]);
    await scenario.shareAllAgents();
    expect(await settledJoinStatus(group.alice, charlieKey)).toBe('Valid');
  });
});

test('Steward policy: steward appointed by a steward joins with a two-link credential', async () => {
  await runScenario(async (scenario) => {
    const group = await groupWithPolicy(scenario, { type: 'Steward' });
    const [bob, , , bobPermissionHash] = await addSteward(scenario, group);
    const [conductor, daveKey] = await prospectiveMember(scenario);
    const permission: StewardPermission = {
      for_agent: daveKey,
      permission_hash: bobPermissionHash,
    };
    const record: HolochainRecord = await groupCell(bob).callZome({
      zome_name: 'group',
      fn_name: 'create_steward_permission',
      payload: permission,
    });
    const daveCredential = await stewardCredential(bob, record.signed_action.hashed.hash);
    expect(daveCredential.length).toBe(2);
    await installGroup(scenario, appBundleSource, group.properties, {
      conductor,
      agentPubKey: daveKey,
      membraneProof: { signatures: [], own_steward_credential: daveCredential },
    });
  });
});

test('Steward policy: progenitor signature alone fails', async () => {
  await runScenario(async (scenario) => {
    const group = await groupWithPolicy(scenario, { type: 'Steward' });
    await expect(
      joinWith(scenario, group, async (k) => [await signJoin(group.alice, k)]),
    ).rejects.toThrow();
  });
});

test('Steward policy: expiring steward permission fails to install', async () => {
  await runScenario(async (scenario) => {
    const group = await groupWithPolicy(scenario, { type: 'Steward' });
    const farFuture = (Date.now() + 1000 * 60 * 60 * 24 * 365) * 1000;
    const [conductor, bobKey] = await prospectiveMember(scenario);
    const [credential] = await issueStewardPermission(group, bobKey, farFuture);
    await expect(
      installGroup(scenario, appBundleSource, group.properties, {
        conductor,
        agentPubKey: bobKey,
        membraneProof: { signatures: [], own_steward_credential: credential },
      }),
    ).rejects.toThrow();
  });
});

test('Steward policy: member citing another steward\'s credential fails to install', async () => {
  await runScenario(async (scenario) => {
    const group = await groupWithPolicy(scenario, { type: 'Steward' });
    const [bob, , bobCredential] = await addSteward(scenario, group);
    const [carol] = await joinWith(scenario, group, async (k) => [await signJoin(bob, k)]);
    await scenario.shareAllAgents();
    await expect(
      joinWith(scenario, group, async (k) => [
        { ...(await signJoin(carol, k)), steward_credential: bobCredential },
      ]),
    ).rejects.toThrow();
  });
});

test('Steward policy: tampered steward credential fails to install', async () => {
  await runScenario(async (scenario) => {
    const group = await groupWithPolicy(scenario, { type: 'Steward' });
    const [conductor, bobKey] = await prospectiveMember(scenario);
    const [credential] = await issueStewardPermission(group, bobKey);
    const tampered = credential.map((c) => ({ ...c, signature: new Uint8Array(64) }));
    await expect(
      installGroup(scenario, appBundleSource, group.properties, {
        conductor,
        agentPubKey: bobKey,
        membraneProof: { signatures: [], own_steward_credential: tampered },
      }),
    ).rejects.toThrow();
  });
});

test('Both policy: progenitor alone fails, progenitor + steward succeeds', async () => {
  await runScenario(async (scenario) => {
    const group = await groupWithPolicy(scenario, {
      type: 'AllOf',
      content: [{ type: 'Progenitor' }, { type: 'Steward' }],
    });
    const [bob, bobKey] = await addSteward(scenario, group, { withProgenitorSignature: true });
    expect(await settledJoinStatus(group.alice, bobKey)).toBe('Valid');
    const [, charlieKey] = await joinWith(scenario, group, async (k) => [
      await signJoin(group.alice, k),
      await signJoin(bob, k),
    ]);
    await scenario.shareAllAgents();
    expect(await settledJoinStatus(group.alice, charlieKey)).toBe('Valid');
    // Last, because a failed install leaves a conductor that shareAllAgents cannot query.
    await expect(
      joinWith(scenario, group, async (k) => [await signJoin(group.alice, k)]),
    ).rejects.toThrow();
  });
});

test('Delegated: invite signed by progenitor, joiner signs with invite key, join succeeds', async () => {
  await runScenario(async (scenario) => {
    const group = await groupWithPolicy(scenario, { type: 'Progenitor' }, true);
    const inviteKey = await localKeypair();
    const invite = await delegateInvite(group.alice, inviteKey.pubKey);
    const [bob, bobKey] = await joinWith(scenario, group, async (k) => [
      await redeemInvite(invite, inviteKey, group.dnaHash, k),
    ]);
    await scenario.shareAllAgents();
    await dhtSync([group.alice, bob], group.dnaHash);
    expect(await settledJoinStatus(group.alice, bobKey)).toBe('Valid');
  });
});

test('Delegated: same invite used by two different agents, both succeed', async () => {
  await runScenario(async (scenario) => {
    const group = await groupWithPolicy(scenario, { type: 'Progenitor' }, true);
    const inviteKey = await localKeypair();
    const invite = await delegateInvite(group.alice, inviteKey.pubKey);
    const redeem = async (k: AgentPubKey) => [await redeemInvite(invite, inviteKey, group.dnaHash, k)];
    const [, bobKey] = await joinWith(scenario, group, redeem);
    const [, carolKey] = await joinWith(scenario, group, redeem);
    assert(encodeHashToBase64(bobKey) !== encodeHashToBase64(carolKey));
  });
});

test('Delegated: rejected when allow_delegated_invites is false', async () => {
  await runScenario(async (scenario) => {
    const group = await groupWithPolicy(scenario, { type: 'Progenitor' }, false);
    const inviteKey = await localKeypair();
    const invite = await delegateInvite(group.alice, inviteKey.pubKey);
    await expect(
      joinWith(scenario, group, async (k) => [await redeemInvite(invite, inviteKey, group.dnaHash, k)]),
    ).rejects.toThrow();
  });
});

test('Delegated: invite key signature over a different agent fails', async () => {
  await runScenario(async (scenario) => {
    const group = await groupWithPolicy(scenario, { type: 'Progenitor' }, true);
    const inviteKey = await localKeypair();
    const invite = await delegateInvite(group.alice, inviteKey.pubKey);
    const someoneElse = await localKeypair();
    await expect(
      joinWith(scenario, group, async () => [
        await redeemInvite(invite, inviteKey, group.dnaHash, someoneElse.pubKey),
      ]),
    ).rejects.toThrow();
  });
});

test('Delegated: delegation from a member citing another steward\'s credential fails to install', async () => {
  await runScenario(async (scenario) => {
    const group = await groupWithPolicy(scenario, { type: 'Steward' }, true);
    const [bob, , bobCredential] = await addSteward(scenario, group);
    const [carol] = await joinWith(scenario, group, async (k) => [await signJoin(bob, k)]);
    await scenario.shareAllAgents();
    const inviteKey = await localKeypair();
    const invite = await delegateInvite(carol, inviteKey.pubKey);
    await expect(
      joinWith(scenario, group, async (k) => [
        {
          ...(await redeemInvite(invite, inviteKey, group.dnaHash, k)),
          steward_credential: bobCredential,
        },
      ]),
    ).rejects.toThrow();
  });
});
