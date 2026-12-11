import resolve from '@rollup/plugin-node-resolve';
import replace from '@rollup/plugin-replace';
import commonjs from '@rollup/plugin-commonjs';
import typescript from '@rollup/plugin-typescript';
import { readFileSync } from 'fs';

const pkg = JSON.parse(readFileSync('./package.json'));

/** Turns an imported .css file into a Lit CSSResult that a component can list in its styles. */
function litCss() {
  return {
    name: 'lit-css',
    transform(code, id) {
      if (!id.endsWith('.css')) return null;
      return {
        code: `import { unsafeCSS } from 'lit';\nexport default unsafeCSS(${JSON.stringify(code)});`,
        map: { mappings: '' },
      };
    },
  };
}

export default {
  input: `src/index.ts`,
  output: [{ dir: 'dist', format: 'es', sourcemap: true }],
  // Indicate here external modules you don't wanna include in your bundle (i.e.: 'lodash-es')
  external: [...Object.keys(pkg.dependencies), /lit/],
  watch: {
    clearScreen: false,
  },
  plugins: [
    replace({
      "this.getDocumentEl(),'pointerdown'": "this.container,'pointerdown'",
      delimiters: ['', ''],
    }),
    litCss(),
    typescript(),
    resolve(),
    commonjs({}),
    {
      // trying to fix https://github.com/rollup/rollup/issues/4213
      closeBundle() {
        if (!process.env.ROLLUP_WATCH) {
          setTimeout(() => process.exit(0));
        }
      },
      name: 'force-close',
    },
  ],
};
