/**
 * Atomic config persistence (~/.dsh/prompt-diet/rules.json),
 * corruption backup & fallback, and sanitized export/import.
 */
import { type PromptDietConfig, type SanitizedProfileExport, type TargetProfile } from './types.js';
/** No blocks are locked by default; users explicitly lock their own persona cards if desired. */
export declare const DEFAULT_PROTECTED_BLOCKS: string[];
export declare function createDefaultConfig(): PromptDietConfig;
export declare function resolveDefaultConfigPath(env?: NodeJS.ProcessEnv): string;
export declare function resolveDefaultCapturesPath(configPath?: string, env?: NodeJS.ProcessEnv): string;
export declare function resolveDefaultBaselinesPath(configPath?: string, env?: NodeJS.ProcessEnv): string;
export declare class ConfigStore {
    readonly filePath: string;
    private config;
    private readonly listeners;
    constructor(filePath?: string);
    get(): PromptDietConfig;
    onChange(listener: (config: PromptDietConfig) => void): () => void;
    update(updater: (current: PromptDietConfig) => PromptDietConfig): PromptDietConfig;
    private loadFromDisk;
    private saveToDisk;
}
/**
 * Export profiles in a sanitized format safe for public sharing.
 * Strictly strips `match.cwds`, local paths, session IDs, and any prompt body text.
 */
export declare function exportSanitizedProfiles(profiles: readonly TargetProfile[]): SanitizedProfileExport;
/**
 * Import sanitized profiles as disabled templates (user binds target in UI before enabling,
 * preventing accidental global matching).
 */
export declare function importSanitizedProfiles(payload: SanitizedProfileExport): TargetProfile[];
