// Dictation for an element that owns the button and the text. It knows
// whether dictation can be offered, and stops it when the element leaves the
// DOM or is hidden. Group views stay mounted and are hidden with
// `display: none` when the user moves elsewhere, so visibility, not only
// disconnection, ends a dictation.

import type { LitElement, ReactiveController } from 'lit';
import { msg, str } from '@lit/localize';
import { notifyError } from '@holochain-open-dev/elements';

import { LOCAL_AI_ENABLED_CHANGED_EVENT } from '../persisted-store.js';
import { Dictation, type DictationState } from './dictation.js';
import { mossDictationAvailable, mossDictationHost } from './moss-dictation-host.js';

export class DictationController implements ReactiveController {
  /** True while the Transcription switch is on and a model is available. */
  available = false;
  state: DictationState = 'idle';

  private dictation: Dictation;

  private onSwitchChanged = () => {
    void this.refreshAvailability();
  };

  private visibility = new IntersectionObserver((entries) => {
    if (entries.some((e) => !e.isIntersecting)) void this.dictation.stop();
  });

  /**
   * `onText` gets each final transcript segment, trimmed.
   */
  constructor(
    private host: LitElement,
    private localAiEnabled: () => boolean,
    onText: (text: string) => void,
  ) {
    this.dictation = new Dictation(mossDictationHost(), {
      onText,
      onError: (message) => notifyError(msg(str`Dictation stopped: ${message}`)),
      onStateChange: (state) => {
        this.state = state;
        this.host.requestUpdate();
      },
    });
    host.addController(this);
  }

  hostConnected(): void {
    window.addEventListener(LOCAL_AI_ENABLED_CHANGED_EVENT, this.onSwitchChanged);
    this.visibility.observe(this.host);
    void this.refreshAvailability();
  }

  hostDisconnected(): void {
    window.removeEventListener(LOCAL_AI_ENABLED_CHANGED_EVENT, this.onSwitchChanged);
    this.visibility.disconnect();
    void this.dictation.stop();
  }

  private async refreshAvailability(): Promise<void> {
    this.available = await mossDictationAvailable(this.localAiEnabled());
    if (!this.available) void this.dictation.stop();
    this.host.requestUpdate();
  }

  toggle(): void {
    if (this.state === 'idle') void this.dictation.start();
    else void this.dictation.stop();
  }
}
