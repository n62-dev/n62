// SPDX-License-Identifier: GPL-3.0-or-later
// R953: the entry sweep's gate (test/entrysweep.spec.ts): its fixed seed and count, run in CHUNKS tests side by side.
export const GATE_SEED = 20261130;
export const GATE_COUNT = 150;
export const CHUNKS = 6;
// R954: the value chunks (v1 v2 p1, README.md): their own seed and count, the real engine, VALUE_CHUNKS tests side by side.
export const VALUE_SEED = 20261202;
export const VALUE_COUNT = 60;
export const VALUE_CHUNKS = 3;
