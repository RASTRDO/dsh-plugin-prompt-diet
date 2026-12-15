/**
 * Host-side RPC API & TypertRemoteService adapter for dsh-plugin-prompt-diet.
 * - `PromptDietServiceApi`: pure, zero-dependency business API (directly unit-testable)
 * - `registerPromptDietRemote`: mounts a `TypertRemoteService` ("promptDiet") on the
 *   DSH Host Context using dynamic host resolution (zero `@deepseek-ai/*` in dependencies).
 */
var __runInitializers = (this && this.__runInitializers) || function (thisArg, initializers, value) {
    var useValue = arguments.length > 2;
    for (var i = 0; i < initializers.length; i++) {
        value = useValue ? initializers[i].call(thisArg, value) : initializers[i].call(thisArg);
    }
    return useValue ? value : void 0;
};
var __esDecorate = (this && this.__esDecorate) || function (ctor, descriptorIn, decorators, contextIn, initializers, extraInitializers) {
    function accept(f) { if (f !== void 0 && typeof f !== "function") throw new TypeError("Function expected"); return f; }
    var kind = contextIn.kind, key = kind === "getter" ? "get" : kind === "setter" ? "set" : "value";
    var target = !descriptorIn && ctor ? contextIn["static"] ? ctor : ctor.prototype : null;
    var descriptor = descriptorIn || (target ? Object.getOwnPropertyDescriptor(target, contextIn.name) : {});
    var _, done = false;
    for (var i = decorators.length - 1; i >= 0; i--) {
        var context = {};
        for (var p in contextIn) context[p] = p === "access" ? {} : contextIn[p];
        for (var p in contextIn.access) context.access[p] = contextIn.access[p];
        context.addInitializer = function (f) { if (done) throw new TypeError("Cannot add initializers after decoration has completed"); extraInitializers.push(accept(f || null)); };
        var result = (0, decorators[i])(kind === "accessor" ? { get: descriptor.get, set: descriptor.set } : descriptor[key], context);
        if (kind === "accessor") {
            if (result === void 0) continue;
            if (result === null || typeof result !== "object") throw new TypeError("Object expected");
            if (_ = accept(result.get)) descriptor.get = _;
            if (_ = accept(result.set)) descriptor.set = _;
            if (_ = accept(result.init)) initializers.unshift(_);
        }
        else if (_ = accept(result)) {
            if (kind === "field") initializers.unshift(_);
            else descriptor[key] = _;
        }
    }
    if (target) Object.defineProperty(target, contextIn.name, descriptor);
    done = true;
};
import { createRequire } from 'node:module';
import { exportSanitizedProfiles, importSanitizedProfiles } from './config-store.js';
import { BUILTIN_GLOSSARY } from './glossary.js';
import { createProfileFromIdentity, findMatchingProfile } from './matcher.js';
import { processPreStepInjections, processPromptAssembly } from './prompt-pruner.js';
import { detectOrphanToolReferences } from './tool-pruner.js';
import { RESERVED_PTC_TOOL_NAME, } from './types.js';
export const AUTHOR_ATTRIBUTION = '作者本人不参与任何代码开发，仅提供创思与作为 Ctrl+C + Ctrl+V';
export const REMOTE_SERVICE_NAME = 'promptDiet';
export const REMOTE_UPDATED_EVENT = 'prompt-diet/updated';
/** Pure Host-side RPC method implementation (shared by TypertRemoteService and unit tests). */
export class PromptDietServiceApi {
    runtime;
    constructor(runtime) {
        this.runtime = runtime;
    }
    async getState() {
        const cfg = this.runtime.store.get();
        return {
            pluginVersion: '0.2.0',
            attribution: AUTHOR_ATTRIBUTION,
            glossary: BUILTIN_GLOSSARY,
            compat: this.runtime.compat,
            config: {
                globalBypass: cfg.globalBypass,
                captureLimit: cfg.captureLimit,
            },
            profiles: cfg.profiles,
            captures: this.runtime.captures.list().map(c => ({
                id: c.id,
                timestamp: c.timestamp,
                ...(c.sessionId ? { sessionId: c.sessionId } : {}),
                ...(c.purpose ? { purpose: c.purpose } : {}),
                identity: c.identity,
                matchedProfileId: c.matchedProfileId,
                matchedProfileName: c.matchedProfileName,
                bypassed: c.bypassed,
                rawTotalTokens: c.totals.rawTotalTokens,
                finalTotalTokens: c.totals.finalTotalTokens,
                savedTokens: c.totals.savedTokens,
                savedPercent: c.totals.savedPercent,
            })),
        };
    }
    async getCapture(id) {
        return this.runtime.captures.list().find(c => c.id === id) ?? null;
    }
    async clearCaptures() {
        this.runtime.captures.clear();
        this.runtime.notifyUpdated('captures-cleared');
        return { ok: true };
    }
    async setBypass(enabled) {
        const next = this.runtime.store.update(cfg => ({ ...cfg, globalBypass: Boolean(enabled) }));
        return { ok: true, globalBypass: next.globalBypass };
    }
    async bindFromCapture(payload) {
        const found = this.runtime.captures.list().find(c => c.id === payload?.captureId);
        if (!found) {
            throw new Error(`Capture not found: ${payload?.captureId ?? ''}`);
        }
        const profile = createProfileFromIdentity(found.identity, payload?.name);
        this.runtime.store.update(cfg => ({
            ...cfg,
            profiles: [...cfg.profiles, profile],
        }));
        this.runtime.baselines.mergeFromCapture(profile.id, found);
        return { ok: true, profile };
    }
    async updateProfile(id, patch) {
        let updated = null;
        this.runtime.store.update(cfg => ({
            ...cfg,
            profiles: cfg.profiles.map(p => {
                if (p.id !== id)
                    return p;
                updated = { ...p, ...patch, id: p.id };
                return updated;
            }),
        }));
        if (!updated)
            throw new Error(`Profile not found: ${id}`);
        return { ok: true, profile: updated };
    }
    async deleteProfile(id) {
        let removed = false;
        this.runtime.store.update(cfg => {
            const next = cfg.profiles.filter(p => p.id !== id);
            removed = next.length !== cfg.profiles.length;
            return { ...cfg, profiles: next };
        });
        if (!removed)
            throw new Error(`Profile not found: ${id}`);
        this.runtime.baselines.delete(id);
        return { ok: true };
    }
    async exportProfile(profileId) {
        const profile = this.runtime.store.get().profiles.find(p => p.id === profileId);
        if (!profile)
            throw new Error(`Profile not found: ${profileId}`);
        const safeFileName = `prompt-diet-${profile.id.replace(/[^a-zA-Z0-9_-]/g, '_')}.json`;
        return {
            fileName: safeFileName,
            data: exportSanitizedProfiles([profile]),
        };
    }
    async importRules(payload) {
        const imported = importSanitizedProfiles(payload?.data);
        if (imported.length === 0) {
            throw new Error('Invalid or empty sanitized profile export payload');
        }
        if (payload?.targetProfileId) {
            const tpl = imported[0];
            let applied = null;
            this.runtime.store.update(cfg => ({
                ...cfg,
                profiles: cfg.profiles.map(p => {
                    if (p.id !== payload.targetProfileId)
                        return p;
                    // Strictly preserve user's local match criteria
                    applied = { ...p, promptRules: tpl.promptRules, toolRules: tpl.toolRules };
                    return applied;
                }),
            }));
            if (!applied)
                throw new Error(`Target profile not found: ${payload.targetProfileId}`);
            return { ok: true, profiles: [applied] };
        }
        this.runtime.store.update(cfg => ({
            ...cfg,
            profiles: [...cfg.profiles, ...imported],
        }));
        return { ok: true, profiles: imported };
    }
    /**
     * Pure in-memory What-If simulation: replays a historical capture's raw sections/contexts
     * and raw tools against the latest saved profile rules without calling any LLM API.
     */
    async simulateCapture(payload) {
        const base = this.runtime.captures.list().find(c => c.id === payload?.captureId);
        if (!base) {
            throw new Error(`Capture not found: ${payload?.captureId ?? ''}`);
        }
        const cfg = this.runtime.store.get();
        const profile = payload?.profileId
            ? cfg.profiles.find(p => p.id === payload.profileId) ?? null
            : (cfg.globalBypass ? null : findMatchingProfile(base.identity, cfg.profiles));
        const assembly = {
            sections: base.blocks
                .filter(b => b.kind === 'section')
                .map(b => ({ name: b.name, order: b.order, text: b.rawText, ...(b.status === 'locked-complete' ? { complete: true } : {}) })),
            contexts: base.blocks
                .filter(b => b.kind === 'context')
                .map(b => ({ name: b.name, order: b.order, text: b.rawText })),
        };
        const { blocks } = processPromptAssembly(assembly, profile ? profile.promptRules : null, new Set(cfg.knownBlocks));
        const disabledSet = new Set(profile?.toolRules.disabledTools ?? []);
        const disableAll = Boolean(profile?.toolRules.disableAllTools);
        const disabledToolNames = [];
        let rawToolTokens = 0;
        let finalToolTokens = 0;
        const tools = base.tools.map(t => {
            const ptcRoot = t.ptcRoot || t.name === RESERVED_PTC_TOOL_NAME;
            const enabled = profile === null
                ? true
                : (!disableAll && !disabledSet.has(t.name));
            rawToolTokens += t.schemaTokens;
            if (enabled)
                finalToolTokens += t.schemaTokens;
            else
                disabledToolNames.push(t.name);
            return { ...t, enabled, ptcRoot };
        });
        if (disabledToolNames.length > 0 && blocks.length > 0) {
            detectOrphanToolReferences(blocks, disabledToolNames);
        }
        let rawPromptTokens = 0;
        let finalPromptTokens = 0;
        for (const b of blocks) {
            rawPromptTokens += b.rawTokens;
            finalPromptTokens += b.finalTokens;
        }
        const rawTotalTokens = rawPromptTokens + rawToolTokens;
        const finalTotalTokens = finalPromptTokens + finalToolTokens;
        const rawSaved = Math.max(0, rawTotalTokens - finalTotalTokens);
        const savedTokens = rawSaved === 0 ? 0 : rawSaved;
        const rawPercent = rawTotalTokens > 0 ? Math.round((savedTokens / rawTotalTokens) * 1000) / 10 : 0;
        const savedPercent = rawPercent === 0 ? 0 : rawPercent;
        const finalTools = tools.filter(t => t.enabled).map(t => t.schema);
        const matchesOriginal = !base.bypassed
            && base.totals.finalTotalTokens === finalTotalTokens
            && base.finalRequestSummary.toolCount === finalTools.length;
        return {
            ...base,
            matchedProfileId: profile?.id ?? null,
            matchedProfileName: profile?.name ?? null,
            bypassed: profile === null,
            blocks,
            tools,
            totals: {
                rawPromptTokens,
                finalPromptTokens,
                rawToolTokens,
                finalToolTokens,
                rawTotalTokens,
                finalTotalTokens,
                savedTokens,
                savedPercent,
            },
            finalRequestSummary: {
                ...base.finalRequestSummary,
                toolCount: finalTools.length,
                ...(finalTools.length > 0 ? { tools: finalTools } : {}),
            },
            simulated: true,
            matchesOriginal,
        };
    }
    /**
     * Permanent Profile Workbench view: computes full prompt/tool switches, active vs disabled
     * counts, KPIs, and Final Payload Preview from the profile's persistent baseline snapshot.
     */
    async getProfileWorkbench(payload) {
        const cfg = this.runtime.store.get();
        const profile = cfg.profiles.find(p => p.id === payload?.profileId);
        if (!profile) {
            throw new Error(`Profile not found: ${payload?.profileId ?? ''}`);
        }
        let baseline = this.runtime.baselines.get(profile.id);
        // Auto-backfill baseline for legacy profiles from any matching historical capture
        if (!baseline) {
            const matchingCapture = this.runtime.captures.list().find(c => !c.purpose && (c.matchedProfileId === profile.id || findMatchingProfile(c.identity, [profile])?.id === profile.id));
            if (matchingCapture) {
                baseline = this.runtime.baselines.mergeFromCapture(profile.id, matchingCapture);
            }
        }
        if (!baseline) {
            return {
                profile,
                hasBaseline: false,
                baselineUpdatedAt: null,
                counts: { activePromptCount: 0, disabledPromptCount: 0, activeToolCount: 0, disabledToolCount: 0 },
                totals: {
                    rawPromptTokens: 0, finalPromptTokens: 0, rawToolTokens: 0, finalToolTokens: 0,
                    rawTotalTokens: 0, finalTotalTokens: 0, savedTokens: 0, savedPercent: 0, rawChars: 0, finalChars: 0,
                },
                blocks: [],
                tools: [],
                preview: {
                    disabledPromptNames: [
                        ...profile.promptRules.disabledSections,
                        ...profile.promptRules.disabledContexts,
                        ...(profile.promptRules.disabledInjections ?? []),
                    ],
                    disabledToolNames: profile.toolRules.disableAllTools ? ['(全部工具)'] : [...profile.toolRules.disabledTools],
                    finalSections: [],
                    finalContexts: [],
                    finalInjections: [],
                    finalTools: [],
                },
            };
        }
        const assembly = {
            sections: baseline.blocks
                .filter(b => b.kind === 'section')
                .map(b => ({ name: b.name, order: b.order, text: b.rawText, ...(b.lockedComplete ? { complete: true } : {}) })),
            contexts: baseline.blocks
                .filter(b => b.kind === 'context')
                .map(b => ({ name: b.name, order: b.order, text: b.rawText })),
        };
        const { blocks: assembledBlocks } = processPromptAssembly(assembly, profile.promptRules, new Set(cfg.knownBlocks));
        const injectionMsgs = baseline.blocks
            .filter(b => b.kind === 'injection')
            .map(b => ({ role: 'user', source: { kind: b.name }, content: b.rawText }));
        const { blocks: injectionBlocks } = processPreStepInjections(injectionMsgs, profile.promptRules, new Set(cfg.knownBlocks));
        const blocks = [...assembledBlocks, ...injectionBlocks];
        const disabledToolSet = new Set(profile.toolRules.disabledTools);
        const disableAll = Boolean(profile.toolRules.disableAllTools);
        const disabledToolNames = [];
        let rawToolTokens = 0;
        let finalToolTokens = 0;
        let rawToolChars = 0;
        let finalToolChars = 0;
        const tools = baseline.tools.map(t => {
            const ptcRoot = t.ptcRoot || t.name === RESERVED_PTC_TOOL_NAME;
            const enabled = !disableAll && !disabledToolSet.has(t.name);
            rawToolTokens += t.schemaTokens;
            rawToolChars += t.schemaChars;
            if (enabled) {
                finalToolTokens += t.schemaTokens;
                finalToolChars += t.schemaChars;
            }
            else {
                disabledToolNames.push(t.name);
            }
            return { ...t, enabled, ptcRoot };
        });
        if (disabledToolNames.length > 0 && blocks.length > 0) {
            detectOrphanToolReferences(blocks, disabledToolNames);
        }
        let rawPromptTokens = 0;
        let finalPromptTokens = 0;
        let rawPromptChars = 0;
        let finalPromptChars = 0;
        let activePromptCount = 0;
        let disabledPromptCount = 0;
        const disabledPromptNames = [];
        const finalSections = [];
        const finalContexts = [];
        const finalInjections = [];
        for (const b of blocks) {
            rawPromptTokens += b.rawTokens;
            finalPromptTokens += b.finalTokens;
            rawPromptChars += b.rawChars;
            finalPromptChars += b.finalChars;
            if (b.status === 'pruned') {
                disabledPromptCount++;
                disabledPromptNames.push(b.name);
            }
            else {
                activePromptCount++;
                if (b.kind === 'section')
                    finalSections.push({ name: b.name, text: b.finalText, tokens: b.finalTokens });
                else if (b.kind === 'context')
                    finalContexts.push({ name: b.name, text: b.finalText, tokens: b.finalTokens });
                else
                    finalInjections.push({ name: b.name, text: b.finalText, tokens: b.finalTokens });
            }
        }
        const activeToolCount = tools.filter(t => t.enabled).length;
        const disabledToolCount = tools.length - activeToolCount;
        const rawTotalTokens = rawPromptTokens + rawToolTokens;
        const finalTotalTokens = finalPromptTokens + finalToolTokens;
        const rawSaved = Math.max(0, rawTotalTokens - finalTotalTokens);
        const savedTokens = rawSaved === 0 ? 0 : rawSaved;
        const rawPercent = rawTotalTokens > 0 ? Math.round((savedTokens / rawTotalTokens) * 1000) / 10 : 0;
        const savedPercent = rawPercent === 0 ? 0 : rawPercent;
        return {
            profile,
            hasBaseline: true,
            baselineUpdatedAt: baseline.updatedAt,
            counts: { activePromptCount, disabledPromptCount, activeToolCount, disabledToolCount },
            totals: {
                rawPromptTokens,
                finalPromptTokens,
                rawToolTokens,
                finalToolTokens,
                rawTotalTokens,
                finalTotalTokens,
                savedTokens,
                savedPercent,
                rawChars: rawPromptChars + rawToolChars,
                finalChars: finalPromptChars + finalToolChars,
            },
            blocks,
            tools,
            preview: {
                disabledPromptNames,
                disabledToolNames,
                finalSections,
                finalContexts,
                finalInjections,
                finalTools: tools.filter(t => t.enabled).map(t => t.schema),
            },
        };
    }
}
async function loadTypertProtocol() {
    const pkgName = '@deepseek-ai/dsh-typert-protocol';
    try {
        return await import(pkgName);
    }
    catch {
        try {
            if (process.argv[1]) {
                const req = createRequire(process.argv[1]);
                return req(pkgName);
            }
        }
        catch {
            // Not running inside DSH host (e.g. standalone unit tests)
        }
        return null;
    }
}
/**
 * Mount the `promptDiet` TypertRemoteService on the DSH Host Context.
 * Returns a disposer, or null when running outside DSH host.
 */
export async function registerPromptDietRemote(ctx, api, logger = console) {
    const typert = await loadTypertProtocol();
    if (!typert || typeof typert.TypertRemoteService !== 'function' || typeof typert.Remote !== 'function') {
        logger.error('[prompt-diet] Failed to resolve @deepseek-ai/dsh-typert-protocol; TypertRemoteService "promptDiet" NOT registered!');
        return null;
    }
    const { TypertRemoteService, Remote } = typert;
    let PromptDietRemote = (() => {
        let _classSuper = TypertRemoteService;
        let _instanceExtraInitializers = [];
        let _getState_decorators;
        let _getCapture_decorators;
        let _clearCaptures_decorators;
        let _setBypass_decorators;
        let _bindFromCapture_decorators;
        let _updateProfile_decorators;
        let _deleteProfile_decorators;
        let _exportProfile_decorators;
        let _importRules_decorators;
        let _simulateCapture_decorators;
        let _getProfileWorkbench_decorators;
        return class PromptDietRemote extends _classSuper {
            static {
                const _metadata = typeof Symbol === "function" && Symbol.metadata ? Object.create(_classSuper[Symbol.metadata] ?? null) : void 0;
                _getState_decorators = [Remote];
                _getCapture_decorators = [Remote];
                _clearCaptures_decorators = [Remote];
                _setBypass_decorators = [Remote];
                _bindFromCapture_decorators = [Remote];
                _updateProfile_decorators = [Remote];
                _deleteProfile_decorators = [Remote];
                _exportProfile_decorators = [Remote];
                _importRules_decorators = [Remote];
                _simulateCapture_decorators = [Remote];
                _getProfileWorkbench_decorators = [Remote];
                __esDecorate(this, null, _getState_decorators, { kind: "method", name: "getState", static: false, private: false, access: { has: obj => "getState" in obj, get: obj => obj.getState }, metadata: _metadata }, null, _instanceExtraInitializers);
                __esDecorate(this, null, _getCapture_decorators, { kind: "method", name: "getCapture", static: false, private: false, access: { has: obj => "getCapture" in obj, get: obj => obj.getCapture }, metadata: _metadata }, null, _instanceExtraInitializers);
                __esDecorate(this, null, _clearCaptures_decorators, { kind: "method", name: "clearCaptures", static: false, private: false, access: { has: obj => "clearCaptures" in obj, get: obj => obj.clearCaptures }, metadata: _metadata }, null, _instanceExtraInitializers);
                __esDecorate(this, null, _setBypass_decorators, { kind: "method", name: "setBypass", static: false, private: false, access: { has: obj => "setBypass" in obj, get: obj => obj.setBypass }, metadata: _metadata }, null, _instanceExtraInitializers);
                __esDecorate(this, null, _bindFromCapture_decorators, { kind: "method", name: "bindFromCapture", static: false, private: false, access: { has: obj => "bindFromCapture" in obj, get: obj => obj.bindFromCapture }, metadata: _metadata }, null, _instanceExtraInitializers);
                __esDecorate(this, null, _updateProfile_decorators, { kind: "method", name: "updateProfile", static: false, private: false, access: { has: obj => "updateProfile" in obj, get: obj => obj.updateProfile }, metadata: _metadata }, null, _instanceExtraInitializers);
                __esDecorate(this, null, _deleteProfile_decorators, { kind: "method", name: "deleteProfile", static: false, private: false, access: { has: obj => "deleteProfile" in obj, get: obj => obj.deleteProfile }, metadata: _metadata }, null, _instanceExtraInitializers);
                __esDecorate(this, null, _exportProfile_decorators, { kind: "method", name: "exportProfile", static: false, private: false, access: { has: obj => "exportProfile" in obj, get: obj => obj.exportProfile }, metadata: _metadata }, null, _instanceExtraInitializers);
                __esDecorate(this, null, _importRules_decorators, { kind: "method", name: "importRules", static: false, private: false, access: { has: obj => "importRules" in obj, get: obj => obj.importRules }, metadata: _metadata }, null, _instanceExtraInitializers);
                __esDecorate(this, null, _simulateCapture_decorators, { kind: "method", name: "simulateCapture", static: false, private: false, access: { has: obj => "simulateCapture" in obj, get: obj => obj.simulateCapture }, metadata: _metadata }, null, _instanceExtraInitializers);
                __esDecorate(this, null, _getProfileWorkbench_decorators, { kind: "method", name: "getProfileWorkbench", static: false, private: false, access: { has: obj => "getProfileWorkbench" in obj, get: obj => obj.getProfileWorkbench }, metadata: _metadata }, null, _instanceExtraInitializers);
                if (_metadata) Object.defineProperty(this, Symbol.metadata, { enumerable: true, configurable: true, writable: true, value: _metadata });
            }
            constructor(hostCtx) {
                super(hostCtx, REMOTE_SERVICE_NAME);
                __runInitializers(this, _instanceExtraInitializers);
            }
            async getState() {
                return api.getState();
            }
            async getCapture(id) {
                return api.getCapture(id);
            }
            async clearCaptures() {
                return api.clearCaptures();
            }
            async setBypass(enabled) {
                return api.setBypass(enabled);
            }
            async bindFromCapture(payload) {
                return api.bindFromCapture(payload);
            }
            async updateProfile(id, patch) {
                return api.updateProfile(id, patch);
            }
            async deleteProfile(id) {
                return api.deleteProfile(id);
            }
            async exportProfile(profileId) {
                return api.exportProfile(profileId);
            }
            async importRules(payload) {
                return api.importRules(payload);
            }
            async simulateCapture(payload) {
                return api.simulateCapture(payload);
            }
            async getProfileWorkbench(payload) {
                return api.getProfileWorkbench(payload);
            }
        };
    })();
    const pluginFn = ctx.plugin;
    if (typeof pluginFn === 'function') {
        const fork = pluginFn.call(ctx, PromptDietRemote);
        return () => {
            try {
                fork?.dispose?.();
            }
            catch {
                // Ignore disposal errors on shutdown
            }
        };
    }
    new PromptDietRemote(ctx);
    return () => { };
}
//# sourceMappingURL=remote.js.map