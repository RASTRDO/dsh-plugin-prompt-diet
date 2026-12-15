/**
 * Core data models, configuration schemas, and runtime interfaces for
 * dsh-plugin-prompt-diet (DSH 鎻愮ず璇嶇槮韬櫒).
 */
export declare const CONFIG_SCHEMA_VERSION: 3;
export declare const RESERVED_PTC_TOOL_NAME: "run_code";
export type SessionOriginKind = 'main' | 'subagent' | 'side' | 'rewind';
/** Stable, cross-session-rotation identity snapshot of an Agent / Request. */
export interface StableTargetIdentity {
    presetId?: string;
    cwd?: string;
    origin: SessionOriginKind;
    provider?: string;
    model?: string;
}
/** Local text excision rule inside a single prompt section or context block. */
export interface LocalExcisionRule {
    id: string;
    targetName: string;
    mode: 'substring' | 'regex';
    pattern: string;
    flags?: string;
    enabled: boolean;
}
export interface PromptRules {
    /** Block names protected from whole-block disabling. */
    protectedNames: string[];
    /** Section names to disable completely. */
    disabledSections: string[];
    /** Context names to disable completely. */
    disabledContexts: string[];
    /** Pre-step context injection source.kind names to disable (e.g. skill-catalog, time-context). */
    disabledInjections?: string[];
    /** Fine-grained substring/regex excisions within individual blocks. */
    localExcisions: LocalExcisionRule[];
}
export interface ToolRules {
    /** When true, restricts inherited tools to `allow: []` (disables all). */
    disableAllTools: boolean;
    /** Individual tool names to deny. */
    disabledTools: string[];
}
/** Match criteria for a TargetProfile (non-empty fields are AND-ed). */
export interface TargetMatchCriteria {
    presetIds?: string[];
    cwds?: string[];
    origins?: SessionOriginKind[];
    /** Format: "provider/model" or bare "model". */
    models?: string[];
}
export interface TargetProfile {
    id: string;
    name: string;
    enabled: boolean;
    match: TargetMatchCriteria;
    promptRules: PromptRules;
    toolRules: ToolRules;
}
export interface PromptDietConfig {
    schemaVersion: typeof CONFIG_SCHEMA_VERSION;
    /** Global bypass switch: when true, 100% passthrough with zero mutations. */
    globalBypass: boolean;
    /** Preferred local HTTP port for Phase 4 Web UI (auto-increments on conflict). */
    webPort: number;
    /** Ring buffer capacity for recent request captures. */
    captureLimit: number;
    /** Whether to optionally persist captures to disk (default false). */
    persistCaptures: boolean;
    /** Previously seen prompt block names, used to flag NEW blocks. */
    knownBlocks: string[];
    /** Target-isolated pruning profiles. Unmatched targets pass through untouched. */
    profiles: TargetProfile[];
}
/** Sanitized export format safe for public sharing (strips cwds, paths, chat logs). */
export interface SanitizedProfileExport {
    schemaVersion: 1 | 2 | 3;
    exportedAt: string;
    profiles: Array<{
        name: string;
        promptRules: PromptRules;
        toolRules: ToolRules;
    }>;
}
export type CompatStatus = 'verified' | 'compatible-untested' | 'incompatible';
export interface CapabilityCheck {
    name: string;
    ok: boolean;
    detail: string;
}
export interface CompatReport {
    status: CompatStatus;
    dshVersion: string | null;
    verifiedVersions: readonly string[];
    capabilities: CapabilityCheck[];
    summary: string;
    /** True when incompatible 鈥?forces global bypass to prevent crashing dsh. */
    forcedBypass: boolean;
}
export interface PromptBlockSnapshot {
    kind: 'section' | 'context' | 'injection';
    name: string;
    order: number;
    rawText: string;
    finalText: string;
    rawChars: number;
    finalChars: number;
    rawTokens: number;
    finalTokens: number;
    status: 'active' | 'pruned' | 'excised' | 'protected' | 'locked-complete' | 'unintercepted';
    isNew: boolean;
    excisionWarnings: string[];
    orphanToolWarnings: string[];
}
export interface ToolSchemaLike {
    name: string;
    description?: string;
    parameters?: unknown;
    inputSchema?: unknown;
    [key: string]: unknown;
}
export interface ToolSnapshot {
    name: string;
    enabled: boolean;
    ptcRoot: boolean;
    schemaChars: number;
    schemaTokens: number;
    schema: ToolSchemaLike;
}
export interface CapturedRequest {
    id: string;
    timestamp: string;
    sessionId?: string;
    purpose?: string;
    identity: StableTargetIdentity;
    matchedProfileId: string | null;
    matchedProfileName: string | null;
    bypassed: boolean;
    bypassReason?: string;
    blocks: PromptBlockSnapshot[];
    tools: ToolSnapshot[];
    totals: {
        rawPromptTokens: number;
        finalPromptTokens: number;
        rawToolTokens: number;
        finalToolTokens: number;
        rawTotalTokens: number;
        finalTotalTokens: number;
        savedTokens: number;
        savedPercent: number;
    };
    finalRequestSummary: {
        provider?: string;
        model?: string;
        messageCount: number;
        toolCount: number;
        messages: unknown[];
        tools?: ToolSchemaLike[];
    };
}
export interface ProfileBaselineBlock {
    kind: 'section' | 'context' | 'injection';
    name: string;
    order: number;
    rawText: string;
    lockedComplete?: boolean;
}
export interface ProfileBaselineSnapshot {
    profileId: string;
    updatedAt: string;
    blocks: ProfileBaselineBlock[];
    tools: ToolSnapshot[];
}
export interface ProfileWorkbenchView {
    profile: TargetProfile;
    hasBaseline: boolean;
    baselineUpdatedAt: string | null;
    counts: {
        activePromptCount: number;
        disabledPromptCount: number;
        activeToolCount: number;
        disabledToolCount: number;
    };
    totals: {
        rawPromptTokens: number;
        finalPromptTokens: number;
        rawToolTokens: number;
        finalToolTokens: number;
        rawTotalTokens: number;
        finalTotalTokens: number;
        savedTokens: number;
        savedPercent: number;
        rawChars: number;
        finalChars: number;
    };
    blocks: PromptBlockSnapshot[];
    tools: ToolSnapshot[];
    preview: {
        disabledPromptNames: string[];
        disabledToolNames: string[];
        finalSections: Array<{
            name: string;
            text: string;
            tokens: number;
        }>;
        finalContexts: Array<{
            name: string;
            text: string;
            tokens: number;
        }>;
        finalInjections: Array<{
            name: string;
            text: string;
            tokens: number;
        }>;
        finalTools: ToolSchemaLike[];
    };
}
/** Minimal structural interfaces for Cordis / DSH host context (zero hard runtime coupling). */
export interface DshPromptSectionItem {
    name: string;
    order: number;
    text: string;
    complete?: boolean;
    [key: string]: unknown;
}
export interface DshPromptContextItem {
    name: string;
    order: number;
    text: string;
    [key: string]: unknown;
}
export interface DshPromptAssembly {
    sections: DshPromptSectionItem[];
    contexts: DshPromptContextItem[];
    variables?: Record<string, unknown>;
    tools?: ToolSchemaLike[];
    [key: string]: unknown;
}
export interface DshSessionLike {
    id: string;
    header?: {
        cwd?: string;
        origin?: 'subagent' | 'side' | 'rewind';
        agentPreset?: string;
    };
    projection?: (key: string) => unknown;
}
export interface DshAgentLike {
    id: string;
    session: DshSessionLike;
    options?: {
        provider?: string;
        model?: string;
    };
    model?: {
        current?: () => {
            provider?: string;
            model?: string;
        } | undefined;
    };
    ctx: {
        tools?: {
            restrict?: (filter: {
                allow?: string[];
                deny?: string[];
            }) => () => void;
            getAll?: (scope?: unknown) => ToolSchemaLike[];
        };
        [key: string]: unknown;
    };
}
export interface DshGenerateOptionsLike {
    provider?: string;
    model?: string;
    messages: unknown[];
    tools?: ToolSchemaLike[];
    sessionId?: string;
    purpose?: string;
    [key: string]: unknown;
}
export interface DshHostContext {
    on?: (event: string, listener: (...args: any[]) => any, options?: {
        prepend?: boolean;
    }) => (() => void) | void;
    effect?: (cb: () => (() => void) | void) => (() => void) | void;
    logger?: (name: string) => {
        info: (...args: unknown[]) => void;
        warn: (...args: unknown[]) => void;
        error: (...args: unknown[]) => void;
    };
    systemPrompt?: {
        [key: string]: unknown;
    };
    tools?: {
        restrict?: (filter: {
            allow?: string[];
            deny?: string[];
        }) => () => void;
        getAll?: (scope?: unknown) => ToolSchemaLike[];
    };
    llm?: {
        [key: string]: unknown;
    };
    agentPresets?: {
        presetForSession?: (session: DshSessionLike) => string | null | undefined;
    };
    [key: string]: unknown;
}
