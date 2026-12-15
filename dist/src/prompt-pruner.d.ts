/**
 * Prompt pruning engine:
 * - Whole-block disabling for sections & contexts
 * - Protected block guard (prevents accidental persona deletion)
 * - Fine-grained local substring / regex excision with ReDoS & invalid-regex safety
 * - NEW block detection against knownBlocks
 */
import type { DshPromptAssembly, PromptBlockSnapshot, PromptRules } from './types.js';
export interface PruneAssemblyResult {
    blocks: PromptBlockSnapshot[];
    discoveredBlockNames: string[];
}
/**
 * Inspect and optionally prune a mutable DSH PromptPresentation assembly in place.
 * When `rules` is null (bypassed or unmatched target), performs read-only snapshotting.
 */
export declare function processPromptAssembly(assembly: DshPromptAssembly, rules: PromptRules | null, knownBlocks: ReadonlySet<string>): PruneAssemblyResult;
/** Extract plain text from a DSH UserMessage content field (string or TextBlock[]). */
export declare function extractMessageText(message: unknown): string;
/**
 * Determine whether a message is a framework context injection (NEVER a real human user message).
 * Ironclad safety rule: any message with `source.kind === 'user'`, `source.kind.startsWith('plugin:')`
 * (real human messages delivered by channel plugins such as `plugin:dsh-onebot`), or missing `source.kind`
 * is NEVER treated as an injection.
 */
export declare function getInjectionSourceKind(message: unknown): string | null;
/**
 * Inspect and optionally filter `PreStepDecision.messages` for framework context injections
 * (e.g. `skill-catalog`, `time-context`, `agent-instructions`, `runtime-context`).
 * Never touches real human messages (`source.kind === 'user'`).
 */
export declare function processPreStepInjections(messages: unknown[], rules: PromptRules | null, knownBlocks: ReadonlySet<string>): {
    keptMessages: unknown[];
    blocks: PromptBlockSnapshot[];
    discoveredBlockNames: string[];
};
