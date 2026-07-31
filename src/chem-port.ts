/**
 * Adapts the preload's chemistry API to the controller's `ChemPort`.
 *
 * This is a named function rather than an object literal in the composition
 * root because the literal silently lost `stereo`: the controller reads a
 * missing method as "this surface does not exist here" and returns without
 * rendering, so the analyze dock read "Analyzing…" forever while the sidecar
 * sat idle. The return type is `Required<ChemPort>`, which turns that omission
 * from an invisible runtime gap into a compile error.
 */

import type { ChemPort } from './app';
import type { MoleQLApi } from './shared/protocol';

export function chemPort(api: MoleQLApi['chem']): Required<ChemPort> {
  return {
    analyze: (input) => api.analyze(input),
    conformer: (input) => api.conformer(input),
    descriptors: (input) => api.descriptors(input),
    angles: (input) => api.angles(input),
    vsepr: (input) => api.vsepr(input),
    predict: (input) => api.predict(input),
    stereo: (input) => api.stereo(input),
  };
}
