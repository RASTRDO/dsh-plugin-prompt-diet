/**
 * Scoped tool pruning engine:
 * - Hot-reloads `agent.ctx.tools.restrict()` with clean disposer lifecycle (zero stacking)
 * - Strictly filters out reserved PTC entry `run_code` before calling `restrict()`
 * - Orphan tool reference detector (flags active prompt blocks still mentioning disabled tools)
 */
import { RESERVED_PTC_TOOL_NAME, } from './types.js';
export class ToolPruner {
    disposers = new Map();
    /** Check whether the agent's current scope is running under PTC mode (`run_code` present). */
    hasPtcRoot(agent) {
        try {
            const list = agent.ctx?.tools?.getAll?.();
            return Array.isArray(list) && list.some(t => t && t.name === RESERVED_PTC_TOOL_NAME);
        }
        catch {
            return false;
        }
    }
    /**
     * Apply or clear `tools.restrict()` on a live agent's scoped context.
     * Safe against disposed scopes, missing methods, and `run_code` crashes.
     */
    applyToAgent(agent, rules) {
        // Always dispose previous restriction first to prevent intersection stacking.
        this.releaseAgent(agent.id);
        if (rules === null) {
            return { applied: false };
        }
        const restrictFn = agent.ctx?.tools?.restrict;
        if (typeof restrictFn !== 'function') {
            return { applied: false, error: 'agent.ctx.tools.restrict is unavailable' };
        }
        try {
            if (rules.disableAllTools) {
                const cleanups = [];
                const disposeRestrict = restrictFn.call(agent.ctx.tools, { allow: [] });
                if (typeof disposeRestrict === 'function')
                    cleanups.push(disposeRestrict);
                // Only in PTC mode (when `run_code` is actually present) override the root registry
                // with an empty registry. In Native mode, `restrict({ allow: [] })` alone clears 100% of tools.
                const setRootFn = agent.ctx.tools.setRoot;
                if (typeof setRootFn === 'function' && this.hasPtcRoot(agent)) {
                    try {
                        const emptyRoot = {
                            register: () => () => { },
                            include: () => () => { },
                            get: () => undefined,
                            getAll: () => [],
                        };
                        const disposeRoot = setRootFn.call(agent.ctx.tools, emptyRoot);
                        if (typeof disposeRoot === 'function')
                            cleanups.push(disposeRoot);
                    }
                    catch {
                        // Fallback gracefully if host forbids empty root override
                    }
                }
                if (cleanups.length > 0) {
                    this.disposers.set(agent.id, () => {
                        for (const fn of cleanups.reverse()) {
                            try {
                                fn();
                            }
                            catch { /* ignore */ }
                        }
                    });
                }
                return { applied: true };
            }
            const disableRunCode = rules.disabledTools.includes(RESERVED_PTC_TOOL_NAME);
            // Filter out reserved PTC root entry `run_code` to prevent framework throws in restrict().
            const safeDeny = rules.disabledTools.filter(name => typeof name === 'string' && name.length > 0 && name !== RESERVED_PTC_TOOL_NAME);
            if (safeDeny.length === 0 && !disableRunCode) {
                return { applied: false };
            }
            const cleanups = [];
            if (safeDeny.length > 0) {
                const dispose = restrictFn.call(agent.ctx.tools, { deny: safeDeny });
                if (typeof dispose === 'function')
                    cleanups.push(dispose);
            }
            if (disableRunCode && this.hasPtcRoot(agent)) {
                const setRootFn = agent.ctx.tools.setRoot;
                if (typeof setRootFn === 'function') {
                    try {
                        const emptyRoot = { register: () => () => { }, include: () => () => { }, get: () => undefined, getAll: () => [] };
                        const disposeRoot = setRootFn.call(agent.ctx.tools, emptyRoot);
                        if (typeof disposeRoot === 'function')
                            cleanups.push(disposeRoot);
                    }
                    catch {
                        // Fallback gracefully if host forbids empty root override
                    }
                }
            }
            if (cleanups.length > 0) {
                this.disposers.set(agent.id, () => {
                    for (const fn of cleanups.reverse()) {
                        try {
                            fn();
                        }
                        catch { /* ignore */ }
                    }
                });
            }
            return { applied: true };
        }
        catch (err) {
            return {
                applied: false,
                error: err instanceof Error ? err.message : String(err),
            };
        }
    }
    /** Safely release the active restriction disposer for an agent/session. */
    releaseAgent(sessionId) {
        const prev = this.disposers.get(sessionId);
        if (!prev)
            return;
        this.disposers.delete(sessionId);
        try {
            prev();
        }
        catch {
            // Ignore errors if the agent scope was already disposed.
        }
    }
    /** Release all active disposers (e.g. on plugin unload or globalBypass). */
    releaseAll() {
        for (const sessionId of [...this.disposers.keys()]) {
            this.releaseAgent(sessionId);
        }
    }
}
function escapeRegex(str) {
    return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
/**
 * Scan active (non-pruned) prompt blocks for word-boundary mentions of disabled tools.
 * Mutates `block.orphanToolWarnings` in place and returns total warning count.
 */
export function detectOrphanToolReferences(blocks, disabledToolNames) {
    const uniqueTools = [...new Set(disabledToolNames.filter(t => t.length > 0 && t !== RESERVED_PTC_TOOL_NAME))];
    if (uniqueTools.length === 0)
        return 0;
    let totalWarnings = 0;
    const compiled = uniqueTools.map(name => ({
        name,
        regex: new RegExp(`\\b${escapeRegex(name)}\\b`, 'i'),
    }));
    for (const block of blocks) {
        if (block.status === 'pruned' || !block.finalText)
            continue;
        const hits = [];
        for (const { name, regex } of compiled) {
            if (regex.test(block.finalText)) {
                hits.push(name);
            }
        }
        if (hits.length > 0) {
            block.orphanToolWarnings = hits;
            totalWarnings += hits.length;
        }
    }
    return totalWarnings;
}
//# sourceMappingURL=tool-pruner.js.map