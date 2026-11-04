// Recast (used by the HyperFrames SDK parser) has a guarded Node os.EOL import.
// Browser compositions always serialize with LF. No operating-system access is needed.
export const EOL = "\n";
