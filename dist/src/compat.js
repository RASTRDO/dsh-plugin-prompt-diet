/**
 * Three-tier DSH version compatibility & runtime capability probe.
 * Never blocks unknown/newer DSH versions by hardcoded version checks;
 * instead probes actual runtime capabilities and safely degrades to
 * global bypass if any required capability is missing.
 */
import { createRequire } from 'node:module';
export const VERIFIED_DSH_VERSIONS = ['0.3.0-rc.2'];
/** Attempt to read the installed @deepseek-ai/dsh package version. */
export function detectDshVersion(overrideVersion) {
    if (overrideVersion !== undefined)
        return overrideVersion;
    const candidates = [
        () => {
            const req = createRequire(import.meta.url);
            const pkg = req('@deepseek-ai/dsh/package.json');
            return typeof pkg?.version === 'string' ? pkg.version : null;
        },
        () => {
            if (!process.argv[1])
                return null;
            const req = createRequire(process.argv[1]);
            const pkg = req('@deepseek-ai/dsh/package.json');
            return typeof pkg?.version === 'string' ? pkg.version : null;
        },
        () => {
            const v = process.env.DSH_VERSION;
            return typeof v === 'string' && v.trim().length > 0 ? v.trim() : null;
        },
    ];
    for (const probe of candidates) {
        try {
            const found = probe();
            if (found)
                return found;
        }
        catch {
            // Try next resolution anchor
        }
    }
    return null;
}
/**
 * Probe the 4 required DSH host capabilities:
 * 1. `ctx.on` + `ctx.systemPrompt` (for `'system-prompt/assemble'`)
 * 2. `ctx.on` (for `'agent/created'`)
 * 3. `ctx.llm` + `ctx.on` (for `'llm/stream'`)
 * 4. `ctx.tools.restrict` (for scoped tool pruning)
 */
export function probeRuntimeCapabilities(ctx, overrideVersion) {
    const dshVersion = detectDshVersion(overrideVersion);
    const hasEventBus = typeof ctx?.on === 'function';
    const capabilities = [
        {
            name: 'systemPrompt & system-prompt/assemble',
            ok: hasEventBus && typeof ctx?.systemPrompt === 'object' && ctx.systemPrompt !== null,
            detail: hasEventBus && ctx?.systemPrompt
                ? 'ctx.systemPrompt service and event bus available'
                : 'Missing ctx.systemPrompt or ctx.on',
        },
        {
            name: 'agent/created lifecycle hook',
            ok: hasEventBus,
            detail: hasEventBus ? 'ctx.on event registration available' : 'Missing ctx.on',
        },
        {
            name: 'llm/stream capture waterfall',
            ok: hasEventBus && typeof ctx?.llm === 'object' && ctx.llm !== null,
            detail: hasEventBus && ctx?.llm
                ? 'ctx.llm service and event bus available'
                : 'Missing ctx.llm or ctx.on',
        },
        {
            name: 'tools.restrict scoped pruning',
            ok: typeof ctx?.tools?.restrict === 'function',
            detail: typeof ctx?.tools?.restrict === 'function'
                ? 'ctx.tools.restrict() available'
                : 'Missing ctx.tools.restrict()',
        },
    ];
    const allOk = capabilities.every(c => c.ok);
    if (!allOk) {
        const missing = capabilities.filter(c => !c.ok).map(c => c.name).join(', ');
        return {
            status: 'incompatible',
            dshVersion,
            verifiedVersions: VERIFIED_DSH_VERSIONS,
            capabilities,
            summary: `检测到关键运行能力缺失 (${missing})，已自动熔断降级为全局安全旁路模式，不会影响 DSH 正常启动与运行。`,
            forcedBypass: true,
        };
    }
    if (dshVersion !== null && VERIFIED_DSH_VERSIONS.includes(dshVersion)) {
        return {
            status: 'verified',
            dshVersion,
            verifiedVersions: VERIFIED_DSH_VERSIONS,
            capabilities,
            summary: `已验证兼容的 DSH 版本 (${dshVersion})，4 项核心能力全部通过。`,
            forcedBypass: false,
        };
    }
    return {
        status: 'compatible-untested',
        dshVersion,
        verifiedVersions: VERIFIED_DSH_VERSIONS,
        capabilities,
        summary: `当前 DSH 版本 (${dshVersion ?? 'unknown'}) 未在实测列表中，但 4 项核心能力全部探测通过，已正常启用。`,
        forcedBypass: false,
    };
}
//# sourceMappingURL=compat.js.map