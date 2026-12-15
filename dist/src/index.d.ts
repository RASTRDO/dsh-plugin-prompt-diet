/**
 * Cordis plugin entry point for dsh-plugin-prompt-diet (DSH 提示词瘦身器).
 * Zero core source modification — uses official DSH hooks & TypertRemoteService only.
 */
import { BaselineStore } from './baseline-store.js';
import { CaptureBuffer } from './capture-buffer.js';
import { ConfigStore } from './config-store.js';
import { PromptDietServiceApi } from './remote.js';
import { ToolPruner } from './tool-pruner.js';
import type { CompatReport, DshHostContext } from './types.js';
export declare const name = "prompt-diet";
export declare const inject: string[];
export interface PromptDietRuntime {
    readonly compat: CompatReport;
    readonly store: ConfigStore;
    readonly captures: CaptureBuffer;
    readonly baselines: BaselineStore;
    readonly toolPruner: ToolPruner;
    readonly api: PromptDietServiceApi;
    readonly remoteReady: Promise<boolean>;
    notifyUpdated(reason: string): void;
    reapplyAllAgents(): void;
    dispose(): void;
}
export interface ApplyOptions {
    configPath?: string;
    dshVersionOverride?: string | null;
    /** Register TypertRemoteService automatically (default true). */
    registerRemote?: boolean;
}
/**
 * Cordis plugin `apply(ctx)` entry point.
 * Returns a PromptDietRuntime handle.
 */
export declare function apply(ctx: DshHostContext, options?: ApplyOptions): PromptDietRuntime;
export * from './types.js';
export * from './compat.js';
export * from './token-estimator.js';
export * from './config-store.js';
export * from './matcher.js';
export * from './prompt-pruner.js';
export * from './tool-pruner.js';
export * from './capture-buffer.js';
export * from './baseline-store.js';
export * from './glossary.js';
export * from './remote.js';
