/**
 * What the Help screen says, held as data rather than markup.
 *
 * Help text rots quietly: a shortcut moves and the reference card starts
 * lying without anything failing. As data it can be asserted against — that
 * every mode has a shortcut, that the documented gestures are the ones the
 * classifier actually recognises, that no row renders blank.
 */

export interface HelpSection {
  id: string;
  title: string;
  /** Optional prose above the table. */
  intro?: string;
  rows: ReadonlyArray<readonly [string, string]>;
}

/**
 * The poses the classifier recognises. Kept in step with
 * `src/gesture/status-text.ts` by hand and by test — documenting a gesture that
 * does not exist is worse than documenting none.
 */
export const GESTURE_VOCABULARY: ReadonlyArray<readonly [string, string]> = [
  ['Fist', 'Close your hand and move it to rotate the molecule'],
  ['Pinch', 'Touch thumb and index finger, then move to pan the camera'],
  ['Two fists', 'Both hands closed: move them apart to zoom in, together to zoom out'],
];

export const HELP_SECTIONS: readonly HelpSection[] = [
  {
    id: 'start',
    title: 'Getting started',
    intro: 'Three ways in. None of them require knowing any chemistry first.',
    rows: [
      ['Look at one', 'Search → Browse lists the compounds built in. Click one and it appears.'],
      ['Find one', 'Search → By name takes "caffeine". By formula takes "C8H10N4O2".'],
      [
        'Build one',
        'Build mode gives you a periodic table. Click the viewport to place an atom, drag between two atoms to bond them.',
      ],
    ],
  },
  {
    id: 'modes',
    title: 'The modes',
    intro: 'One screen at a time. The first three share the 3D viewport.',
    rows: [
      ['View', 'The molecule on its own. Nothing here changes it.'],
      ['Build', 'The only mode where clicking the viewport edits the molecule.'],
      ['Analyze', 'Bond angles, VSEPR shapes, electron pairs, and stereochemistry.'],
      ['Search', 'By name, by formula, or browse what is built in.'],
      ['Library', 'Molecules you saved, stored on this machine.'],
      ['Settings', 'Gestures, motion, display, and your data.'],
      ['Help', 'This screen.'],
    ],
  },
  {
    id: 'mouse',
    title: 'Mouse and trackpad',
    rows: [
      ['Drag', 'Rotate the camera around the molecule'],
      ['Scroll', 'Zoom in and out'],
      ['Right-drag or two-finger drag', 'Pan the camera'],
      ['Click an atom (Build mode)', 'Place a bonded atom, or select, depending on the armed tool'],
      ['Double-click an atom (Build mode)', 'Erase it'],
      ['Drag atom to atom (Build mode)', 'Bond them, or cycle the bond order if already bonded'],
    ],
  },
  {
    id: 'keyboard',
    title: 'Keyboard shortcuts',
    rows: [
      ['1 – 7', 'Switch mode: View, Build, Analyze, Search, Library, Settings, Help'],
      ['G', 'Turn hand gestures on or off'],
      ['F', 'Focus mode — hide everything but the molecule'],
      ['Escape', 'Close the panel, leave focus mode, or return to View'],
      ['Cmd/Ctrl + Z', 'Undo (Build mode)'],
      ['Cmd/Ctrl + Shift + Z', 'Redo (Build mode)'],
      ['Cmd/Ctrl + D', 'Duplicate the molecule (Build mode)'],
      ['Backspace / Delete', 'Delete the selected atom (Build mode)'],
    ],
  },
  {
    id: 'gestures',
    title: 'Hand gestures',
    intro:
      'Turn them on with the Gestures button beside the viewport, with G, or from Settings. Your camera runs a hand tracker on this machine; no video is uploaded, and the app works fully without it.',
    rows: GESTURE_VOCABULARY,
  },
  {
    id: 'tiers',
    title: 'What the property panel is telling you',
    intro:
      'Values are grouped by where they came from, because a measured number and a modelled one should never look alike.',
    rows: [
      [
        'Computed',
        'Calculated from the structure itself by RDKit — molecular weight, TPSA, rotatable bonds. Exact.',
      ],
      [
        'Retrieved',
        'Looked up from PubChem — names, synonyms. As right as the database is, and attributed to it.',
      ],
      [
        'Estimated',
        'Modelled, and shown as a range whose width is the model’s own published error. The melting point uses Joback group contribution, accurate to about ±40 °C. A model that cannot handle your structure says so instead of guessing.',
      ],
    ],
  },
  {
    id: 'trouble',
    title: 'When something is wrong',
    rows: [
      [
        'Clicking the molecule does nothing',
        'You are in View or Analyze mode. Those are read-only by design — press 2 for Build.',
      ],
      [
        'The gesture button says the camera was refused',
        'Grant camera access to MoleQL in your system privacy settings, then click it again.',
      ],
      [
        'No compound name appears',
        'Name lookup is the one thing that needs the internet. Everything else keeps working offline.',
      ],
      [
        'A structure will not appear',
        'The strip under the toolbar states the valence problem. The last good geometry stays on screen until it is fixed.',
      ],
      [
        'Nothing computes at all',
        'The bundled chemistry engine did not start. Restart the app; the error at launch says what failed.',
      ],
    ],
  },
  {
    id: 'built',
    title: 'Built with',
    rows: [
      ['RDKit', 'Chemistry: structures, descriptors, stereochemistry'],
      ['NGL', '3D molecular rendering'],
      ['MediaPipe Tasks Vision', 'On-device hand tracking'],
      ['PubChem (NCBI)', 'Compound names, name search, and formula search'],
      ['Joback group contribution', 'Melting-point estimates, shown as ranges'],
    ],
  },
];
