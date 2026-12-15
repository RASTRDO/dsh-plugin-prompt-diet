import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import vm from 'node:vm';
import { apply, AUTHOR_ATTRIBUTION, CaptureBuffer, REMOTE_UPDATED_EVENT, } from '../src/index.js';
function createTempDir() {
    const dir = mkdtempSync(join(tmpdir(), 'prompt-diet-remote-'));
    return { dir, file: join(dir, 'rules.json') };
}
describe('Native TypertRemoteService API & Client Module verification', () => {
    it('supports all 9 RPC methods, emits prompt-diet/updated push events, and client.js includes attribution', async () => {
        const { dir, file } = createTempDir();
        const listeners = new Map();
        const emitted = [];
        const ctx = {
            on(event, fn) {
                const list = listeners.get(event) ?? [];
                list.push(fn);
                listeners.set(event, list);
                return () => { };
            },
            emit(event, payload) {
                emitted.push({ event, payload });
            },
            logger: () => ({ info() { }, warn() { }, error() { } }),
            systemPrompt: {},
            llm: {},
            tools: {
                restrict: () => () => { },
                getAll: () => [
                    { name: 'bash', description: 'Run shell' },
                    { name: 'read_file', description: 'Read file' },
                ],
            },
        };
        const runtime = apply(ctx, {
            configPath: file,
            dshVersionOverride: '0.3.0-rc.2',
            registerRemote: false,
        });
        try {
            // Seed one capture
            const restrictCalls = [];
            const agent = {
                id: 'sess-rpc-1',
                session: {
                    id: 'sess-rpc-1',
                    header: { cwd: 'D:\\Chat\\Companion', agentPreset: 'qq-flash' },
                },
                options: { provider: 'google', model: 'gemini-2.5-flash' },
                ctx: {
                    tools: {
                        restrict(filter) {
                            restrictCalls.push(filter);
                            return () => { };
                        },
                    },
                },
            };
            for (const fn of listeners.get('agent/created') ?? [])
                fn({ agent });
            const assembly = {
                sections: [
                    { name: 'deployment:persona-prefix', order: 1, text: 'Cute companion' },
                    { name: 'tool:bash', order: 2, text: 'Use bash' },
                ],
                contexts: [],
            };
            for (const fn of listeners.get('system-prompt/assemble') ?? []) {
                await fn(assembly, { agent, session: agent.session }, async () => assembly);
            }
            for (const fn of listeners.get('llm/stream') ?? []) {
                fn(Object.freeze({
                    sessionId: 'sess-rpc-1',
                    provider: 'google',
                    model: 'gemini-2.5-flash',
                    messages: [{ role: 'system', content: 'hi' }],
                    tools: [{ name: 'bash', description: 'Run shell' }],
                }), () => ({ async *[Symbol.asyncIterator]() { } }));
            }
            // 1. getState & getCapture
            const state = await runtime.api.getState();
            assert.equal(state.compat.status, 'verified');
            assert.equal(state.attribution, AUTHOR_ATTRIBUTION);
            assert.equal(state.captures.length, 1);
            const capId = state.captures[0].id;
            const cap = await runtime.api.getCapture(capId);
            assert.ok(cap);
            assert.equal(cap.blocks.length, 2);
            // 2. bindFromCapture on previously unbound historical capture -> simulateCapture must immediately match it!
            assert.equal(cap.matchedProfileId, null);
            const { profile } = await runtime.api.bindFromCapture({ captureId: capId, name: 'QQ Flash' });
            assert.deepEqual(profile.match.presetIds, ['qq-flash']);
            const simAfterBind = await runtime.api.simulateCapture({ captureId: capId });
            assert.equal(simAfterBind.matchedProfileId, profile.id);
            assert.equal(simAfterBind.simulated, true);
            // 3. updateProfile (hot-syncs tools.restrict) + simulateCapture (What-If without LLM)
            await runtime.api.updateProfile(profile.id, {
                promptRules: {
                    ...profile.promptRules,
                    disabledSections: [],
                },
                toolRules: { disableAllTools: true, disabledTools: [] },
            });
            assert.deepEqual(restrictCalls.at(-1), { allow: [] });
            const sim = await runtime.api.simulateCapture({ captureId: capId, profileId: profile.id });
            assert.equal(sim.simulated, true);
            assert.ok(sim.totals.savedTokens > 0, 'simulateCapture should compute saved tokens when tools are disabled');
            assert.equal(sim.tools.every(t => !t.enabled), true);
            // tool:bash section still mentions "bash" -> orphan tool warning must trigger!
            const bashSection = sim.blocks.find(b => b.name === 'tool:bash');
            assert.ok(bashSection && bashSection.orphanToolWarnings.includes('bash'));
            // Verify captures.json persistence across restart & clear()
            const capturesFile = join(dir, 'captures.json');
            const reloaded = new CaptureBuffer(30, capturesFile);
            assert.equal(reloaded.list().length, 1);
            assert.equal(reloaded.list()[0].id, capId);
            reloaded.clear();
            const afterClear = new CaptureBuffer(30, capturesFile);
            assert.equal(afterClear.list().length, 0);
            // 4. exportProfile & importRules + built-in community preset verification
            const exp = await runtime.api.exportProfile(profile.id);
            const expStr = JSON.stringify(exp.data);
            assert.equal(expStr.includes('D:\\\\Chat'), false);
            assert.equal(expStr.includes('Cute companion'), false, 'Sanitized export must NOT include baseline prompt body text');
            const imp = await runtime.api.importRules({ data: exp.data });
            assert.equal(imp.profiles.length, 1);
            // 4b. Profile Workbench persists even after clearCaptures() + Union-Merge keeps disabled blocks
            await runtime.api.updateProfile(profile.id, {
                promptRules: { ...profile.promptRules, disabledSections: ['tool:bash'] },
                toolRules: { disableAllTools: true, disabledTools: [] },
            });
            await runtime.api.clearCaptures();
            assert.equal((await runtime.api.getState()).captures.length, 0);
            const wb = await runtime.api.getProfileWorkbench({ profileId: profile.id });
            assert.equal(wb.hasBaseline, true);
            assert.equal(wb.counts.activePromptCount, 1);
            assert.equal(wb.counts.disabledPromptCount, 1);
            assert.equal(wb.counts.activeToolCount, 0);
            assert.equal(wb.counts.disabledToolCount, 1);
            assert.ok(wb.preview.disabledPromptNames.includes('tool:bash'));
            // Union-Merge: a subsequent capture missing 'tool:bash' must NOT erase 'tool:bash' from baseline
            for (const fn of listeners.get('system-prompt/assemble') ?? []) {
                const a2 = {
                    sections: [{ name: 'deployment:persona-prefix', order: 1, text: 'Cute companion v2' }],
                    contexts: [],
                };
                await fn(a2, { agent, session: agent.session }, async () => a2);
            }
            for (const fn of listeners.get('llm/stream') ?? []) {
                fn(Object.freeze({
                    sessionId: 'sess-rpc-1',
                    provider: 'google',
                    model: 'gemini-2.5-flash',
                    messages: [{ role: 'system', content: 'hi' }],
                }), () => ({ async *[Symbol.asyncIterator]() { } }));
            }
            const wbAfterUnion = await runtime.api.getProfileWorkbench({ profileId: profile.id });
            assert.ok(wbAfterUnion.blocks.some(b => b.name === 'tool:bash'), 'Union-merge must retain previously disabled block');
            assert.ok(wbAfterUnion.preview.disabledPromptNames.includes('tool:bash'));
            const presetRaw = readFileSync(join(process.cwd(), 'presets', 'pure-chat-flash-diet.json'), 'utf8');
            assert.equal(presetRaw.includes('C:\\Users'), false);
            const presetImp = await runtime.api.importRules({ data: JSON.parse(presetRaw) });
            assert.equal(presetImp.profiles.length, 1);
            assert.equal(presetImp.profiles[0].toolRules.disableAllTools, true);
            assert.deepEqual(presetImp.profiles[0].promptRules.protectedNames, []);
            assert.ok(presetImp.profiles[0].promptRules.disabledSections.includes('deployment:persona-prefix'));
            // 5. setBypass & clearCaptures & deleteProfile
            const bp = await runtime.api.setBypass(true);
            assert.equal(bp.globalBypass, true);
            await runtime.api.clearCaptures();
            assert.equal((await runtime.api.getState()).captures.length, 0);
            await runtime.api.deleteProfile(profile.id);
            // 6. Push event emitted
            assert.ok(emitted.some(e => e.event === REMOTE_UPDATED_EVENT));
            // 7. Execute client/client.js in a sandbox with mock window.__ModuleLoader__ & React
            const clientJs = readFileSync(join(process.cwd(), 'client', 'client.js'), 'utf8');
            assert.ok(clientJs.includes('PromptDietErrorBoundary'));
            assert.ok(clientJs.includes('selectedCaptureIdRef'));
            assert.ok(clientJs.includes('selectedProfileIdRef'));
            assert.ok(clientJs.includes('含辅助'));
            assert.ok(clientJs.includes(AUTHOR_ATTRIBUTION));
            // Verify -0 normalization on CaptureBuffer
            assert.equal(Object.is(cap.totals.savedTokens, -0), false);
            assert.equal(Object.is(cap.totals.savedPercent, -0), false);
            let loadedEntry = null;
            const mockReact = {
                Component: class Component {
                    props;
                    state;
                    constructor(p) { this.props = p; }
                },
                createElement: (type, props, ...children) => ({ type, props, children }),
                useState: (init) => [init, () => { }],
                useEffect: () => { },
                useCallback: (fn) => fn,
                useRef: (init) => ({ current: init }),
            };
            vm.runInNewContext(clientJs, {
                window: {
                    __ModuleLoader__: {
                        load(entry) {
                            loadedEntry = entry;
                        },
                    },
                },
                console,
                setTimeout,
                clearTimeout,
            });
            assert.ok(loadedEntry && typeof loadedEntry.factory === 'function');
            const mod = loadedEntry.factory((id) => {
                if (id === 'react')
                    return mockReact;
                throw new Error(`Unexpected require: ${id}`);
            });
            assert.deepEqual([...mod.inject], ['slots', 'connection', 'remote', 'layout']);
            const registeredSlots = [];
            const rpcCalls = [];
            mod.apply({
                connection: {
                    rpc: {
                        call: async (_path, endpoint, payload) => {
                            // Strict dsh-api-gateway plain-object args contract check
                            assert.deepEqual(Reflect.ownKeys(payload), ['args'], `Payload for ${endpoint} must have only 'args'`);
                            assert.equal(typeof payload.args, 'object');
                            assert.notEqual(payload.args, null);
                            assert.equal(Array.isArray(payload.args), false, `payload.args for ${endpoint} must NOT be an array`);
                            rpcCalls.push({ endpoint, payload });
                            if (endpoint === 'promptDiet/getState') {
                                return { ok: true, value: { compat: { status: 'verified', dshVersion: '0.3.0-rc.2' }, config: { globalBypass: false }, profiles: [], captures: [] } };
                            }
                            return { ok: true, value: { ok: true } };
                        },
                    },
                },
                remote: { $on: () => () => { } },
                slots: {
                    inject: (_name, fn) => fn(),
                    register: (opts, comp) => {
                        registeredSlots.push({ opts, comp });
                        return () => { };
                    },
                },
            });
            const mainSlot = registeredSlots.find(s => s.opts.name === 'main');
            const sideSlot = registeredSlots.find(s => s.opts.name === 'sidebar.panellist');
            assert.ok(mainSlot && sideSlot);
            assert.equal(mainSlot.opts.key, sideSlot.opts.id);
            // Verify all 9 RPC methods conform to plain-object args contract & unwrap { ok: true, value }
            const injected = mainSlot.opts.inject();
            const unwrappedState = await injected.remote.getState();
            assert.equal(unwrappedState.compat.status, 'verified');
            await injected.remote.getCapture('c1');
            await injected.remote.clearCaptures();
            await injected.remote.setBypass(true);
            await injected.remote.bindFromCapture({ captureId: 'c1' });
            await injected.remote.updateProfile('p1', { enabled: false });
            await injected.remote.deleteProfile('p1');
            await injected.remote.exportProfile('p1');
            await injected.remote.importRules({ data: { schemaVersion: 1, exportedAt: '', profiles: [] } });
            await injected.remote.simulateCapture({ captureId: 'c1' });
            await injected.remote.getProfileWorkbench({ profileId: 'p1' });
            assert.equal(rpcCalls.length, 11);
            // Render main component & icon component without throwing
            const pageTree = mainSlot.comp(injected);
            assert.ok(pageTree);
            const iconTree = sideSlot.comp();
            assert.ok(iconTree);
        }
        finally {
            runtime.dispose();
            rmSync(dir, { recursive: true, force: true });
        }
    });
});
//# sourceMappingURL=remote.test.js.map