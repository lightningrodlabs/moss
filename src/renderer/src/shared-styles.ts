import { sharedStyles } from '@holochain-open-dev/elements';
import '@fontsource/aileron';
import '@fontsource-variable/inter';
import { hostStyles } from './styles/host.js';
import { layoutStyles } from './styles/layout.js';
import { buttonStyles } from './styles/buttons.js';
import { surfaceStyles } from './styles/surfaces.js';
import { inputStyles } from './styles/inputs.js';
import { controlStyles } from './styles/controls.js';
import { loadingStyles } from './styles/loading.js';

/**
 * The styles that Moss components share. The colors they use come from
 * `theme/tokens.css`, which every window loads.
 */
export const mossStyles = [
  sharedStyles,
  hostStyles,
  layoutStyles,
  buttonStyles,
  surfaceStyles,
  inputStyles,
  controlStyles,
  loadingStyles,
];
