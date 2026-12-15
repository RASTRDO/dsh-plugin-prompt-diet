/**
 * Target isolation & cross-session-rotation identity matching engine.
 * Default-passthrough: only explicitly matched, enabled profiles take effect.
 * Includes cross-platform Windows path normalization.
 */
import { DEFAULT_PROTECTED_BLOCKS } from './config-store.js';
/**
 * Normalize filesystem paths for reliable cross-platform comparison:
 * - Convert backslashes to forward slashes
 * - Strip trailing slashes (except root "/" or "c:/")
 * - Case-insensitive on Windows (or drive-letter paths like "C:/...")
 */
export function normalizePathForMatch(input, platform = process.platform) {
    let normalized = input.trim().replace(/\\/g, '/');
    // Collapse duplicate slashes except leading UNC "//"
    if (normalized.startsWith('//')) {
        normalized = '//' + normalized.slice(2).replace(/\/+/g, '/');
    }
    else {
        normalized = normalized.replace(/\/+/g, '/');
    }
    // Remove trailing slash unless it's root "/" or "C:/"
    if (normalized.length > 1 && !/^[A-Za-z]:\/$/.test(normalized)) {
        normalized = normalized.replace(/\/+$/, '');
    }
    const isWindowsStyle = platform === 'win32' || /^[A-Za-z]:\//.test(normalized);
    return isWindowsStyle ? normalized.toLowerCase() : normalized;
}
/** Extract stable identity fields from a live DSH Agent. */
export function extractAgentIdentity(agent, modelSelection, presetResolver) {
    let presetId;
    try {
        const fromRegistry = presetResolver?.(agent.session);
        if (typeof fromRegistry === 'string' && fromRegistry.length > 0) {
            presetId = fromRegistry;
        }
        else if (typeof agent.session?.header?.agentPreset === 'string' && agent.session.header.agentPreset.length > 0) {
            presetId = agent.session.header.agentPreset;
        }
        else {
            const projected = agent.session?.projection?.('agentPreset');
            if (typeof projected === 'string' && projected.length > 0) {
                presetId = projected;
            }
        }
    }
    catch {
        // Projection/registry may not be registered in minimal test hosts.
    }
    const rawOrigin = agent.session?.header?.origin;
    const origin = rawOrigin ?? 'main';
    const currentModel = modelSelection ?? agent.model?.current?.() ?? agent.options;
    return {
        ...(presetId !== undefined ? { presetId } : {}),
        ...(agent.session?.header?.cwd ? { cwd: agent.session.header.cwd } : {}),
        origin,
        ...(currentModel?.provider ? { provider: currentModel.provider } : {}),
        ...(currentModel?.model ? { model: currentModel.model } : {}),
    };
}
/** Check if a match criteria object has at least one non-empty constraint. */
export function hasAnyMatchConstraint(match) {
    return Boolean((match.presetIds && match.presetIds.length > 0)
        || (match.cwds && match.cwds.length > 0)
        || (match.origins && match.origins.length > 0)
        || (match.models && match.models.length > 0));
}
/**
 * Match a StableTargetIdentity against a TargetProfile.
 * Empty match criteria NEVER match (prevents accidental global pruning).
 */
export function matchesProfile(identity, profile, platform = process.platform) {
    if (!profile.enabled)
        return false;
    const { match } = profile;
    if (!hasAnyMatchConstraint(match))
        return false;
    if (match.presetIds && match.presetIds.length > 0) {
        if (!identity.presetId || !match.presetIds.includes(identity.presetId)) {
            return false;
        }
    }
    if (match.cwds && match.cwds.length > 0) {
        if (!identity.cwd)
            return false;
        const actualCwd = normalizePathForMatch(identity.cwd, platform);
        const matchedCwd = match.cwds.some(c => normalizePathForMatch(c, platform) === actualCwd);
        if (!matchedCwd)
            return false;
    }
    if (match.origins && match.origins.length > 0) {
        if (!match.origins.includes(identity.origin))
            return false;
    }
    if (match.models && match.models.length > 0) {
        const fullModel = identity.provider && identity.model
            ? `${identity.provider}/${identity.model}`
            : identity.model;
        if (!fullModel)
            return false;
        const matchedModel = match.models.some(m => m === fullModel || (identity.model !== undefined && m === identity.model));
        if (!matchedModel)
            return false;
    }
    return true;
}
/** Find the first enabled profile matching the given identity, or null (passthrough). */
export function findMatchingProfile(identity, profiles, platform = process.platform) {
    for (const profile of profiles) {
        if (matchesProfile(identity, profile, platform)) {
            return profile;
        }
    }
    return null;
}
/**
 * Helper for UI "One-Click Bind Target": prioritizes stable `presetId` and `cwd`
 * (both known at `agent/created` before step 1 `ToolStep.capture`).
 */
export function createProfileFromIdentity(identity, customName) {
    const match = {};
    if (identity.presetId) {
        match.presetIds = [identity.presetId];
    }
    if (identity.cwd) {
        match.cwds = [identity.cwd];
    }
    // Fallback to model only when neither presetId nor cwd is present
    if (!identity.presetId && !identity.cwd && identity.model) {
        match.models = [identity.provider ? `${identity.provider}/${identity.model}` : identity.model];
    }
    const label = customName?.trim()
        || (identity.presetId ? `Preset: ${identity.presetId}` : identity.cwd ? `Dir: ${identity.cwd}` : 'Bound Target');
    return {
        id: `profile-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        name: label,
        enabled: true,
        match,
        promptRules: {
            protectedNames: [...DEFAULT_PROTECTED_BLOCKS],
            disabledSections: [],
            disabledContexts: [],
            localExcisions: [],
        },
        toolRules: {
            disableAllTools: false,
            disabledTools: [],
        },
    };
}
//# sourceMappingURL=matcher.js.map