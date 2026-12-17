import { AUDIO_SOURCES_SERVICE, type ServiceCall } from '@theweave/api';

import { audioSourceGrantsClient } from '../audio-sources/singletons.js';
import { audioSourceReply, type TransferableReply } from '../transferable-reply.js';
import type { ToolServiceCaller } from '../audio-sources/grants-client.js';
import { serviceBridge } from './singletons.js';

/**
 * Handles a tool frame's `service-call` in the window that hosts the frame.
 * The caller comes from the iframe origin. An Audio Sources request goes
 * through the grants client, because its reply carries a transferred port that
 * only this window can receive.
 */
export async function handleFrameServiceCall(
  call: ServiceCall,
  caller: ToolServiceCaller,
  iframeKey: string | undefined,
): Promise<unknown | TransferableReply> {
  if (call.service === AUDIO_SOURCES_SERVICE && call.op === 'request') {
    return audioSourceReply(await audioSourceGrantsClient.request({ iframeKey, caller }));
  }
  return serviceBridge().callFromFrame(caller, iframeKey, {
    service: call.service,
    op: call.op,
    args: call.args,
  });
}
