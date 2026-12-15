import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { getInjectionSourceKind } from '../src/prompt-pruner.js';
import { resolveGlossaryMeta } from '../src/glossary.js';
import { apply, ConfigStore, createProfileFromIdentity, detectOrphanToolReferences, estimateTokens, exportSanitizedProfiles, findMatchingProfile, importSanitizedProfiles, normalizePathForMatch, probeRuntimeCapabilities, processPreStepInjections, processPromptAssembly, ToolPruner, } from '../src/index.js';
function createTempConfigPath() {
    const dir = mkdtempSync(join(tmpdir(), 'prompt-diet-test-'));
    return { dir, file: join(dir, 'rules.json') };
}
/** Minimal mock DSH Host context supporting Cordis-style event dispatch. */
function createMockHost(allTools = [
    { name: 'bash', description: 'Run bash commands' },
    { name: 'read_file', description: 'Read a file' },
    { name: 'run_code', description: 'PTC root entry' },
]) {
    const listeners = new Map();
    const ctx = {
        on(event, fn) {
            const list = listeners.get(event) ?? [];
            list.push(fn);
            listeners.set(event, list);
            return () => {
                const idx = list.indexOf(fn);
                if (idx >= 0)
                    list.splice(idx, 1);
            };
        },
        logger: () => ({ info() { }, warn() { }, error() { } }),
        systemPrompt: {},
        llm: {},
        tools: {
            restrict: () => () => { },
            getAll: () => allTools,
        },
    };
    const emitSync = (event, ...args) => {
        for (const fn of listeners.get(event) ?? [])
            fn(...args);
    };
    const runAssemble = async (assembly, context) => {
        const fns = listeners.get('system-prompt/assemble') ?? [];
        let idx = 0;
        const next = async () => {
            if (idx >= fns.length)
                return assembly;
            const fn = fns[idx++];
            return fn(assembly, context, next);
        };
        return next();
    };
    const runStream = (options) => {
        const fns = listeners.get('llm/stream') ?? [];
        let idx = 0;
        const next = () => ({
            async *[Symbol.asyncIterator]() { },
        });
        const invoke = () => {
            if (idx >= fns.length)
                return next();
            const fn = fns[idx++];
            return fn(options, invoke);
        };
        return invoke();
    };
    return { ctx, emitSync, runAssemble, runStream };
}
function createMockAgent(opts) {
    const restrictCalls = [];
    let disposed = 0;
    const agent = {
        id: opts.sessionId,
        session: {
            id: opts.sessionId,
            header: {
                ...(opts.cwd ? { cwd: opts.cwd } : {}),
                ...(opts.origin ? { origin: opts.origin } : {}),
            },
            projection: key => (key === 'agentPreset' ? opts.presetId ?? null : undefined),
        },
        options: {
            ...(opts.provider ? { provider: opts.provider } : {}),
            ...(opts.model ? { model: opts.model } : {}),
        },
        ctx: {
            tools: {
                restrict(filter) {
                    if ([...(filter.allow ?? []), ...(filter.deny ?? [])].includes('run_code')) {
                        throw new Error('tools.restrict() cannot name reserved PTC program entry "run_code"');
                    }
                    restrictCalls.push(filter);
                    return () => {
                        disposed++;
                    };
                },
            },
        },
    };
    return { agent, restrictCalls, disposeCount: () => disposed };
}
describe('1. Default passthrough & multi-agent isolation', () => {
    it('passes through 100% untouched when no profiles exist (protects coding agent)', async () => {
        const { dir, file } = createTempConfigPath();
        try {
            const { ctx, emitSync, runAssemble, runStream } = createMockHost();
            const runtime = apply(ctx, { configPath: file, dshVersionOverride: '0.3.0-rc.2', registerRemote: false });
            const coding = createMockAgent({
                sessionId: 'sess-coding-1',
                presetId: 'coding-agent',
                cwd: 'D:\\Projects\\MyApp',
            });
            emitSync('agent/created', { agent: coding.agent });
            assert.equal(coding.restrictCalls.length, 0);
            const assembly = {
                sections: [
                    { name: 'persona', order: 1, text: 'You are a coding assistant.' },
                    { name: 'tool:bash', order: 2, text: 'Use bash to run commands.' },
                ],
                contexts: [{ name: 'cwd', order: 1, text: 'CWD: D:\\Projects\\MyApp' }],
            };
            await runAssemble(assembly, { agent: coding.agent, session: coding.agent.session });
            assert.equal(assembly.sections[0].text, 'You are a coding assistant.');
            assert.equal(assembly.sections[1].text, 'Use bash to run commands.');
            runStream(Object.freeze({
                sessionId: 'sess-coding-1',
                provider: 'deepseek',
                model: 'deepseek-chat',
                messages: [{ role: 'system', content: 'full' }],
                tools: [{ name: 'bash' }, { name: 'read_file' }],
            }));
            const [cap] = runtime.captures.list();
            assert.ok(cap);
            assert.equal(cap.bypassed, true);
            assert.equal(cap.matchedProfileId, null);
            assert.equal(cap.totals.savedTokens, 0);
            runtime.dispose();
        }
        finally {
            rmSync(dir, { recursive: true, force: true });
        }
    });
});
describe('2. Cross-session rotation persistence & Windows path normalization', () => {
    it('matches across rotated sessionIds using stable presetId & Windows cwd', () => {
        assert.equal(normalizePathForMatch('D:\\ChatBot\\QQ\\', 'win32'), 'd:/chatbot/qq');
        assert.equal(normalizePathForMatch('d:/chatbot/qq', 'win32'), 'd:/chatbot/qq');
        const profile = createProfileFromIdentity({
            presetId: 'qq-companion',
            cwd: 'D:\\ChatBot\\QQ\\',
            origin: 'main',
        });
        assert.deepEqual(profile.match.presetIds, ['qq-companion']);
        assert.deepEqual(profile.match.cwds, ['D:\\ChatBot\\QQ\\']);
        // Session 1
        const m1 = findMatchingProfile({ presetId: 'qq-companion', cwd: 'd:/chatbot/qq', origin: 'main', model: 'gemini-2.5-flash' }, [profile], 'win32');
        // Session 2 (after rotation 鈥?different sessionId, same presetId & cwd)
        const m2 = findMatchingProfile({ presetId: 'qq-companion', cwd: 'D:\\CHATBOT\\QQ\\', origin: 'main', model: 'gemini-2.5-flash' }, [profile], 'win32');
        // Coding agent in another directory & preset 鈥?must NOT match
        const mCoding = findMatchingProfile({ presetId: 'coding-agent', cwd: 'D:\\Projects\\BugFix', origin: 'main', model: 'deepseek-reasoner' }, [profile], 'win32');
        assert.equal(m1?.id, profile.id);
        assert.equal(m2?.id, profile.id);
        assert.equal(mCoding, null);
    });
});
describe('3. Global bypass switch', () => {
    it('passes through with zero mutations when globalBypass is true', async () => {
        const { dir, file } = createTempConfigPath();
        try {
            const { ctx, emitSync, runAssemble } = createMockHost();
            const runtime = apply(ctx, { configPath: file, dshVersionOverride: '0.3.0-rc.2', registerRemote: false });
            runtime.store.update(cfg => ({
                ...cfg,
                globalBypass: true,
                profiles: [{
                        id: 'p1',
                        name: 'Companion',
                        enabled: true,
                        match: { presetIds: ['qq-companion'] },
                        promptRules: {
                            protectedNames: ['persona'],
                            disabledSections: ['tool:bash'],
                            disabledContexts: [],
                            localExcisions: [],
                        },
                        toolRules: { disableAllTools: true, disabledTools: [] },
                    }],
            }));
            const companion = createMockAgent({ sessionId: 's-bypass', presetId: 'qq-companion' });
            emitSync('agent/created', { agent: companion.agent });
            assert.equal(companion.restrictCalls.length, 0);
            const assembly = {
                sections: [{ name: 'tool:bash', order: 1, text: 'Keep me during bypass' }],
                contexts: [],
            };
            await runAssemble(assembly, { agent: companion.agent, session: companion.agent.session });
            assert.equal(assembly.sections[0].text, 'Keep me during bypass');
            runtime.dispose();
        }
        finally {
            rmSync(dir, { recursive: true, force: true });
        }
    });
});
describe('4. Prompt pruning, protected blocks, local excision & invalid regex fallback', () => {
    it('prunes disabled blocks, protects persona, excises local text, and degrades invalid regex safely', () => {
        const assembly = {
            sections: [
                { name: 'persona', order: 1, text: 'My cute cat persona' },
                { name: 'tool:bash', order: 2, text: 'Run bash scripts freely' },
                { name: 'rules', order: 3, text: 'Hello [ANNOYING_TAG] world 12345 end' },
            ],
            contexts: [
                { name: 'sandbox', order: 1, text: 'Sandbox policy details' },
            ],
        };
        const { blocks, discoveredBlockNames } = processPromptAssembly(assembly, {
            protectedNames: ['persona'],
            disabledSections: ['persona', 'tool:bash'], // persona must be protected!
            disabledContexts: ['sandbox'],
            localExcisions: [
                { id: 'e1', targetName: 'rules', mode: 'substring', pattern: '[ANNOYING_TAG] ', enabled: true },
                { id: 'e2', targetName: 'rules', mode: 'regex', pattern: '\\d+\\s*', enabled: true },
                { id: 'e3', targetName: 'rules', mode: 'regex', pattern: '[unclosed(', enabled: true },
                { id: 'e4', targetName: 'rules', mode: 'regex', pattern: '(a+)+$', enabled: true },
            ],
        }, new Set(['persona']));
        // Protected block untouched
        assert.equal(assembly.sections[0].text, 'My cute cat persona');
        assert.equal(blocks[0].status, 'protected');
        assert.equal(blocks[0].isNew, false);
        // Disabled section emptied & disabled context physically spliced out of assembly.contexts
        assert.equal(assembly.sections[1].text, '');
        assert.equal(blocks[1].status, 'pruned');
        assert.equal(blocks[1].isNew, true);
        assert.equal(assembly.contexts.length, 0);
        assert.equal(blocks[3].status, 'pruned');
        // High-fidelity 4-message pre-step fixture (user + runtime-context[wd, subagent] + skill-catalog + time-context)
        const humanMsg = { role: 'user', source: { kind: 'user' }, content: [{ type: 'text', text: '你好 仅回复收到即可' }] };
        const runtimeCtxMsg = {
            role: 'user',
            source: {
                kind: 'runtime-context',
                form: 'snapshot',
                sections: [
                    { name: 'working-directory:current', text: 'Current working directory: "C:\\\\work".' },
                    { name: 'subagent:identity', text: 'Subagent depth: 0' },
                ],
            },
            content: [{ type: 'text', text: '<system-reminder>\nCurrent working directory...\nSubagent depth: 0\n</system-reminder>' }],
        };
        const skillMsg = { role: 'user', source: { kind: 'skill-catalog' }, content: [{ type: 'text', text: 'Available skills: dsh-doc...' }] };
        const timeMsg = { role: 'user', source: { kind: 'time-context' }, content: [{ type: 'text', text: 'Time sampled while preparing turn 1' }] };
        const fourMsgs = [humanMsg, runtimeCtxMsg, skillMsg, timeMsg];
        // Case A: Partial close (close subagent:identity only, keep working-directory:current)
        const partialRes = processPreStepInjections(fourMsgs, {
            protectedNames: [],
            disabledSections: [],
            disabledContexts: ['subagent:identity'],
            disabledInjections: ['skill-catalog', 'time-context'],
            localExcisions: [],
        }, new Set());
        assert.equal(partialRes.keptMessages.length, 2);
        const keptRc = partialRes.keptMessages[1];
        assert.equal(keptRc.source.sections.length, 1);
        assert.equal(keptRc.source.sections[0].name, 'working-directory:current');
        // Case B: All closed -> ONLY human message remains (messageCount === 1)
        const allClosedRes = processPreStepInjections(fourMsgs, {
            protectedNames: [],
            disabledSections: [],
            disabledContexts: ['working-directory:current', 'subagent:identity'],
            disabledInjections: ['skill-catalog', 'time-context'],
            localExcisions: [],
        }, new Set());
        assert.deepEqual(allClosedRes.keptMessages, [humanMsg]);
        assert.equal(allClosedRes.blocks.every(b => b.status === 'pruned' && b.finalTokens === 0), true);
        // Case C: Close skill-catalog, keep time-context -> time-context kept & honestly counted
        const keepTimeRes = processPreStepInjections(fourMsgs, {
            protectedNames: [],
            disabledSections: [],
            disabledContexts: ['working-directory:current', 'subagent:identity'],
            disabledInjections: ['skill-catalog'],
            localExcisions: [],
        }, new Set());
        assert.deepEqual(keepTimeRes.keptMessages, [humanMsg, timeMsg]);
        const timeBlock = keepTimeRes.blocks.find(b => b.name === 'time-context');
        assert.ok(timeBlock && timeBlock.status === 'active' && timeBlock.finalTokens > 0);
        // Local excision applied & invalid/ReDoS regexes degraded with warnings
        assert.equal(assembly.sections[2].text, 'Hello world end');
        assert.equal(blocks[2].status, 'excised');
        assert.equal(blocks[2].excisionWarnings.length, 2);
        assert.ok(discoveredBlockNames.includes('tool:bash'));
    });
});
describe('5. Tool pruning, disableAll, run_code guard & hot-reload disposer', () => {
    it('supports single deny, allow:[], filters run_code without throwing, and disposes cleanly', () => {
        const pruner = new ToolPruner();
        const { agent, restrictCalls, disposeCount } = createMockAgent({ sessionId: 's-tools' });
        // Single deny including reserved run_code -> must filter out run_code and NOT throw
        const r1 = pruner.applyToAgent(agent, {
            disableAllTools: false,
            disabledTools: ['bash', 'run_code'],
        });
        assert.equal(r1.applied, true);
        assert.deepEqual(restrictCalls[0], { deny: ['bash'] });
        // Hot update to disableAllTools -> must dispose previous first, then pass allow: []
        const r2 = pruner.applyToAgent(agent, {
            disableAllTools: true,
            disabledTools: [],
        });
        assert.equal(r2.applied, true);
        assert.equal(disposeCount(), 1);
        assert.deepEqual(restrictCalls[1], { allow: [] });
        // Release all
        pruner.releaseAll();
        assert.equal(disposeCount(), 2);
    });
});
describe('6. Orphan tool reference detection', () => {
    it('flags active prompt blocks that still reference disabled tools', () => {
        const blocks = [
            {
                kind: 'section',
                name: 'custom-guide',
                order: 1,
                rawText: 'Always call bash or read_file to inspect files.',
                finalText: 'Always call bash or read_file to inspect files.',
                rawChars: 47,
                finalChars: 47,
                rawTokens: 12,
                finalTokens: 12,
                status: 'active',
                isNew: false,
                excisionWarnings: [],
                orphanToolWarnings: [],
            },
        ];
        const count = detectOrphanToolReferences(blocks, ['bash', 'run_code']);
        assert.equal(count, 1);
        assert.deepEqual(blocks[0].orphanToolWarnings, ['bash']);
    });
});
describe('7. Sanitized export/import & corrupt config recovery', () => {
    it('strips cwds and local paths on export and recovers from corrupt rules.json', () => {
        const profiles = [{
                id: 'p-secret',
                name: 'Flash Chat',
                enabled: true,
                match: {
                    presetIds: ['my-private-preset'],
                    cwds: ['C:\\Users\\Alice\\SecretDiary'],
                },
                promptRules: {
                    protectedNames: ['persona'],
                    disabledSections: ['tool:bash'],
                    disabledContexts: ['cwd'],
                    localExcisions: [],
                },
                toolRules: { disableAllTools: true, disabledTools: [] },
            }];
        const exported = exportSanitizedProfiles(profiles);
        const json = JSON.stringify(exported);
        assert.equal(json.includes('Alice'), false);
        assert.equal(json.includes('SecretDiary'), false);
        assert.equal(json.includes('cwds'), false);
        const imported = importSanitizedProfiles(exported);
        assert.equal(imported.length, 1);
        assert.equal(imported[0].enabled, false); // disabled until user binds target
        assert.deepEqual(imported[0].match, {});
        // Corrupt file backup & fallback
        const { dir, file } = createTempConfigPath();
        try {
            writeFileSync(file, '{ invalid json !!!', 'utf8');
            const store = new ConfigStore(file);
            assert.equal(store.get().schemaVersion, 3);
            assert.equal(store.get().persistCaptures, true);
            assert.deepEqual(store.get().profiles, []);
        }
        finally {
            rmSync(dir, { recursive: true, force: true });
        }
        // Legacy schemaVersion 1 with persistCaptures: false -> auto-migrates to v2 + persistCaptures: true
        const legacy = createTempConfigPath();
        try {
            writeFileSync(legacy.file, JSON.stringify({
                schemaVersion: 1,
                globalBypass: false,
                webPort: 17320,
                captureLimit: 50,
                persistCaptures: false,
                knownBlocks: [],
                profiles: [{
                        id: 'p-legacy',
                        name: 'Legacy',
                        enabled: true,
                        match: { presetIds: ['qq'] },
                        promptRules: {
                            protectedNames: ['deployment:persona-prefix', 'deployment:persona-suffix'],
                            disabledSections: [],
                            disabledContexts: [],
                            localExcisions: [],
                        },
                        toolRules: { disableAllTools: false, disabledTools: [] },
                    }],
            }), 'utf8');
            const host1 = createMockHost();
            const rt1 = apply(host1.ctx, { configPath: legacy.file, dshVersionOverride: '0.3.0-rc.2', registerRemote: false });
            assert.equal(rt1.store.get().schemaVersion, 3);
            assert.equal(rt1.store.get().persistCaptures, true);
            assert.deepEqual(rt1.store.get().profiles[0].promptRules.protectedNames, []);
            host1.runStream(Object.freeze({
                sessionId: 'sess-mig-1',
                provider: 'google',
                model: 'gemini-2.5-flash',
                messages: [{ role: 'user', content: 'hi' }],
            }));
            assert.equal(rt1.captures.list().length, 1);
            rt1.dispose();
            // Simulate DSH restart -> historical capture must be restored from captures.json
            const host2 = createMockHost();
            const rt2 = apply(host2.ctx, { configPath: legacy.file, dshVersionOverride: '0.3.0-rc.2', registerRemote: false });
            assert.equal(rt2.captures.list().length, 1);
            assert.equal(rt2.captures.list()[0].sessionId, 'sess-mig-1');
            rt2.dispose();
        }
        finally {
            rmSync(legacy.dir, { recursive: true, force: true });
        }
    });
});
describe('8. Three-tier DSH version compatibility probe & token estimator', () => {
    it('classifies verified, compatible-untested, and incompatible (circuit breaker)', () => {
        const { ctx } = createMockHost();
        const rVerified = probeRuntimeCapabilities(ctx, '0.3.0-rc.2');
        assert.equal(rVerified.status, 'verified');
        assert.equal(rVerified.forcedBypass, false);
        const rUntested = probeRuntimeCapabilities(ctx, '0.4.0-rc.1');
        assert.equal(rUntested.status, 'compatible-untested');
        assert.equal(rUntested.forcedBypass, false);
        const brokenCtx = { on: () => { }, systemPrompt: {} }; // missing llm & tools.restrict
        const rIncompat = probeRuntimeCapabilities(brokenCtx, '0.3.0-rc.2');
        assert.equal(rIncompat.status, 'incompatible');
        assert.equal(rIncompat.forcedBypass, true);
        // Bilingual token estimator sanity check
        assert.equal(estimateTokens(''), 0);
        assert.ok(estimateTokens('浣犲ソ涓栫晫锛岃繖鏄竴娈垫祴璇曚腑鏂囨彁绀鸿瘝') > 5);
        assert.ok(estimateTokens('Hello world, this is an English system prompt.') > 5);
    });
    it('17. Third-party channel plugin:* user messages are NEVER classified or pruned as injections, and dsh-onebot-qq glossary hits', () => {
        const qqUserMsg = {
            role: 'user',
            source: { kind: 'plugin:dsh-onebot' },
            content: [{ type: 'text', text: '在吗，帮我看看今天天气' }],
        };
        const skillCatalogMsg = {
            role: 'user',
            source: { kind: 'skill-catalog', form: 'catalog' },
            content: [{ type: 'text', text: '<system-reminder>skill catalog...</system-reminder>' }],
        };
        assert.equal(getInjectionSourceKind(qqUserMsg), null);
        assert.equal(getInjectionSourceKind(skillCatalogMsg), 'skill-catalog');
        const res = processPreStepInjections([qqUserMsg, skillCatalogMsg], {
            disabledSections: [],
            disabledContexts: [],
            disabledInjections: ['plugin:dsh-onebot', 'skill-catalog'],
            protectedNames: [],
            localExcisions: [],
        }, new Set());
        assert.equal(res.keptMessages.length, 1);
        assert.equal(res.keptMessages[0], qqUserMsg);
        assert.equal(res.blocks.length, 1);
        assert.equal(res.blocks[0]?.name, 'skill-catalog');
        const channelInfo = resolveGlossaryMeta('channel:dsh-onebot');
        assert.equal(Boolean(channelInfo.isCustom), false);
        assert.equal(channelInfo.advice, 'keep');
        assert.ok(channelInfo.title.includes('QQ'));
        const sendTextInfo = resolveGlossaryMeta('qq_send_text');
        assert.equal(Boolean(sendTextInfo.isCustom), false);
        assert.equal(sendTextInfo.advice, 'keep');
        const sendImgInfo = resolveGlossaryMeta('qq_send_image');
        assert.equal(Boolean(sendImgInfo.isCustom), false);
        assert.equal(sendImgInfo.advice, 'optional');
        const groupHistInfo = resolveGlossaryMeta('qq_group_history');
        assert.equal(Boolean(groupHistInfo.isCustom), false);
    });
    it('18. llm/stream safety gate strips leaked scoped tools (e.g. dsh-onebot-qq) under disableAllTools and selective disabledTools', async () => {
        const dir = mkdtempSync(join(tmpdir(), 'prompt-diet-stream-tools-'));
        try {
            const listeners = new Map();
            const ctx = {
                on(event, listener) {
                    const list = listeners.get(event) ?? [];
                    list.push(listener);
                    listeners.set(event, list);
                    return () => { };
                },
                systemPrompt: {},
                tools: { getAll: () => [], restrict: () => () => { } },
                llm: {},
            };
            const rt = apply(ctx, { configPath: join(dir, 'rules.json') });
            const qqCwd = 'C:\\Users\\Administrator\\.dsh\\qq-workspace';
            const agent = {
                id: 'sess-qq-1',
                session: { id: 'sess-qq-1', header: { cwd: qqCwd } },
                ctx: { tools: { restrict: () => () => { } } },
            };
            for (const fn of listeners.get('agent/created') ?? [])
                fn({ agent });
            const profile = createProfileFromIdentity({
                origin: 'main',
                cwd: qqCwd,
            }, 'QQ Chat');
            profile.toolRules.disableAllTools = true;
            rt.store.update(c => ({ ...c, profiles: [profile] }));
            const leakedTools = [
                { name: 'qq_send_text', description: 'send text' },
                { name: 'qq_send_image', description: 'send image' },
                { name: 'qq_group_history', description: 'group history' },
            ];
            const streamListener = (listeners.get('llm/stream') ?? [])[0];
            assert.ok(streamListener, 'llm/stream listener must be registered');
            // Case 1: disableAllTools = true -> tools must be completely omitted (undefined, not [])
            let dispatchedOpts = null;
            const mockLlm = {
                stream(opts) {
                    dispatchedOpts = opts;
                    return (async function* () { })();
                },
            };
            streamListener.call(mockLlm, {
                sessionId: 'sess-qq-1',
                messages: [{ role: 'user', source: { kind: 'plugin:dsh-onebot' }, content: 'hi' }],
                tools: leakedTools,
            }, () => (async function* () { })());
            assert.ok(dispatchedOpts, 'should re-dispatch cleaned options');
            assert.equal(dispatchedOpts.tools, undefined);
            // Case 2: disableAllTools = false, disabledTools = ['qq_send_image']
            rt.store.update(c => ({
                ...c,
                profiles: c.profiles.map(p => p.id === profile.id
                    ? { ...p, toolRules: { disableAllTools: false, disabledTools: ['qq_send_image'] } }
                    : p),
            }));
            dispatchedOpts = null;
            streamListener.call(mockLlm, {
                sessionId: 'sess-qq-1',
                messages: [{ role: 'user', source: { kind: 'plugin:dsh-onebot' }, content: 'hi2' }],
                tools: leakedTools,
            }, () => (async function* () { })());
            assert.ok(dispatchedOpts, 'should re-dispatch filtered tools');
            assert.deepEqual((dispatchedOpts.tools ?? []).map(t => t.name), ['qq_send_text', 'qq_group_history']);
        }
        finally {
            rmSync(dir, { recursive: true, force: true });
        }
    });
});
//# sourceMappingURL=core.test.js.map