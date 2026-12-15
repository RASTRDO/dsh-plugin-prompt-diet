/**
 * Three-tier DSH version compatibility & runtime capability probe.
 * Never blocks unknown/newer DSH versions by hardcoded version checks;
 * instead probes actual runtime capabilities and safely degrades to
 * global bypass if any required capability is missing.
 */
import type { CompatReport, DshHostContext } from './types.js';
export declare const VERIFIED_DSH_VERSIONS: readonly string[];
/** Attempt to read the installed @deepseek-ai/dsh package version. */
export declare function detectDshVersion(overrideVersion?: string | null): string | null;
/**
 * Probe the 4 required DSH host capabilities:
 * 1. `ctx.on` + `ctx.systemPrompt` (for `'system-prompt/assemble'`)
 * 2. `ctx.on` (for `'agent/created'`)
 * 3. `ctx.llm` + `ctx.on` (for `'llm/stream'`)
 * 4. `ctx.tools.restrict` (for scoped tool pruning)
 */
export declare function probeRuntimeCapabilities(ctx: DshHostContext, overrideVersion?: string | null): CompatReport;
