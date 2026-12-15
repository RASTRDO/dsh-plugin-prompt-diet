/**
 * Fixed-capacity ring buffer for captured LLM requests + cross-hook correlation
 * between `agent/created`, `system-prompt/assemble`, and `llm/stream`.
 */
import { type CapturedRequest, type DshGenerateOptionsLike, type PromptBlockSnapshot, type StableTargetIdentity, type ToolSchemaLike } from './types.js';
export interface StepDraft {
    sessionId: string;
    identity: StableTargetIdentity;
    matchedProfileId: string | null;
    matchedProfileName: string | null;
    bypassed: boolean;
    bypassReason?: string;
    blocks: PromptBlockSnapshot[];
    allAvailableTools: ToolSchemaLike[];
}
export declare class CaptureBuffer {
    private readonly items;
    private readonly drafts;
    private capacity;
    private persistPath;
    private readonly logger;
    constructor(capacity?: number, persistPath?: string | null, logger?: {
        error: (...args: unknown[]) => void;
    });
    setCapacity(next: number): void;
    private loadFromDisk;
    private saveToDisk;
    setDraft(draft: StepDraft): void;
    appendDraftBlocks(sessionId: string, extraBlocks: PromptBlockSnapshot[]): void;
    clearDraft(sessionId: string): void;
    /**
     * Correlate an `llm/stream` frozen `GenerateOptions` with the pending `StepDraft`
     * (if any) and record a unified `CapturedRequest` into the ring buffer.
     */
    commitStream(options: DshGenerateOptionsLike, fallbackIdentity?: StableTargetIdentity): CapturedRequest;
    list(): readonly CapturedRequest[];
    clear(): void;
}
