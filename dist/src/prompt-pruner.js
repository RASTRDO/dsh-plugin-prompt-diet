/**
 * Prompt pruning engine:
 * - Whole-block disabling for sections & contexts
 * - Protected block guard (prevents accidental persona deletion)
 * - Fine-grained local substring / regex excision with ReDoS & invalid-regex safety
 * - NEW block detection against knownBlocks
 */
import { estimateTokens } from './token-estimator.js';
const MAX_REGEX_PATTERN_LENGTH = 256;
/** Basic heuristic guard against catastrophic backtracking (nested quantifiers). */
function isPotentiallyUnsafeRegex(pattern) {
    if (pattern.length > MAX_REGEX_PATTERN_LENGTH)
        return true;
    return /\([^)]*[+*][^)]*\)[+*?]/.test(pattern);
}
function applyLocalExcisions(text, blockName, rules) {
    let current = text;
    let excised = false;
    const warnings = [];
    for (const rule of rules) {
        if (!rule.enabled || rule.targetName !== blockName)
            continue;
        if (!rule.pattern)
            continue;
        if (rule.mode === 'substring') {
            if (current.includes(rule.pattern)) {
                current = current.split(rule.pattern).join('');
                excised = true;
            }
            continue;
        }
        if (rule.mode === 'regex') {
            if (isPotentiallyUnsafeRegex(rule.pattern)) {
                warnings.push(`局部正则规则 [${rule.id}] 存在潜在回溯风险或过长，已自动降级放行`);
                continue;
            }
            try {
                const flags = rule.flags ?? 'g';
                const safeFlags = flags.includes('g') ? flags : `${flags}g`;
                const regex = new RegExp(rule.pattern, safeFlags);
                const next = current.replace(regex, '');
                if (next !== current) {
                    current = next;
                    excised = true;
                }
            }
            catch (err) {
                const msg = err instanceof Error ? err.message : String(err);
                warnings.push(`局部正则规则 [${rule.id}] 语法非法 (${msg})，已自动降级放行`);
            }
        }
    }
    return { text: current, excised, warnings };
}
/**
 * Inspect and optionally prune a mutable DSH PromptPresentation assembly in place.
 * When `rules` is null (bypassed or unmatched target), performs read-only snapshotting.
 */
export function processPromptAssembly(assembly, rules, knownBlocks) {
    const blocks = [];
    const discoveredBlockNames = [];
    const protectedSet = new Set(rules?.protectedNames ?? []);
    const disabledSections = new Set(rules?.disabledSections ?? []);
    const disabledContexts = new Set(rules?.disabledContexts ?? []);
    const handleItems = (items, kind, disabledSet) => {
        for (const item of items) {
            const rawText = typeof item.text === 'string' ? item.text : '';
            const isNew = !knownBlocks.has(item.name);
            if (isNew)
                discoveredBlockNames.push(item.name);
            let finalText = rawText;
            let status = 'active';
            let excisionWarnings = [];
            if (item.complete === true) {
                status = 'locked-complete';
            }
            else if (rules !== null) {
                const isProtected = protectedSet.has(item.name);
                if (disabledSet.has(item.name)) {
                    if (isProtected) {
                        status = 'protected';
                    }
                    else {
                        finalText = '';
                        item.text = '';
                        status = 'pruned';
                    }
                }
                else {
                    const excision = applyLocalExcisions(rawText, item.name, rules.localExcisions);
                    excisionWarnings = excision.warnings;
                    if (excision.excised) {
                        finalText = excision.text;
                        item.text = excision.text;
                        status = 'excised';
                    }
                    else if (isProtected) {
                        status = 'protected';
                    }
                }
            }
            blocks.push({
                kind,
                name: item.name,
                order: item.order,
                rawText,
                finalText,
                rawChars: rawText.length,
                finalChars: finalText.length,
                rawTokens: estimateTokens(rawText),
                finalTokens: estimateTokens(finalText),
                status,
                isNew,
                excisionWarnings,
                orphanToolWarnings: [],
            });
        }
    };
    if (Array.isArray(assembly.sections)) {
        handleItems(assembly.sections, 'section', disabledSections);
    }
    if (Array.isArray(assembly.contexts)) {
        handleItems(assembly.contexts, 'context', disabledContexts);
        // Physically remove pruned contexts from assembly.contexts so dsh-agent-loop's
        // renderContextSections() / runtimeContext.project() never emits them!
        if (rules !== null) {
            for (let i = assembly.contexts.length - 1; i >= 0; i--) {
                const item = assembly.contexts[i];
                if (item && disabledContexts.has(item.name) && !protectedSet.has(item.name)) {
                    assembly.contexts.splice(i, 1);
                }
            }
        }
    }
    return { blocks, discoveredBlockNames };
}
/** Extract plain text from a DSH UserMessage content field (string or TextBlock[]). */
export function extractMessageText(message) {
    if (!message || typeof message !== 'object')
        return '';
    const content = message.content;
    if (typeof content === 'string')
        return content;
    if (Array.isArray(content)) {
        return content
            .map(part => (part && typeof part === 'object' && typeof part.text === 'string'
            ? part.text
            : ''))
            .filter(Boolean)
            .join('\n');
    }
    return '';
}
/**
 * Determine whether a message is a framework context injection (NEVER a real human user message).
 * Ironclad safety rule: any message with `source.kind === 'user'`, `source.kind.startsWith('plugin:')`
 * (real human messages delivered by channel plugins such as `plugin:dsh-onebot`), or missing `source.kind`
 * is NEVER treated as an injection.
 */
export function getInjectionSourceKind(message) {
    if (!message || typeof message !== 'object')
        return null;
    const role = message.role;
    if (role !== undefined && role !== 'user')
        return null;
    const source = message.source;
    if (!source || typeof source !== 'object')
        return null;
    const kind = source.kind;
    if (typeof kind !== 'string' || kind.length === 0 || kind === 'user' || kind.startsWith('plugin:'))
        return null;
    return kind;
}
/**
 * Inspect and optionally filter `PreStepDecision.messages` for framework context injections
 * (e.g. `skill-catalog`, `time-context`, `agent-instructions`, `runtime-context`).
 * Never touches real human messages (`source.kind === 'user'`).
 */
export function processPreStepInjections(messages, rules, knownBlocks) {
    const keptMessages = [];
    const blocks = [];
    const discoveredBlockNames = [];
    const protectedSet = new Set(rules?.protectedNames ?? []);
    const disabledContexts = new Set(rules?.disabledContexts ?? []);
    const disabledInjections = new Set(rules?.disabledInjections ?? []);
    let order = 1000;
    for (const msg of messages) {
        const kind = getInjectionSourceKind(msg);
        if (!kind) {
            // Real human user message or non-injection: ALWAYS keep untouched!
            keptMessages.push(msg);
            continue;
        }
        // Structured filtering for `runtime-context`: removes `required: true` contexts
        // (such as `working-directory:current` and `subagent:identity`) that dsh-system-prompt
        // re-injected after `system-prompt/assemble`.
        if (kind === 'runtime-context') {
            if (rules === null) {
                keptMessages.push(msg);
                continue;
            }
            if (disabledInjections.has('runtime-context') && !protectedSet.has('runtime-context')) {
                continue;
            }
            const msgObj = msg;
            const sections = msgObj.source?.sections;
            if (Array.isArray(sections) && sections.length > 0) {
                const remaining = sections.filter(s => !disabledContexts.has(s.name) || protectedSet.has(s.name));
                if (remaining.length === 0) {
                    // All runtime-context sub-sections are disabled -> drop the entire message!
                    continue;
                }
                if (remaining.length !== sections.length) {
                    const rebuiltText = remaining
                        .map(s => (typeof s.text === 'string' ? s.text : ''))
                        .filter(Boolean)
                        .join('\n\n');
                    const nextContent = Array.isArray(msgObj.content)
                        ? [{ type: 'text', text: `<system-reminder>\n${rebuiltText}\n</system-reminder>` }]
                        : `<system-reminder>\n${rebuiltText}\n</system-reminder>`;
                    keptMessages.push({
                        ...msgObj,
                        source: { ...msgObj.source, sections: remaining },
                        content: nextContent,
                    });
                    continue;
                }
            }
            keptMessages.push(msg);
            continue;
        }
        const rawText = extractMessageText(msg);
        const isNew = !knownBlocks.has(kind);
        if (isNew)
            discoveredBlockNames.push(kind);
        let finalText = rawText;
        let status = 'active';
        let excisionWarnings = [];
        let keep = true;
        if (rules !== null) {
            const isProtected = protectedSet.has(kind);
            if (disabledInjections.has(kind)) {
                if (isProtected) {
                    status = 'protected';
                }
                else {
                    finalText = '';
                    status = 'pruned';
                    keep = false;
                }
            }
            else {
                const excision = applyLocalExcisions(rawText, kind, rules.localExcisions);
                excisionWarnings = excision.warnings;
                if (excision.excised) {
                    finalText = excision.text;
                    status = 'excised';
                }
                else if (isProtected) {
                    status = 'protected';
                }
            }
        }
        if (keep)
            keptMessages.push(msg);
        blocks.push({
            kind: 'injection',
            name: kind,
            order: order++,
            rawText,
            finalText,
            rawChars: rawText.length,
            finalChars: finalText.length,
            rawTokens: estimateTokens(rawText),
            finalTokens: estimateTokens(finalText),
            status,
            isNew,
            excisionWarnings,
            orphanToolWarnings: [],
        });
    }
    return { keptMessages, blocks, discoveredBlockNames };
}
//# sourceMappingURL=prompt-pruner.js.map