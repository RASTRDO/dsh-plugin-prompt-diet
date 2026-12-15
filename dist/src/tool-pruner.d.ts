/**
 * Scoped tool pruning engine:
 * - Hot-reloads `agent.ctx.tools.restrict()` with clean disposer lifecycle (zero stacking)
 * - Strictly filters out reserved PTC entry `run_code` before calling `restrict()`
 * - Orphan tool reference detector (flags active prompt blocks still mentioning disabled tools)
 */
import { type DshAgentLike, type PromptBlockSnapshot, type ToolRules } from './types.js';
export declare class ToolPruner {
    private readonly disposers;
    /** Check whether the agent's current scope is running under PTC mode (`run_code` present). */
    private hasPtcRoot;
    /**
     * Apply or clear `tools.restrict()` on a live agent's scoped context.
     * Safe against disposed scopes, missing methods, and `run_code` crashes.
     */
    applyToAgent(agent: DshAgentLike, rules: ToolRules | null): {
        applied: boolean;
        error?: string;
    };
    /** Safely release the active restriction disposer for an agent/session. */
    releaseAgent(sessionId: string): void;
    /** Release all active disposers (e.g. on plugin unload or globalBypass). */
    releaseAll(): void;
}
/**
 * Scan active (non-pruned) prompt blocks for word-boundary mentions of disabled tools.
 * Mutates `block.orphanToolWarnings` in place and returns total warning count.
 */
export declare function detectOrphanToolReferences(blocks: PromptBlockSnapshot[], disabledToolNames: readonly string[]): number;
