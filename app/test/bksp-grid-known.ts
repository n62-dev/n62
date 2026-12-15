// SPDX-License-Identifier: GPL-3.0-or-later
// The cases of bksp-grid.spec.ts that fail today ("name|scenario"), each with the package that fixes it (R941 wrote the
// list with GRID_OUT; sandra's model, bksp-model.md). R944 (rule 3: the start of a box) and R945 (rule 2, right after a node:
// `press()`) removed every case they fixed: both lists are empty, the grid runs with nothing marked. A new key or form that fails
// the model's checks goes on a list with the package that fixes it; a marked case that passes fails the suite ("remove its mark").
export const KNOWN_R944: string[] = [];
export const KNOWN_R945: string[] = [];
