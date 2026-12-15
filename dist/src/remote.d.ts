/**
 * Host-side RPC API & TypertRemoteService adapter for dsh-plugin-prompt-diet.
 * - `PromptDietServiceApi`: pure, zero-dependency business API (directly unit-testable)
 * - `registerPromptDietRemote`: mounts a `TypertRemoteService` ("promptDiet") on the
 *   DSH Host Context using dynamic host resolution (zero `@deepseek-ai/*` in dependencies).
 */
import { type GlossaryEntry } from './glossary.js';
import type { PromptDietRuntime } from './index.js';
import { type CapturedRequest, type DshHostContext, type ProfileWorkbenchView, type SanitizedProfileExport, type TargetProfile } from './types.js';
export declare const AUTHOR_ATTRIBUTION = "\u4F5C\u8005\u672C\u4EBA\u4E0D\u53C2\u4E0E\u4EFB\u4F55\u4EE3\u7801\u5F00\u53D1\uFF0C\u4EC5\u63D0\u4F9B\u521B\u601D\u4E0E\u4F5C\u4E3A Ctrl+C + Ctrl+V";
export declare const REMOTE_SERVICE_NAME: "promptDiet";
export declare const REMOTE_UPDATED_EVENT: "prompt-diet/updated";
export interface PromptDietStateSnapshot {
    pluginVersion: string;
    attribution: string;
    glossary: Readonly<Record<string, GlossaryEntry>>;
    compat: PromptDietRuntime['compat'];
    config: {
        globalBypass: boolean;
        captureLimit: number;
    };
    profiles: TargetProfile[];
    captures: Array<{
        id: string;
        timestamp: string;
        sessionId?: string;
        purpose?: string;
        identity: CapturedRequest['identity'];
        matchedProfileId: string | null;
        matchedProfileName: string | null;
        bypassed: boolean;
        rawTotalTokens: number;
        finalTotalTokens: number;
        savedTokens: number;
        savedPercent: number;
    }>;
}
/** Pure Host-side RPC method implementation (shared by TypertRemoteService and unit tests). */
export declare class PromptDietServiceApi {
    private readonly runtime;
    constructor(runtime: PromptDietRuntime);
    getState(): Promise<PromptDietStateSnapshot>;
    getCapture(id: string): Promise<CapturedRequest | null>;
    clearCaptures(): Promise<{
        ok: true;
    }>;
    setBypass(enabled: boolean): Promise<{
        ok: true;
        globalBypass: boolean;
    }>;
    bindFromCapture(payload: {
        captureId: string;
        name?: string;
    }): Promise<{
        ok: true;
        profile: TargetProfile;
    }>;
    updateProfile(id: string, patch: Partial<TargetProfile>): Promise<{
        ok: true;
        profile: TargetProfile;
    }>;
    deleteProfile(id: string): Promise<{
        ok: true;
    }>;
    exportProfile(profileId: string): Promise<{
        fileName: string;
        data: SanitizedProfileExport;
    }>;
    importRules(payload: {
        data: SanitizedProfileExport;
        targetProfileId?: string;
    }): Promise<{
        ok: true;
        profiles: TargetProfile[];
    }>;
    /**
     * Pure in-memory What-If simulation: replays a historical capture's raw sections/contexts
     * and raw tools against the latest saved profile rules without calling any LLM API.
     */
    simulateCapture(payload: {
        captureId: string;
        profileId?: string;
    }): Promise<CapturedRequest & {
        simulated: true;
        matchesOriginal: boolean;
    }>;
    /**
     * Permanent Profile Workbench view: computes full prompt/tool switches, active vs disabled
     * counts, KPIs, and Final Payload Preview from the profile's persistent baseline snapshot.
     */
    getProfileWorkbench(payload: {
        profileId: string;
    }): Promise<ProfileWorkbenchView>;
}
/**
 * Mount the `promptDiet` TypertRemoteService on the DSH Host Context.
 * Returns a disposer, or null when running outside DSH host.
 */
export declare function registerPromptDietRemote(ctx: DshHostContext, api: PromptDietServiceApi, logger?: {
    info: (...a: unknown[]) => void;
    warn: (...a: unknown[]) => void;
    error: (...a: unknown[]) => void;
}): Promise<(() => void) | null>;
