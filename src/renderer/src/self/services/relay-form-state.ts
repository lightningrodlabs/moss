import { isAllowedBrokerUrl, type RelayConfig } from '@theweave/turn-broker-client';

/** What a steward types into the Relay page's form. */
export interface RelayForm {
  brokerUrl: string;
  groupId: string;
  token: string;
  label: string;
}

/** The first field that keeps the form from being saved, or undefined when it can be saved. */
export function relayFormProblem(
  form: RelayForm,
  allowLocalHttp: boolean,
): 'url' | 'token' | undefined {
  if (!isAllowedBrokerUrl(form.brokerUrl.trim(), allowLocalHttp)) return 'url';
  if (form.token.trim() === '') return 'token';
  return undefined;
}

/** The record to save. An empty group ID means the group's DNA hash, the broker's default ID for it. */
export function formToConfig(form: RelayForm, dnaHash: string): RelayConfig {
  const config: RelayConfig = {
    version: 1,
    brokerUrl: form.brokerUrl.trim(),
    groupId: form.groupId.trim() || dnaHash,
    token: form.token.trim(),
  };
  const label = form.label.trim();
  if (label !== '') config.label = label;
  return config;
}

/**
 * The form filled from a group's record, or empty when the group has none.
 * A group ID equal to the DNA hash stays empty, so the field shows its default.
 */
export function configToForm(config: RelayConfig | undefined, dnaHash: string): RelayForm {
  const groupId = config?.groupId ?? '';
  return {
    brokerUrl: config?.brokerUrl ?? '',
    groupId: groupId === dnaHash ? '' : groupId,
    token: config?.token ?? '',
    label: config?.label ?? '',
  };
}
