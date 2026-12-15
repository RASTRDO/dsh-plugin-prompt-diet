/**
 * Host-side RPC API & TypertRemoteService adapter for dsh-plugin-prompt-diet.
 * - `PromptDietServiceApi`: pure, zero-dependency business API (directly unit-testable)
 * - `registerPromptDietRemote`: mounts a `TypertRemoteService` ("promptDiet") on the
 *   DSH Host Context using dynamic host resolution (zero `@deepseek-ai/*` in dependencies).
 */

import { createRequire } from 'node:module'
import { exportSanitizedProfiles, importSanitizedProfiles } from './config-store.js'
import { BUILTIN_GLOSSARY, type GlossaryEntry } from './glossary.js'
import { createProfileFromIdentity, findMatchingProfile } from './matcher.js'
import { processPreStepInjections, processPromptAssembly } from './prompt-pruner.js'
import { detectOrphanToolReferences } from './tool-pruner.js'
import type { PromptDietRuntime } from './index.js'
import {
  RESERVED_PTC_TOOL_NAME,
  type CapturedRequest,
  type DshHostContext,
  type DshPromptAssembly,
  type ProfileWorkbenchView,
  type SanitizedProfileExport,
  type TargetProfile,
} from './types.js'

export const AUTHOR_ATTRIBUTION = '作者本人不参与任何代码开发，仅提供创思与作为 Ctrl+C + Ctrl+V'
export const REMOTE_SERVICE_NAME = 'promptDiet' as const
export const REMOTE_UPDATED_EVENT = 'prompt-diet/updated' as const

export interface PromptDietStateSnapshot {
  pluginVersion: string
  attribution: string
  glossary: Readonly<Record<string, GlossaryEntry>>
  compat: PromptDietRuntime['compat']
  config: {
    globalBypass: boolean
    captureLimit: number
  }
  profiles: TargetProfile[]
  captures: Array<{
    id: string
    timestamp: string
    sessionId?: string
    purpose?: string
    identity: CapturedRequest['identity']
    matchedProfileId: string | null
    matchedProfileName: string | null
    bypassed: boolean
    rawTotalTokens: number
    finalTotalTokens: number
    savedTokens: number
    savedPercent: number
  }>
}

/** Pure Host-side RPC method implementation (shared by TypertRemoteService and unit tests). */
export class PromptDietServiceApi {
  constructor(private readonly runtime: PromptDietRuntime) {}

  async getState(): Promise<PromptDietStateSnapshot> {
    const cfg = this.runtime.store.get()
    return {
      pluginVersion: '0.2.0',
      attribution: AUTHOR_ATTRIBUTION,
      glossary: BUILTIN_GLOSSARY,
      compat: this.runtime.compat,
      config: {
        globalBypass: cfg.globalBypass,
        captureLimit: cfg.captureLimit,
      },
      profiles: cfg.profiles,
      captures: this.runtime.captures.list().map(c => ({
        id: c.id,
        timestamp: c.timestamp,
        ...(c.sessionId ? { sessionId: c.sessionId } : {}),
        ...(c.purpose ? { purpose: c.purpose } : {}),
        identity: c.identity,
        matchedProfileId: c.matchedProfileId,
        matchedProfileName: c.matchedProfileName,
        bypassed: c.bypassed,
        rawTotalTokens: c.totals.rawTotalTokens,
        finalTotalTokens: c.totals.finalTotalTokens,
        savedTokens: c.totals.savedTokens,
        savedPercent: c.totals.savedPercent,
      })),
    }
  }

  async getCapture(id: string): Promise<CapturedRequest | null> {
    return this.runtime.captures.list().find(c => c.id === id) ?? null
  }

  async clearCaptures(): Promise<{ ok: true }> {
    this.runtime.captures.clear()
    this.runtime.notifyUpdated('captures-cleared')
    return { ok: true }
  }

  async setBypass(enabled: boolean): Promise<{ ok: true; globalBypass: boolean }> {
    const next = this.runtime.store.update(cfg => ({ ...cfg, globalBypass: Boolean(enabled) }))
    return { ok: true, globalBypass: next.globalBypass }
  }

  async bindFromCapture(payload: { captureId: string; name?: string }): Promise<{ ok: true; profile: TargetProfile }> {
    const found = this.runtime.captures.list().find(c => c.id === payload?.captureId)
    if (!found) {
      throw new Error(`Capture not found: ${payload?.captureId ?? ''}`)
    }
    const profile = createProfileFromIdentity(found.identity, payload?.name)
    this.runtime.store.update(cfg => ({
      ...cfg,
      profiles: [...cfg.profiles, profile],
    }))
    this.runtime.baselines.mergeFromCapture(profile.id, found)
    return { ok: true, profile }
  }

  async updateProfile(id: string, patch: Partial<TargetProfile>): Promise<{ ok: true; profile: TargetProfile }> {
    let updated: TargetProfile | null = null
    this.runtime.store.update(cfg => ({
      ...cfg,
      profiles: cfg.profiles.map(p => {
        if (p.id !== id) return p
        updated = { ...p, ...patch, id: p.id }
        return updated
      }),
    }))
    if (!updated) throw new Error(`Profile not found: ${id}`)
    return { ok: true, profile: updated }
  }

  async deleteProfile(id: string): Promise<{ ok: true }> {
    let removed = false
    this.runtime.store.update(cfg => {
      const next = cfg.profiles.filter(p => p.id !== id)
      removed = next.length !== cfg.profiles.length
      return { ...cfg, profiles: next }
    })
    if (!removed) throw new Error(`Profile not found: ${id}`)
    this.runtime.baselines.delete(id)
    return { ok: true }
  }

  async exportProfile(profileId: string): Promise<{ fileName: string; data: SanitizedProfileExport }> {
    const profile = this.runtime.store.get().profiles.find(p => p.id === profileId)
    if (!profile) throw new Error(`Profile not found: ${profileId}`)
    const safeFileName = `prompt-diet-${profile.id.replace(/[^a-zA-Z0-9_-]/g, '_')}.json`
    return {
      fileName: safeFileName,
      data: exportSanitizedProfiles([profile]),
    }
  }

  async importRules(payload: {
    data: SanitizedProfileExport
    targetProfileId?: string
  }): Promise<{ ok: true; profiles: TargetProfile[] }> {
    const imported = importSanitizedProfiles(payload?.data)
    if (imported.length === 0) {
      throw new Error('Invalid or empty sanitized profile export payload')
    }
    if (payload?.targetProfileId) {
      const tpl = imported[0]!
      let applied: TargetProfile | null = null
      this.runtime.store.update(cfg => ({
        ...cfg,
        profiles: cfg.profiles.map(p => {
          if (p.id !== payload.targetProfileId) return p
          // Strictly preserve user's local match criteria
          applied = { ...p, promptRules: tpl.promptRules, toolRules: tpl.toolRules }
          return applied
        }),
      }))
      if (!applied) throw new Error(`Target profile not found: ${payload.targetProfileId}`)
      return { ok: true, profiles: [applied] }
    }
    this.runtime.store.update(cfg => ({
      ...cfg,
      profiles: [...cfg.profiles, ...imported],
    }))
    return { ok: true, profiles: imported }
  }

  /**
   * Pure in-memory What-If simulation: replays a historical capture's raw sections/contexts
   * and raw tools against the latest saved profile rules without calling any LLM API.
   */
  async simulateCapture(payload: {
    captureId: string
    profileId?: string
  }): Promise<CapturedRequest & { simulated: true; matchesOriginal: boolean }> {
    const base = this.runtime.captures.list().find(c => c.id === payload?.captureId)
    if (!base) {
      throw new Error(`Capture not found: ${payload?.captureId ?? ''}`)
    }
    const cfg = this.runtime.store.get()
    const profile = payload?.profileId
      ? cfg.profiles.find(p => p.id === payload.profileId) ?? null
      : (cfg.globalBypass ? null : findMatchingProfile(base.identity, cfg.profiles))

    const assembly: DshPromptAssembly = {
      sections: base.blocks
        .filter(b => b.kind === 'section')
        .map(b => ({ name: b.name, order: b.order, text: b.rawText, ...(b.status === 'locked-complete' ? { complete: true } : {}) })),
      contexts: base.blocks
        .filter(b => b.kind === 'context')
        .map(b => ({ name: b.name, order: b.order, text: b.rawText })),
    }

    const { blocks } = processPromptAssembly(
      assembly,
      profile ? profile.promptRules : null,
      new Set(cfg.knownBlocks),
    )

    const disabledSet = new Set(profile?.toolRules.disabledTools ?? [])
    const disableAll = Boolean(profile?.toolRules.disableAllTools)
    const disabledToolNames: string[] = []
    let rawToolTokens = 0
    let finalToolTokens = 0

    const tools = base.tools.map(t => {
      const ptcRoot = t.ptcRoot || t.name === RESERVED_PTC_TOOL_NAME
      const enabled = profile === null
        ? true
        : (!disableAll && !disabledSet.has(t.name))
      rawToolTokens += t.schemaTokens
      if (enabled) finalToolTokens += t.schemaTokens
      else disabledToolNames.push(t.name)
      return { ...t, enabled, ptcRoot }
    })

    if (disabledToolNames.length > 0 && blocks.length > 0) {
      detectOrphanToolReferences(blocks, disabledToolNames)
    }

    let rawPromptTokens = 0
    let finalPromptTokens = 0
    for (const b of blocks) {
      rawPromptTokens += b.rawTokens
      finalPromptTokens += b.finalTokens
    }

    const rawTotalTokens = rawPromptTokens + rawToolTokens
    const finalTotalTokens = finalPromptTokens + finalToolTokens
    const rawSaved = Math.max(0, rawTotalTokens - finalTotalTokens)
    const savedTokens = rawSaved === 0 ? 0 : rawSaved
    const rawPercent = rawTotalTokens > 0 ? Math.round((savedTokens / rawTotalTokens) * 1000) / 10 : 0
    const savedPercent = rawPercent === 0 ? 0 : rawPercent
    const finalTools = tools.filter(t => t.enabled).map(t => t.schema)
    const matchesOriginal = !base.bypassed
      && base.totals.finalTotalTokens === finalTotalTokens
      && base.finalRequestSummary.toolCount === finalTools.length

    return {
      ...base,
      matchedProfileId: profile?.id ?? null,
      matchedProfileName: profile?.name ?? null,
      bypassed: profile === null,
      blocks,
      tools,
      totals: {
        rawPromptTokens,
        finalPromptTokens,
        rawToolTokens,
        finalToolTokens,
        rawTotalTokens,
        finalTotalTokens,
        savedTokens,
        savedPercent,
      },
      finalRequestSummary: {
        ...base.finalRequestSummary,
        toolCount: finalTools.length,
        ...(finalTools.length > 0 ? { tools: finalTools } : {}),
      },
      simulated: true,
      matchesOriginal,
    }
  }

  /**
   * Permanent Profile Workbench view: computes full prompt/tool switches, active vs disabled
   * counts, KPIs, and Final Payload Preview from the profile's persistent baseline snapshot.
   */
  async getProfileWorkbench(payload: { profileId: string }): Promise<ProfileWorkbenchView> {
    const cfg = this.runtime.store.get()
    const profile = cfg.profiles.find(p => p.id === payload?.profileId)
    if (!profile) {
      throw new Error(`Profile not found: ${payload?.profileId ?? ''}`)
    }

    let baseline = this.runtime.baselines.get(profile.id)
    // Auto-backfill baseline for legacy profiles from any matching historical capture
    if (!baseline) {
      const matchingCapture = this.runtime.captures.list().find(c =>
        !c.purpose && (c.matchedProfileId === profile.id || findMatchingProfile(c.identity, [profile])?.id === profile.id),
      )
      if (matchingCapture) {
        baseline = this.runtime.baselines.mergeFromCapture(profile.id, matchingCapture)
      }
    }

    if (!baseline) {
      return {
        profile,
        hasBaseline: false,
        baselineUpdatedAt: null,
        counts: { activePromptCount: 0, disabledPromptCount: 0, activeToolCount: 0, disabledToolCount: 0 },
        totals: {
          rawPromptTokens: 0, finalPromptTokens: 0, rawToolTokens: 0, finalToolTokens: 0,
          rawTotalTokens: 0, finalTotalTokens: 0, savedTokens: 0, savedPercent: 0, rawChars: 0, finalChars: 0,
        },
        blocks: [],
        tools: [],
        preview: {
          disabledPromptNames: [
            ...profile.promptRules.disabledSections,
            ...profile.promptRules.disabledContexts,
            ...(profile.promptRules.disabledInjections ?? []),
          ],
          disabledToolNames: profile.toolRules.disableAllTools ? ['(全部工具)'] : [...profile.toolRules.disabledTools],
          finalSections: [],
          finalContexts: [],
          finalInjections: [],
          finalTools: [],
        },
      }
    }

    const assembly: DshPromptAssembly = {
      sections: baseline.blocks
        .filter(b => b.kind === 'section')
        .map(b => ({ name: b.name, order: b.order, text: b.rawText, ...(b.lockedComplete ? { complete: true } : {}) })),
      contexts: baseline.blocks
        .filter(b => b.kind === 'context')
        .map(b => ({ name: b.name, order: b.order, text: b.rawText })),
    }

    const { blocks: assembledBlocks } = processPromptAssembly(assembly, profile.promptRules, new Set(cfg.knownBlocks))
    const injectionMsgs = baseline.blocks
      .filter(b => b.kind === 'injection')
      .map(b => ({ role: 'user', source: { kind: b.name }, content: b.rawText }))
    const { blocks: injectionBlocks } = processPreStepInjections(injectionMsgs, profile.promptRules, new Set(cfg.knownBlocks))
    const blocks = [...assembledBlocks, ...injectionBlocks]

    const disabledToolSet = new Set(profile.toolRules.disabledTools)
    const disableAll = Boolean(profile.toolRules.disableAllTools)
    const disabledToolNames: string[] = []
    let rawToolTokens = 0
    let finalToolTokens = 0
    let rawToolChars = 0
    let finalToolChars = 0

    const tools = baseline.tools.map(t => {
      const ptcRoot = t.ptcRoot || t.name === RESERVED_PTC_TOOL_NAME
      const enabled = !disableAll && !disabledToolSet.has(t.name)
      rawToolTokens += t.schemaTokens
      rawToolChars += t.schemaChars
      if (enabled) {
        finalToolTokens += t.schemaTokens
        finalToolChars += t.schemaChars
      } else {
        disabledToolNames.push(t.name)
      }
      return { ...t, enabled, ptcRoot }
    })

    if (disabledToolNames.length > 0 && blocks.length > 0) {
      detectOrphanToolReferences(blocks, disabledToolNames)
    }

    let rawPromptTokens = 0
    let finalPromptTokens = 0
    let rawPromptChars = 0
    let finalPromptChars = 0
    let activePromptCount = 0
    let disabledPromptCount = 0
    const disabledPromptNames: string[] = []
    const finalSections: Array<{ name: string; text: string; tokens: number }> = []
    const finalContexts: Array<{ name: string; text: string; tokens: number }> = []
    const finalInjections: Array<{ name: string; text: string; tokens: number }> = []

    for (const b of blocks) {
      rawPromptTokens += b.rawTokens
      finalPromptTokens += b.finalTokens
      rawPromptChars += b.rawChars
      finalPromptChars += b.finalChars
      if (b.status === 'pruned') {
        disabledPromptCount++
        disabledPromptNames.push(b.name)
      } else {
        activePromptCount++
        if (b.kind === 'section') finalSections.push({ name: b.name, text: b.finalText, tokens: b.finalTokens })
        else if (b.kind === 'context') finalContexts.push({ name: b.name, text: b.finalText, tokens: b.finalTokens })
        else finalInjections.push({ name: b.name, text: b.finalText, tokens: b.finalTokens })
      }
    }

    const activeToolCount = tools.filter(t => t.enabled).length
    const disabledToolCount = tools.length - activeToolCount
    const rawTotalTokens = rawPromptTokens + rawToolTokens
    const finalTotalTokens = finalPromptTokens + finalToolTokens
    const rawSaved = Math.max(0, rawTotalTokens - finalTotalTokens)
    const savedTokens = rawSaved === 0 ? 0 : rawSaved
    const rawPercent = rawTotalTokens > 0 ? Math.round((savedTokens / rawTotalTokens) * 1000) / 10 : 0
    const savedPercent = rawPercent === 0 ? 0 : rawPercent

    return {
      profile,
      hasBaseline: true,
      baselineUpdatedAt: baseline.updatedAt,
      counts: { activePromptCount, disabledPromptCount, activeToolCount, disabledToolCount },
      totals: {
        rawPromptTokens,
        finalPromptTokens,
        rawToolTokens,
        finalToolTokens,
        rawTotalTokens,
        finalTotalTokens,
        savedTokens,
        savedPercent,
        rawChars: rawPromptChars + rawToolChars,
        finalChars: finalPromptChars + finalToolChars,
      },
      blocks,
      tools,
      preview: {
        disabledPromptNames,
        disabledToolNames,
        finalSections,
        finalContexts,
        finalInjections,
        finalTools: tools.filter(t => t.enabled).map(t => t.schema),
      },
    }
  }
}

async function loadTypertProtocol(): Promise<any | null> {
  const pkgName = '@deepseek-ai/dsh-typert-protocol'
  try {
    return await import(pkgName)
  } catch {
    try {
      if (process.argv[1]) {
        const req = createRequire(process.argv[1])
        return req(pkgName)
      }
    } catch {
      // Not running inside DSH host (e.g. standalone unit tests)
    }
    return null
  }
}

/**
 * Mount the `promptDiet` TypertRemoteService on the DSH Host Context.
 * Returns a disposer, or null when running outside DSH host.
 */
export async function registerPromptDietRemote(
  ctx: DshHostContext,
  api: PromptDietServiceApi,
  logger: { info: (...a: unknown[]) => void; warn: (...a: unknown[]) => void; error: (...a: unknown[]) => void } = console,
): Promise<(() => void) | null> {
  const typert = await loadTypertProtocol()
  if (!typert || typeof typert.TypertRemoteService !== 'function' || typeof typert.Remote !== 'function') {
    logger.error('[prompt-diet] Failed to resolve @deepseek-ai/dsh-typert-protocol; TypertRemoteService "promptDiet" NOT registered!')
    return null
  }

  const { TypertRemoteService, Remote } = typert

  class PromptDietRemote extends TypertRemoteService {
    constructor(hostCtx: unknown) {
      super(hostCtx, REMOTE_SERVICE_NAME)
    }

    @Remote
    async getState() {
      return api.getState()
    }

    @Remote
    async getCapture(id: string) {
      return api.getCapture(id)
    }

    @Remote
    async clearCaptures() {
      return api.clearCaptures()
    }

    @Remote
    async setBypass(enabled: boolean) {
      return api.setBypass(enabled)
    }

    @Remote
    async bindFromCapture(payload: { captureId: string; name?: string }) {
      return api.bindFromCapture(payload)
    }

    @Remote
    async updateProfile(id: string, patch: Partial<TargetProfile>) {
      return api.updateProfile(id, patch)
    }

    @Remote
    async deleteProfile(id: string) {
      return api.deleteProfile(id)
    }

    @Remote
    async exportProfile(profileId: string) {
      return api.exportProfile(profileId)
    }

    @Remote
    async importRules(payload: { data: SanitizedProfileExport; targetProfileId?: string }) {
      return api.importRules(payload)
    }

    @Remote
    async simulateCapture(payload: { captureId: string; profileId?: string }) {
      return api.simulateCapture(payload)
    }

    @Remote
    async getProfileWorkbench(payload: { profileId: string }) {
      return api.getProfileWorkbench(payload)
    }
  }

  const pluginFn = (ctx as { plugin?: (p: unknown) => { dispose?: () => void } }).plugin
  if (typeof pluginFn === 'function') {
    const fork = pluginFn.call(ctx, PromptDietRemote)
    return () => {
      try {
        fork?.dispose?.()
      } catch {
        // Ignore disposal errors on shutdown
      }
    }
  }

  new PromptDietRemote(ctx)
  return () => {}
}
