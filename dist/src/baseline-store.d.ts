/**
 * Per-profile persistent baseline snapshot store (~/.dsh/prompt-diet/baselines.json).
 * - Independent of captures.json: clearing captures NEVER clears baselines.
 * - Union-merges new main-conversation captures so disabled blocks (e.g. tools:sdk)
 *   remain visible in the Profile Workbench and can be re-enabled at any time.
 * - Atomic write with text-size cap and corruption backup/fallback.
 */
import type { CapturedRequest, ProfileBaselineSnapshot } from './types.js';
export declare class BaselineStore {
    readonly filePath: string;
    private readonly map;
    private readonly logger;
    constructor(filePath: string, logger?: {
        error: (...args: unknown[]) => void;
    });
    get(profileId: string): ProfileBaselineSnapshot | null;
    delete(profileId: string): void;
    /**
     * Union-merge a capture's raw blocks & tools into a profile's baseline.
     * Never drops existing blocks/tools that were absent in the new capture
     * (e.g. tools:sdk omitted because tools were disabled).
     */
    mergeFromCapture(profileId: string, capture: CapturedRequest): ProfileBaselineSnapshot;
    private loadFromDisk;
    private saveToDisk;
}
