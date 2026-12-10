import { expect, test } from 'vitest';

import { dhtSync, runScenario } from '@holochain-open-dev/tryorama';
import {
  encodeHashToBase64,
  fakeDnaHash,
  hashFrom32AndType,
  HoloHashType,
} from '@holochain/client';
import { GroupDnaProperties, GroupMembraneProof, JoinSignature } from '@theweave/group-client';

import {
  delegationPayloadBytes,
  installGroup,
  joinPayloadBytes,
  localJoinSignature,
  localKeypair,
  LocalKeypair,
  prospectiveMember,
} from './common.js';
import {
  appBundleSource,
  groupWithPolicy,
  joinWith,
  joinWithoutProof,
  settledJoinStatus,
  signJoin,
} from './membrane_proof_helpers.js';

test('joinPayloadBytes and delegationPayloadBytes match the Rust test vectors', () => {
  const dna = hashFrom32AndType(new Uint8Array(32).fill(1), HoloHashType.Dna);
  const hex = (b: Uint8Array) => Buffer.from(b).toString('hex');
  expect(hex(joinPayloadBytes(dna, hashFrom32AndType(new Uint8Array(32).fill(2), HoloHashType.Agent)))).toBe(
    '6d6f73732d67726f75702d6a6f696e2d7631842d2401010101010101010101010101010101010101010101010101010101010101017ecfcebe842024020202020202020202020202020202020202020202020202020202020202020220493dfd',
  );
  expect(
    hex(delegationPayloadBytes(dna, hashFrom32AndType(new Uint8Array(32).fill(3), HoloHashType.Agent))),
  ).toBe(
    '6d6f73732d67726f75702d696e766974652d7631842d2401010101010101010101010101010101010101010101010101010101010101017ecfcebe84202403030303030303030303030303030303030303030303030303030303030303033f5da112',
  );
});

test('no join_policy: joins without proof', async () => {
  await runScenario(async (scenario) => {
    const group = await groupWithPolicy(scenario, undefined);
    await joinWithoutProof(scenario, group);
  });
});

test('Progenitor policy: progenitor installs without proof', async () => {
  await runScenario(async (scenario) => {
    await groupWithPolicy(scenario, { type: 'Progenitor' });
  });
});

test('Progenitor policy: joiner with progenitor signature installs and is valid to the progenitor', async () => {
  await runScenario(async (scenario) => {
    const group = await groupWithPolicy(scenario, { type: 'Progenitor' });
    const [bob, bobKey] = await joinWith(scenario, group, async (k) => [await signJoin(group.alice, k)]);
    await scenario.shareAllAgents();
    await dhtSync([group.alice, bob], group.dnaHash);
    expect(await settledJoinStatus(group.alice, bobKey)).toBe('Valid');
  });
});

test('Progenitor policy: joiner without proof fails to install', async () => {
  await runScenario(async (scenario) => {
    const group = await groupWithPolicy(scenario, { type: 'Progenitor' });
    await expect(joinWithoutProof(scenario, group)).rejects.toThrow();
  });
});

test('Progenitor policy: proof signed for another agent fails', async () => {
  await runScenario(async (scenario) => {
    const group = await groupWithPolicy(scenario, { type: 'Progenitor' });
    const other = await localKeypair();
    await expect(
      joinWith(scenario, group, async () => [await signJoin(group.alice, other.pubKey)]),
    ).rejects.toThrow();
  });
});

test('Progenitor policy: proof signed over another DNA hash fails', async () => {
  await runScenario(async (scenario) => {
    // The progenitor key is held locally so the test can sign arbitrary bytes with it.
    const progenitorKeys = await localKeypair();
    const properties: GroupDnaProperties = {
      progenitor: encodeHashToBase64(progenitorKeys.pubKey),
      join_policy: { type: 'Progenitor' },
    };
    const wrongDna = await fakeDnaHash();
    const [joinerConductor, joinerKey] = await prospectiveMember(scenario);
    const proof: GroupMembraneProof = {
      signatures: [await localJoinSignature(progenitorKeys, wrongDna, joinerKey)],
    };
    await expect(
      installGroup(scenario, appBundleSource, properties, {
        conductor: joinerConductor,
        agentPubKey: joinerKey,
        membraneProof: proof,
      }),
    ).rejects.toThrow();
  });
});

test('Progenitor policy: valid proof plus one junk signature fails', async () => {
  await runScenario(async (scenario) => {
    const group = await groupWithPolicy(scenario, { type: 'Progenitor' });
    const junk = await localKeypair();
    await expect(
      joinWith(scenario, group, async (k) => {
        const real = await signJoin(group.alice, k);
        const forged: JoinSignature = { ...(await localJoinSignature(junk, group.dnaHash, k)) };
        forged.signature = new Uint8Array(64);
        return [real, forged];
      }),
    ).rejects.toThrow();
  });
});

test('Progenitor policy: proof with 65 signatures fails', async () => {
  await runScenario(async (scenario) => {
    const group = await groupWithPolicy(scenario, { type: 'Progenitor' });
    await expect(
      joinWith(scenario, group, async (k) => {
        const real = await signJoin(group.alice, k);
        const extra: JoinSignature[] = [];
        for (let i = 0; i < 64; i++) {
          extra.push(await localJoinSignature(await localKeypair(), group.dnaHash, k));
        }
        return [real, ...extra];
      }),
    ).rejects.toThrow();
  });
});

test('External 2-of-3: one signature fails, two distinct succeed', async () => {
  await runScenario(async (scenario) => {
    const keys: LocalKeypair[] = [await localKeypair(), await localKeypair(), await localKeypair()];
    const group = await groupWithPolicy(scenario, {
      type: 'External',
      content: { keys: keys.map((k) => encodeHashToBase64(k.pubKey)), threshold: 2 },
    });
    await expect(
      joinWith(scenario, group, async (k) => [await localJoinSignature(keys[0], group.dnaHash, k)]),
    ).rejects.toThrow();
    await joinWith(scenario, group, async (k) => [
      await localJoinSignature(keys[0], group.dnaHash, k),
      await localJoinSignature(keys[2], group.dnaHash, k),
    ]);
  });
});

test('AllowList: listed agent joins without proof, unlisted fails', async () => {
  await runScenario(async (scenario) => {
    const [listedConductor, listedKey] = await prospectiveMember(scenario);
    const group = await groupWithPolicy(scenario, {
      type: 'AllowList',
      content: { agents: [encodeHashToBase64(listedKey)] },
    });
    await installGroup(scenario, appBundleSource, group.properties, {
      conductor: listedConductor,
      agentPubKey: listedKey,
    });
    await expect(joinWithoutProof(scenario, group)).rejects.toThrow();
  });
});

test('malformed policy (threshold 0) fails genesis', async () => {
  await runScenario(async (scenario) => {
    const key = await localKeypair();
    await expect(
      groupWithPolicy(scenario, {
        type: 'External',
        content: { keys: [encodeHashToBase64(key.pubKey)], threshold: 0 },
      }),
    ).rejects.toThrow();
  });
});
