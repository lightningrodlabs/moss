import { PlayerApp, Scenario } from '@holochain-open-dev/tryorama';
import {
  ActionHash,
  AgentPubKey,
  AppBundleSource,
  DnaHash,
  encodeHashToBase64,
  fakeAgentPubKey,
  Record as HolochainRecord,
} from '@holochain/client';
import {
  GroupDnaProperties,
  GroupMembraneProof,
  InviteDelegation,
  JoinGate,
  JoinSignature,
  StewardCredential,
  StewardPermission,
} from '@theweave/group-client';

import { getCellByRoleName, GROUP_HAPP_PATH } from '../../shared.js';
import { installGroup, prospectiveMember } from './common.js';

export const appBundleSource: AppBundleSource = { type: 'path', value: GROUP_HAPP_PATH };

export type JoinStatus = 'Valid' | 'Invalid' | 'Pending';

export type Group = {
  alice: PlayerApp;
  aliceKey: AgentPubKey;
  properties: GroupDnaProperties;
  dnaHash: DnaHash;
};

/** Alice creates a group with `join_policy` and becomes its progenitor. */
export async function groupWithPolicy(
  scenario: Scenario,
  joinPolicy: JoinGate | undefined,
  allowDelegatedInvites = false,
): Promise<Group> {
  const [conductor, aliceKey] = await prospectiveMember(scenario);
  const properties: GroupDnaProperties = { progenitor: encodeHashToBase64(aliceKey) };
  if (joinPolicy) properties.join_policy = joinPolicy;
  if (allowDelegatedInvites) properties.allow_delegated_invites = true;
  const [alice] = await installGroup(scenario, appBundleSource, properties, {
    conductor,
    agentPubKey: aliceKey,
  });
  return { alice, aliceKey, properties, dnaHash: groupCell(alice).cell_id[0] };
}

export function groupCell(player: PlayerApp) {
  return getCellByRoleName(player, 'group');
}

export async function signJoin(signer: PlayerApp, joiningAgent: AgentPubKey): Promise<JoinSignature> {
  return groupCell(signer).callZome({
    zome_name: 'group',
    fn_name: 'sign_join_invitation',
    payload: joiningAgent,
  });
}

export async function delegateInvite(signer: PlayerApp, inviteKey: AgentPubKey): Promise<InviteDelegation> {
  return groupCell(signer).callZome({
    zome_name: 'group',
    fn_name: 'sign_invite_delegation',
    payload: inviteKey,
  });
}

export async function joinStatus(viewer: PlayerApp, agent: AgentPubKey): Promise<JoinStatus> {
  return groupCell(viewer).callZome({
    zome_name: 'group',
    fn_name: 'get_agent_join_status',
    payload: agent,
  });
}

/** Polls until `viewer` sees a settled join status for `agent`. */
export async function settledJoinStatus(viewer: PlayerApp, agent: AgentPubKey): Promise<JoinStatus> {
  for (let i = 0; i < 60; i++) {
    const status = await joinStatus(viewer, agent);
    if (status !== 'Pending') return status;
    await new Promise((r) => setTimeout(r, 1000));
  }
  return 'Pending';
}

/** Generates a joiner key, lets `sign` build the proof for it, and installs. */
export async function joinWith(
  scenario: Scenario,
  group: Group,
  sign: (joiningAgent: AgentPubKey) => Promise<JoinSignature[]>,
): Promise<[PlayerApp, AgentPubKey]> {
  const [conductor, key] = await prospectiveMember(scenario);
  const proof: GroupMembraneProof = { signatures: await sign(key) };
  return installGroup(scenario, appBundleSource, group.properties, {
    conductor,
    agentPubKey: key,
    membraneProof: proof,
  });
}

export async function joinWithoutProof(scenario: Scenario, group: Group) {
  const [conductor, key] = await prospectiveMember(scenario);
  return installGroup(scenario, appBundleSource, group.properties, {
    conductor,
    agentPubKey: key,
  });
}

/** The ActionHash of a credential's action, as Holochain computes it. */
export async function stewardCredential(viewer: PlayerApp, permissionHash: ActionHash): Promise<StewardCredential[]> {
  return groupCell(viewer).callZome({
    zome_name: 'group',
    fn_name: 'get_steward_credential',
    payload: permissionHash,
  });
}

/** Alice issues a steward permission for `forAgent` and returns its credential and hash. */
export async function issueStewardPermission(
  group: Group,
  forAgent: AgentPubKey,
  expiry?: number,
): Promise<[StewardCredential[], ActionHash]> {
  const permission: StewardPermission = { for_agent: forAgent, expiry };
  const record: HolochainRecord = await groupCell(group.alice).callZome({
    zome_name: 'group',
    fn_name: 'create_steward_permission',
    payload: permission,
  });
  const hash = record.signed_action.hashed.hash;
  return [await stewardCredential(group.alice, hash), hash];
}

/**
 * Alice issues a steward permission for a fresh key, then that agent joins
 * citing its own credential (plus Alice's signature when the policy needs it).
 */
export async function addSteward(
  scenario: Scenario,
  group: Group,
  opts: { expiry?: number; withProgenitorSignature?: boolean } = {},
): Promise<[PlayerApp, AgentPubKey, StewardCredential[], ActionHash]> {
  const [conductor, bobKey] = await prospectiveMember(scenario);
  const [credential, permissionHash] = await issueStewardPermission(group, bobKey, opts.expiry);
  const proof: GroupMembraneProof = {
    signatures: opts.withProgenitorSignature ? [await signJoin(group.alice, bobKey)] : [],
    own_steward_credential: credential,
  };
  const [bob] = await installGroup(scenario, appBundleSource, group.properties, {
    conductor,
    agentPubKey: bobKey,
    membraneProof: proof,
  });
  await scenario.shareAllAgents();
  if (opts.expiry === undefined) await untilSignsAsSteward(bob);
  return [bob, bobKey, credential, permissionHash];
}

/**
 * Polls until `steward` can see its own steward permission, so that the join
 * signatures it makes carry its credential. Until the permission reaches its
 * cell, `sign_join_invitation` signs with an empty credential.
 */
async function untilSignsAsSteward(steward: PlayerApp): Promise<void> {
  const probeKey = await fakeAgentPubKey();
  for (let i = 0; i < 60; i++) {
    const signature = await signJoin(steward, probeKey);
    if (signature.steward_credential.length > 0) return;
    await new Promise((r) => setTimeout(r, 1000));
  }
  throw new Error('The steward never saw its own steward permission');
}
