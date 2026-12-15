/**
 * Atomic config persistence (~/.dsh/prompt-diet/rules.json),
 * corruption backup & fallback, and sanitized export/import.
 */
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { CONFIG_SCHEMA_VERSION, } from './types.js';
/** No blocks are locked by default; users explicitly lock their own persona cards if desired. */
export const DEFAULT_PROTECTED_BLOCKS = [];
const LEGACY_DEFAULT_PROTECTED_SET = new Set([
    'deployment:persona-prefix',
    'deployment:persona-suffix',
    'persona',
    'system:persona',
]);
export function createDefaultConfig() {
    return {
        schemaVersion: CONFIG_SCHEMA_VERSION,
        globalBypass: false,
        webPort: 17320,
        captureLimit: 30,
        persistCaptures: true,
        knownBlocks: [],
        profiles: [],
    };
}
export function resolveDefaultConfigPath(env = process.env) {
    const dshHome = env.DSH_HOME && env.DSH_HOME.trim().length > 0
        ? env.DSH_HOME.trim()
        : join(homedir(), '.dsh');
    return join(dshHome, 'prompt-diet', 'rules.json');
}
export function resolveDefaultCapturesPath(configPath, env = process.env) {
    if (configPath) {
        return join(dirname(configPath), 'captures.json');
    }
    const dshHome = env.DSH_HOME && env.DSH_HOME.trim().length > 0
        ? env.DSH_HOME.trim()
        : join(homedir(), '.dsh');
    return join(dshHome, 'prompt-diet', 'captures.json');
}
export function resolveDefaultBaselinesPath(configPath, env = process.env) {
    if (configPath) {
        return join(dirname(configPath), 'baselines.json');
    }
    const dshHome = env.DSH_HOME && env.DSH_HOME.trim().length > 0
        ? env.DSH_HOME.trim()
        : join(homedir(), '.dsh');
    return join(dshHome, 'prompt-diet', 'baselines.json');
}
function normalizeConfig(raw) {
    const base = createDefaultConfig();
    if (!raw || typeof raw !== 'object')
        return { config: base, migrated: false };
    const obj = raw;
    const prevVersion = typeof obj.schemaVersion === 'number' ? obj.schemaVersion : 1;
    const needsV2Migration = prevVersion < 2;
    const needsV3Migration = prevVersion < CONFIG_SCHEMA_VERSION;
    const rawProfiles = Array.isArray(obj.profiles)
        ? obj.profiles.filter((p) => Boolean(p && typeof p === 'object' && typeof p.id === 'string'))
        : [];
    const profiles = needsV3Migration
        ? rawProfiles.map(p => {
            const pn = p.promptRules?.protectedNames ?? [];
            const isOnlyLegacyDefault = pn.length > 0 && pn.every(n => LEGACY_DEFAULT_PROTECTED_SET.has(n));
            return isOnlyLegacyDefault
                ? { ...p, promptRules: { ...p.promptRules, protectedNames: [] } }
                : p;
        })
        : rawProfiles;
    const config = {
        schemaVersion: CONFIG_SCHEMA_VERSION,
        globalBypass: typeof obj.globalBypass === 'boolean' ? obj.globalBypass : base.globalBypass,
        webPort: typeof obj.webPort === 'number' && Number.isInteger(obj.webPort) && obj.webPort > 0 && obj.webPort < 65536
            ? obj.webPort
            : base.webPort,
        captureLimit: typeof obj.captureLimit === 'number' && Number.isInteger(obj.captureLimit) && obj.captureLimit > 0
            ? Math.min(obj.captureLimit, 500)
            : base.captureLimit,
        // Auto-migrate legacy schemaVersion 1 configs to enable capture persistence by default
        persistCaptures: needsV2Migration
            ? true
            : (typeof obj.persistCaptures === 'boolean' ? obj.persistCaptures : base.persistCaptures),
        knownBlocks: Array.isArray(obj.knownBlocks)
            ? obj.knownBlocks.filter((x) => typeof x === 'string')
            : [],
        profiles,
    };
    return { config, migrated: needsV3Migration };
}
export class ConfigStore {
    filePath;
    config;
    listeners = new Set();
    constructor(filePath = resolveDefaultConfigPath()) {
        this.filePath = filePath;
        this.config = this.loadFromDisk();
    }
    get() {
        return this.config;
    }
    onChange(listener) {
        this.listeners.add(listener);
        return () => {
            this.listeners.delete(listener);
        };
    }
    update(updater) {
        const { config: next } = normalizeConfig(updater(structuredClone(this.config)));
        this.config = next;
        this.saveToDisk(next);
        for (const listener of this.listeners) {
            try {
                listener(next);
            }
            catch {
                // Isolate listener errors from config persistence.
            }
        }
        return next;
    }
    loadFromDisk() {
        if (!existsSync(this.filePath)) {
            return createDefaultConfig();
        }
        try {
            const text = readFileSync(this.filePath, 'utf8');
            const parsed = JSON.parse(text);
            const { config, migrated } = normalizeConfig(parsed);
            if (migrated) {
                try {
                    this.saveToDisk(config);
                }
                catch {
                    // Ignore write-back failure on read-only filesystem
                }
            }
            return config;
        }
        catch {
            // Backup corrupted file and degrade cleanly to default config.
            try {
                const backupPath = `${this.filePath}.corrupt.${Date.now()}.bak`;
                renameSync(this.filePath, backupPath);
            }
            catch {
                // Ignore backup failure if filesystem is read-only.
            }
            return createDefaultConfig();
        }
    }
    saveToDisk(config) {
        const dir = dirname(this.filePath);
        mkdirSync(dir, { recursive: true });
        const tmpPath = `${this.filePath}.${process.pid}.${Date.now()}.tmp`;
        writeFileSync(tmpPath, JSON.stringify(config, null, 2), 'utf8');
        renameSync(tmpPath, this.filePath);
    }
}
/**
 * Export profiles in a sanitized format safe for public sharing.
 * Strictly strips `match.cwds`, local paths, session IDs, and any prompt body text.
 */
export function exportSanitizedProfiles(profiles) {
    return {
        schemaVersion: CONFIG_SCHEMA_VERSION,
        exportedAt: new Date().toISOString(),
        profiles: profiles.map(p => ({
            name: p.name,
            promptRules: {
                protectedNames: [...p.promptRules.protectedNames],
                disabledSections: [...p.promptRules.disabledSections],
                disabledContexts: [...p.promptRules.disabledContexts],
                disabledInjections: [...(p.promptRules.disabledInjections ?? [])],
                localExcisions: p.promptRules.localExcisions.map(e => ({
                    id: e.id,
                    targetName: e.targetName,
                    mode: e.mode,
                    pattern: e.pattern,
                    ...(e.flags !== undefined ? { flags: e.flags } : {}),
                    enabled: e.enabled,
                })),
            },
            toolRules: {
                disableAllTools: Boolean(p.toolRules.disableAllTools),
                disabledTools: [...p.toolRules.disabledTools],
            },
        })),
    };
}
/**
 * Import sanitized profiles as disabled templates (user binds target in UI before enabling,
 * preventing accidental global matching).
 */
export function importSanitizedProfiles(payload) {
    if (!payload || !Array.isArray(payload.profiles))
        return [];
    return payload.profiles.map((item, idx) => ({
        id: `imported-${Date.now()}-${idx}`,
        name: typeof item.name === 'string' && item.name.trim() ? item.name.trim() : `Imported Profile ${idx + 1}`,
        enabled: false,
        match: {},
        promptRules: {
            protectedNames: Array.isArray(item.promptRules?.protectedNames) ? [...item.promptRules.protectedNames] : [...DEFAULT_PROTECTED_BLOCKS],
            disabledSections: Array.isArray(item.promptRules?.disabledSections) ? [...item.promptRules.disabledSections] : [],
            disabledContexts: Array.isArray(item.promptRules?.disabledContexts) ? [...item.promptRules.disabledContexts] : [],
            disabledInjections: Array.isArray(item.promptRules?.disabledInjections) ? [...item.promptRules.disabledInjections] : [],
            localExcisions: Array.isArray(item.promptRules?.localExcisions) ? structuredClone(item.promptRules.localExcisions) : [],
        },
        toolRules: {
            disableAllTools: Boolean(item.toolRules?.disableAllTools),
            disabledTools: Array.isArray(item.toolRules?.disabledTools) ? [...item.toolRules.disabledTools] : [],
        },
    }));
}
//# sourceMappingURL=config-store.js.map