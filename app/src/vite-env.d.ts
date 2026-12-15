// SPDX-License-Identifier: GPL-3.0-or-later
/// <reference types="svelte" />
/// <reference types="vite/client" />
declare module "*.yaml" {
  const data: unknown;
  export default data;
}
/** spec/keyboard.yaml's Shift palettes alone, for their lazy chunk (vite-plugin-yaml.ts). */
declare module "*.yaml?palettes" {
  const data: unknown;
  export default data;
}
/** spec/keyboard.yaml's desktop keys (R131), for hwkeys.ts's chunk (vite-plugin-yaml.ts). */
declare module "*.yaml?desktop" {
  const data: unknown;
  export default data;
}
/** The About screen's data, built from package.json, THIRD_PARTY.md, LICENSES/ and the trust facts of tools/trust/facts.mts (vite-plugin-about.ts). */
declare module "virtual:about" {
  interface AboutPart {
    readonly name: string;
    readonly version: string;
    readonly licence: string;
    /** The first word of the Source column: its URL. */
    readonly source: string;
    readonly copyright: string;
    /** The licence ids the Licence column names ("A OR B": two). */
    readonly ids: readonly string[];
  }
  /** One of the five traps of tests/golden/README.md's table (A94; the Testing page shows none, R1018): the golden row's input (LaTeX where the row has no `input`), the value N62 shows
   *  and its mark, the true value from its note ("" where the true value is a word of enTrust). Its label and its double are words of enTrust.ts (R372). */
  interface AboutTrap {
    readonly id: string;
    readonly input: string;
    readonly expect: string;
    readonly mark: string;
    readonly truth: string;
  }
  /** The counts behind the page's sentences (tools/trust/facts.mts: the golden files, oracle-counts.json, the Giac patches' README). */
  interface AboutTrust {
    readonly golden: {
      readonly answers: number;
      readonly open: number;
      readonly computed: number;
      readonly exact: number;
      readonly mpmath: number;
      readonly crossChecked: number;
      readonly handOrGuard: number;
    };
    readonly patches: {
      readonly total: number;
      readonly sent: number;
      readonly reported: number;
      readonly applied: number;
      readonly waiting: number;
      readonly notSent: number;
      /** The date of the author's source the sentence names ("7 Nov"). */
      readonly authorDate: string;
    };
    readonly traps: readonly AboutTrap[];
  }
  const data: {
    readonly version: string;
    readonly parts: readonly AboutPart[];
    readonly licences: Readonly<Record<string, string>>;
    readonly trust: AboutTrust;
  };
  export default data;
}
/** The engine's file name under engine/: `giac.mjs` in dev and tests, `giac.<hash>.mjs` in a production build (vite.config.ts, A49). */
declare const __GIAC_MJS__: string;
/** The wasm's name under engine/, likewise (`giac.wasm` or `giac.<hash>.wasm`). */
declare const __GIAC_WASM__: string;

/** G863: the engine's loader, part of the worker's script (vite-plugin-giac-loader.ts). */
declare module "virtual:giac-loader" {
  const createGiacModule: (opts: object) => Promise<{
    cwrap(name: string, ret: "string", args: string[]): (...a: string[]) => string;
    cwrap(name: string, ret: "number", args: "number"[]): (...a: number[]) => number;
  }>;
  export default createGiacModule;
}
