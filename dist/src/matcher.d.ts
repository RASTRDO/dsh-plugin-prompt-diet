/**
 * Target isolation & cross-session-rotation identity matching engine.
 * Default-passthrough: only explicitly matched, enabled profiles take effect.
 * Includes cross-platform Windows path normalization.
 */
import type { DshAgentLike, StableTargetIdentity, TargetMatchCriteria, TargetProfile } from './types.js';
/**
 * Normalize filesystem paths for reliable cross-platform comparison:
 * - Convert backslashes to forward slashes
 * - Strip trailing slashes (except root "/" or "c:/")
 * - Case-insensitive on Windows (or drive-letter paths like "C:/...")
 */
export declare function normalizePathForMatch(input: string, platform?: NodeJS.Platform): string;
/** Extract stable identity fields from a live DSH Agent. */
export declare function extractAgentIdentity(agent: DshAgentLike, modelSelection?: {
    provider?: string;
    model?: string;
}, presetResolver?: (session: DshAgentLike['session']) => string | null | undefined): StableTargetIdentity;
/** Check if a match criteria object has at least one non-empty constraint. */
export declare function hasAnyMatchConstraint(match: TargetMatchCriteria): boolean;
/**
 * Match a StableTargetIdentity against a TargetProfile.
 * Empty match criteria NEVER match (prevents accidental global pruning).
 */
export declare function matchesProfile(identity: StableTargetIdentity, profile: TargetProfile, platform?: NodeJS.Platform): boolean;
/** Find the first enabled profile matching the given identity, or null (passthrough). */
export declare function findMatchingProfile(identity: StableTargetIdentity, profiles: readonly TargetProfile[], platform?: NodeJS.Platform): TargetProfile | null;
/**
 * Helper for UI "One-Click Bind Target": prioritizes stable `presetId` and `cwd`
 * (both known at `agent/created` before step 1 `ToolStep.capture`).
 */
export declare function createProfileFromIdentity(identity: StableTargetIdentity, customName?: string): TargetProfile;
