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
): 'url' | 'group' | 'token' | undefined {
  if (!isAllowedBrokerUrl(form.brokerUrl.trim(), allowLocalHttp)) return 'url';
  if (form.groupId.trim() === '') return 'group';
  if (form.token.trim() === '') return 'token';
  return undefined;
}

export function formToConfig(form: RelayForm): RelayConfig {
  const config: RelayConfig = {
    version: 1,
    brokerUrl: form.brokerUrl.trim(),
    groupId: form.groupId.trim(),
    token: form.token.trim(),
  };
  const label = form.label.trim();
  if (label !== '') config.label = label;
  return config;
}

/** The form filled from a group's record, or empty when the group has none. */
export function configToForm(config: RelayConfig | undefined): RelayForm {
  return {
    brokerUrl: config?.brokerUrl ?? '',
    groupId: config?.groupId ?? '',
    token: config?.token ?? '',
    label: config?.label ?? '',
  };
}
