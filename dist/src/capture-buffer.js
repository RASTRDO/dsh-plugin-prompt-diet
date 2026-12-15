/**
 * Fixed-capacity ring buffer for captured LLM requests + cross-hook correlation
 * between `agent/created`, `system-prompt/assemble`, and `llm/stream`.
 */
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { extractMessageText, getInjectionSourceKind } from './prompt-pruner.js';
import { estimateJsonTokens, estimateTokens } from './token-estimator.js';
import { detectOrphanToolReferences } from './tool-pruner.js';
import { RESERVED_PTC_TOOL_NAME, } from './types.js';
const MAX_PERSIST_TEXT_CHARS = 120_000;
function trimForPersistence(record) {
    const clip = (s) => s.length > MAX_PERSIST_TEXT_CHARS
        ? `${s.slice(0, MAX_PERSIST_TEXT_CHARS)}\n... [truncated ${s.length - MAX_PERSIST_TEXT_CHARS} chars for persistence]`
        : s;
    return {
        ...record,
        blocks: record.blocks.map(b => ({
            ...b,
            rawText: clip(b.rawText),
            finalText: clip(b.finalText),
        })),
    };
}
export class CaptureBuffer {
    items = [];
    drafts = new Map();
    capacity;
    persistPath;
    logger;
    constructor(capacity = 30, persistPath = null, logger = console) {
        this.capacity = Math.max(1, capacity);
        this.persistPath = persistPath;
        this.logger = logger;
        if (this.persistPath) {
            this.loadFromDisk();
        }
    }
    setCapacity(next) {
        this.capacity = Math.max(1, next);
        let trimmed = false;
        while (this.items.length > this.capacity) {
            this.items.shift();
            trimmed = true;
        }
        if (trimmed)
            this.saveToDisk();
    }
    loadFromDisk() {
        if (!this.persistPath || !existsSync(this.persistPath))
            return;
        try {
            const raw = readFileSync(this.persistPath, 'utf8');
            const parsed = JSON.parse(raw);
            if (!Array.isArray(parsed))
                throw new Error('captures.json root must be an array');
            const valid = parsed.filter((x) => Boolean(x && typeof x === 'object' && typeof x.id === 'string'));
            this.items.splice(0, this.items.length, ...valid.slice(-this.capacity));
        }
        catch (err) {
            this.logger.error(`[prompt-diet] Failed to load captures from ${this.persistPath}:`, err);
            try {
                renameSync(this.persistPath, `${this.persistPath}.corrupt.${Date.now()}.bak`);
            }
            catch {
                // Ignore backup failure
            }
            this.items.length = 0;
        }
    }
    saveToDisk() {
        if (!this.persistPath)
            return;
        try {
            const dir = dirname(this.persistPath);
            mkdirSync(dir, { recursive: true });
            const tmp = `${this.persistPath}.${process.pid}.${Date.now()}.tmp`;
            const payload = this.items.map(trimForPersistence);
            writeFileSync(tmp, JSON.stringify(payload), 'utf8');
            renameSync(tmp, this.persistPath);
        }
        catch (err) {
            this.logger.error(`[prompt-diet] Failed to persist captures to ${this.persistPath}:`, err);
        }
    }
    setDraft(draft) {
        this.drafts.set(draft.sessionId, draft);
    }
    appendDraftBlocks(sessionId, extraBlocks) {
        const draft = this.drafts.get(sessionId);
        if (!draft || extraBlocks.length === 0)
            return;
        const existingKeys = new Set(draft.blocks.map(b => `${b.kind}:${b.name}`));
        for (const b of extraBlocks) {
            const k = `${b.kind}:${b.name}`;
            if (!existingKeys.has(k)) {
                draft.blocks.push(b);
                existingKeys.add(k);
            }
        }
    }
    clearDraft(sessionId) {
        this.drafts.delete(sessionId);
    }
    /**
     * Correlate an `llm/stream` frozen `GenerateOptions` with the pending `StepDraft`
     * (if any) and record a unified `CapturedRequest` into the ring buffer.
     */
    commitStream(options, fallbackIdentity) {
        const sessionId = options.sessionId;
        const draft = sessionId ? this.drafts.get(sessionId) : undefined;
        if (sessionId)
            this.drafts.delete(sessionId);
        const identity = draft?.identity ?? fallbackIdentity ?? {
            origin: 'main',
            ...(options.provider ? { provider: options.provider } : {}),
            ...(options.model ? { model: options.model } : {}),
        };
        const finalTools = Array.isArray(options.tools) ? options.tools : [];
        const finalToolNames = new Set(finalTools.map(t => t.name));
        const isBypassed = draft?.bypassed ?? true;
        // Merge pre-restriction available tools with final sent tools (only when not bypassed)
        const allToolMap = new Map();
        if (!isBypassed) {
            for (const t of draft?.allAvailableTools ?? []) {
                allToolMap.set(t.name, t);
            }
        }
        for (const t of finalTools) {
            if (!allToolMap.has(t.name))
                allToolMap.set(t.name, t);
        }
        const toolSnapshots = [];
        const disabledToolNames = [];
        let rawToolTokens = 0;
        let finalToolTokens = 0;
        for (const [name, schema] of allToolMap) {
            const { chars, tokens } = estimateJsonTokens(schema);
            const enabled = finalToolNames.has(name);
            const ptcRoot = name === RESERVED_PTC_TOOL_NAME;
            rawToolTokens += tokens;
            if (enabled)
                finalToolTokens += tokens;
            else
                disabledToolNames.push(name);
            toolSnapshots.push({
                name,
                enabled,
                ptcRoot,
                schemaChars: chars,
                schemaTokens: tokens,
                schema,
            });
        }
        const blocks = draft?.blocks ? structuredClone(draft.blocks) : [];
        // Honest audit of actual llm/stream `options.messages`: detect any framework injections
        // actually sent to the LLM that were NOT already accounted for in `blocks`!
        const accountedInjections = new Set(blocks.filter(b => b.kind === 'injection' && b.status !== 'pruned').map(b => b.name));
        const hasActiveContexts = blocks.some(b => b.kind === 'context' && b.status !== 'pruned');
        if (Array.isArray(options.messages)) {
            let auditOrder = 2000;
            for (const msg of options.messages) {
                const injKind = getInjectionSourceKind(msg);
                if (!injKind)
                    continue;
                if (accountedInjections.has(injKind))
                    continue;
                // Avoid double-counting runtime-context if its sub-contexts are already counted as active
                if (injKind === 'runtime-context' && hasActiveContexts)
                    continue;
                const text = extractMessageText(msg);
                if (!text)
                    continue;
                const tok = estimateTokens(text);
                blocks.push({
                    kind: 'injection',
                    name: injKind,
                    order: auditOrder++,
                    rawText: text,
                    finalText: text,
                    rawChars: text.length,
                    finalChars: text.length,
                    rawTokens: tok,
                    finalTokens: tok,
                    status: 'unintercepted',
                    isNew: false,
                    excisionWarnings: [],
                    orphanToolWarnings: [],
                });
                accountedInjections.add(injKind);
            }
        }
        // Run orphan tool reference detection on active prompt blocks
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
        const rawPercent = rawTotalTokens > 0
            ? Math.round((savedTokens / rawTotalTokens) * 1000) / 10
            : 0;
        const savedPercent = rawPercent === 0 ? 0 : rawPercent;
        const record = {
            id: `cap-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            timestamp: new Date().toISOString(),
            ...(sessionId ? { sessionId } : {}),
            ...(options.purpose ? { purpose: options.purpose } : {}),
            identity,
            matchedProfileId: draft?.matchedProfileId ?? null,
            matchedProfileName: draft?.matchedProfileName ?? null,
            bypassed: draft?.bypassed ?? true,
            ...(draft?.bypassReason ? { bypassReason: draft.bypassReason } : {}),
            blocks,
            tools: toolSnapshots,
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
                ...(options.provider ? { provider: options.provider } : {}),
                ...(options.model ? { model: options.model } : {}),
                messageCount: Array.isArray(options.messages) ? options.messages.length : 0,
                toolCount: finalTools.length,
                messages: Array.isArray(options.messages) ? options.messages : [],
                ...(options.tools !== undefined ? { tools: finalTools } : {}),
            },
        };
        this.items.push(record);
        while (this.items.length > this.capacity) {
            this.items.shift();
        }
        this.saveToDisk();
        return record;
    }
    list() {
        return [...this.items].reverse();
    }
    clear() {
        this.items.length = 0;
        this.saveToDisk();
    }
}
//# sourceMappingURL=capture-buffer.js.map