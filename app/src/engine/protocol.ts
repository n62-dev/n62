// SPDX-License-Identifier: GPL-3.0-or-later
// Messages between WorkerEngine (main thread) and the engine host (inside the worker).
import type { DefChange, DefEntry } from "./defs.ts";
import type { AnalysisRequest, AnalysisResult, CasResult, CasSettings, HomeResult, HomeSettings, SolveOutcome, SolveRequest, TableRequest } from "./types.ts";
import type { FormulaResult, Quantity, UnitCheck, UnitDims, UnitError, UnitJob } from "../units/types.ts";
import type { ConstTable } from "./constUnc.ts";
import type { ChipFactsTable } from "./chipFacts.ts";
import type { LibraryReply } from "./library.ts";
import type { MatrixRead } from "./matrixRead.ts";
import type { PlotValue } from "./plotValues.ts";

export type Request =
  /** `module`: the wasm the page compiled (G863); absent when that failed, the worker then fetches its own. */
  | { id: number; type: "init"; baseUrl: string; replay: DefEntry[]; module?: WebAssembly.Module }
  /** The stored definitions, read after the worker was started (first launch): replayed before any other request. */
  | { id: number; type: "define"; defs: DefEntry[] }
  | { id: number; type: "eval"; input: string }
  | { id: number; type: "home"; input: string; settings: HomeSettings; consts?: ConstTable; chips?: ChipFactsTable; valueOnly?: boolean; src?: string }
  | { id: number; type: "cas"; input: string; settings: CasSettings; src?: string; lent?: ChipFactsTable }
  | { id: number; type: "solve"; req: SolveRequest; settings: HomeSettings }
  | { id: number; type: "unknowns"; equations: string[] }
  | { id: number; type: "analyze"; req: AnalysisRequest; settings: HomeSettings }
  | { id: number; type: "table"; req: TableRequest; settings: HomeSettings }
  /** The unit view (G16): a job built from the Find index's factors (units/build.ts), evaluated in Home's mode. */
  | { id: number; type: "units"; job: UnitJob; settings: HomeSettings }
  /** G500: Solve with units: the dimensions of the unknowns and the equations (engine/unitDims.ts). */
  | { id: number; type: "unitDims"; equations: string[]; unknowns: string[] }
  /** R188: which of `names` hold a matrix, with their elements when `cells` (matrixRead.ts; calc/matrices.ts posts it).
   *  R189: `check`, with "typed": the grid's store to check (matrixRead.ts checkStore). */
  | { id: number; type: "matrices"; names: string[]; settings: HomeSettings; cells: boolean | "typed"; check?: string }
  /** R361: by Function definition's Giac text, the names it reads, with a variable's value, σ and unit (plotValues.ts; calc/plotValues.ts posts it). */
  | { id: number; type: "plotValues"; texts: string[]; settings: HomeSettings }
  /** R59: a library file's text at `version`, imported against the client's log (library.ts importText). */
  | { id: number; type: "library"; input: Uint8Array | string; version: number; written: number; log: DefEntry[]; replace: boolean }
  | { id: number; type: "libraryExport"; version: number; written: number; log: DefEntry[] }
  // G394: Giac's free test of engine names (giacFree.ts), one call for all
  | { id: number; type: "giacFree"; names: string[] };

/** `defs`: what an input defined or purged (defs.ts); the client keeps the log, stores it and gives it to a fresh
 *  worker after a Cancel, a crash or a relaunch. */
export type Response =
  | { id: number; type: "ready"; instantiateMs: number; initMs: number; replayMs: number }
  | { id: number; type: "defined"; replayMs: number; defs: DefChange[] }
  | { id: number; type: "result"; output: string; ok: boolean; engineMs: number; defs: DefChange[] }
  | { id: number; type: "home"; result: HomeResult; defs: DefChange[] }
  | { id: number; type: "cas"; result: CasResult; defs: DefChange[] }
  | { id: number; type: "solve"; result: SolveOutcome }
  | { id: number; type: "unknowns"; result: string[] }
  | { id: number; type: "analyze"; result: AnalysisResult }
  | { id: number; type: "table"; result: HomeResult[][] }
  | { id: number; type: "units"; result: Quantity | FormulaResult | UnitCheck | UnitError }
  | { id: number; type: "unitDims"; result: UnitDims }
  | { id: number; type: "matrices"; result: MatrixRead[] }
  | { id: number; type: "plotValues"; result: PlotValue[][] }
  | ({ id: number; type: "library" } & LibraryReply)
  | { id: number; type: "libraryExport"; text: string; skipped: { name: string; why: string }[] }
  | { id: number; type: "giacFree"; result: boolean[] }
  /** `dead` (G24, G183): the engine is not trusted after this throw (out of memory, a wasm trap, a stack overflow); the
   *  client restarts the worker. Absent: a plain error, the worker is kept. A failed init is always dead (G318,
   *  dead.ts startDead), "load" when the engine did not load. */
  | { id: number; type: "fatal"; message: string; dead?: "memory" | "crash" | "load" };
