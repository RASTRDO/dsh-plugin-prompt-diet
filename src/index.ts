/**
 * Cordis plugin entry point for dsh-plugin-prompt-diet (DSH 提示词瘦身器).
 * Zero core source modification — uses official DSH hooks & TypertRemoteService only.
 */

import { BaselineStore } from './baseline-store.js'
import { CaptureBuffer } from './capture-buffer.js'
import { probeRuntimeCapabilities } from './compat.js'
import { ConfigStore, resolveDefaultBaselinesPath, resolveDefaultCapturesPath } from './config-store.js'
import { extractAgentIdentity, findMatchingProfile } from './matcher.js'
import { processPreStepInjections, processPromptAssembly } from './prompt-pruner.js'
import {
  PromptDietServiceApi,
  registerPromptDietRemote,
  REMOTE_UPDATED_EVENT,
} from './remote.js'
import { ToolPruner } from './tool-pruner.js'
import type {
  CompatReport,
  DshAgentLike,
  DshGenerateOptionsLike,
  DshHostContext,
  DshPromptAssembly,
  PromptDietConfig,
  StableTargetIdentity,
  ToolSchemaLike,
} from './types.js'

export const name = 'prompt-diet'
export const inject = ['systemPrompt', 'tools', 'llm']

export interface PromptDietRuntime {
  readonly compat: CompatReport
  readonly store: ConfigStore
  readonly captures: CaptureBuffer
  readonly baselines: BaselineStore
  readonly toolPruner: ToolPruner
  readonly api: PromptDietServiceApi
  readonly remoteReady: Promise<boolean>
  notifyUpdated(reason: string): void
  reapplyAllAgents(): void
  dispose(): void
}

export interface ApplyOptions {
  configPath?: string
  dshVersionOverride?: string | null
  /** Register TypertRemoteService automatically (default true). */
  registerRemote?: boolean
}

/**
 * Cordis plugin `apply(ctx)` entry point.
 * Returns a PromptDietRuntime handle.
 */
export function apply(ctx: DshHostContext, options: ApplyOptions = {}): PromptDietRuntime {
  const logger = ctx.logger?.('prompt-diet') ?? console
  const compat = probeRuntimeCapabilities(ctx, options.dshVersionOverride)
  const store = new ConfigStore(options.configPath)
  const initialCfg = store.get()
  const capturesPath = initialCfg.persistCaptures
    ? resolveDefaultCapturesPath(options.configPath)
    : null
  const captures = new CaptureBuffer(initialCfg.captureLimit, capturesPath, logger)
  const baselines = new BaselineStore(resolveDefaultBaselinesPath(options.configPath), logger)
  const toolPruner = new ToolPruner()

  const liveAgents = new Map<string, DshAgentLike>()
  const agentIdentities = new Map<string, StableTargetIdentity>()
  const sessionPresetCache = new Map<string, string>()
  const cleanups: Array<() => void> = []

  const resolvePresetForSession = (session: DshAgentLike['session']): string | null | undefined => {
    const cached = sessionPresetCache.get(session.id)
    if (cached) return cached
    return ctx.agentPresets?.presetForSession?.(session)
  }

  if (compat.status === 'incompatible') {
    logger.warn(`[prompt-diet] ${compat.summary}`)
  } else {
    logger.info(`[prompt-diet] ${compat.summary}`)
  }

  const notifyUpdated = (reason: string): void => {
    try {
      const emit = (ctx as { emit?: (event: string, ...args: unknown[]) => void }).emit
      if (typeof emit === 'function') {
        emit.call(ctx, REMOTE_UPDATED_EVENT, { reason, timestamp: Date.now() })
      }
    } catch {
      // Ignore event emission errors
    }
  }

  const isBypassed = (cfg: PromptDietConfig): { bypassed: boolean; reason?: string } => {
    if (compat.forcedBypass) return { bypassed: true, reason: 'compat-incompatible-circuit-breaker' }
    if (cfg.globalBypass) return { bypassed: true, reason: 'global-bypass' }
    return { bypassed: false }
  }

  const syncAgentTools = (
    agent: DshAgentLike,
    modelSelection?: { provider?: string; model?: string },
  ): void => {
    const identity = extractAgentIdentity(agent, modelSelection, resolvePresetForSession)
    agentIdentities.set(agent.id, identity)

    const cfg = store.get()
    if (isBypassed(cfg).bypassed) {
      toolPruner.releaseAgent(agent.id)
      return
    }

    const matched = findMatchingProfile(identity, cfg.profiles)
    toolPruner.applyToAgent(agent, matched ? matched.toolRules : null)
  }

  const reapplyAllAgents = (): void => {
    const cfg = store.get()
    captures.setCapacity(cfg.captureLimit)
    for (const agent of liveAgents.values()) {
      syncAgentTools(agent)
    }
    notifyUpdated('config-changed')
  }

  cleanups.push(store.onChange(() => reapplyAllAgents()))

  if (typeof ctx.on === 'function' && !compat.forcedBypass) {
    const handlePreStep = async (
      payload: { agent?: DshAgentLike; modelSelection?: { provider?: string; model?: string } },
      next: () => Promise<{ kind: string; messages?: unknown[]; [k: string]: unknown }>,
    ) => {
      if (payload?.agent) {
        syncAgentTools(payload.agent, payload.modelSelection)
      }
      const decision = await next()
      if (!decision || decision.kind !== 'enter' || !Array.isArray(decision.messages)) {
        return decision
      }

      const agent = payload?.agent
      const sessionId = agent?.id
      const identity = agent
        ? extractAgentIdentity(agent, payload?.modelSelection, resolvePresetForSession)
        : { origin: 'main' as const }

      const cfg = store.get()
      const bypassState = isBypassed(cfg)
      const matched = bypassState.bypassed ? null : findMatchingProfile(identity, cfg.profiles)
      const { keptMessages, blocks, discoveredBlockNames } = processPreStepInjections(
        decision.messages,
        matched ? matched.promptRules : null,
        new Set(cfg.knownBlocks),
      )

      if (discoveredBlockNames.length > 0) {
        store.update(cur => ({
          ...cur,
          knownBlocks: [...new Set([...cur.knownBlocks, ...discoveredBlockNames])],
        }))
      }
      if (sessionId && blocks.length > 0) {
        captures.appendDraftBlocks(sessionId, blocks)
      }

      return { ...decision, messages: keptMessages }
    }

    // 1. Agent lifecycle hooks
    const offCreated = ctx.on('agent/created', (payload: { agent: DshAgentLike }) => {
      if (!payload?.agent) return
      liveAgents.set(payload.agent.id, payload.agent)
      syncAgentTools(payload.agent)
      // Register on agent.ctx with { prepend: true } AFTER all boot-time plugins
      // (including dsh-time-context which also uses { prepend: true }) have loaded,
      // guaranteeing outermost interception of skill-catalog and time-context.
      const agentOn = (payload.agent.ctx as { on?: DshHostContext['on'] })?.on
      if (typeof agentOn === 'function') {
        agentOn.call(payload.agent.ctx, 'agent/pre-step', handlePreStep, { prepend: true })
      }
    })
    if (typeof offCreated === 'function') cleanups.push(offCreated)

    const offDisposed = ctx.on('agent/disposed', (payload: { agent: DshAgentLike }) => {
      if (!payload?.agent) return
      const id = payload.agent.id
      liveAgents.delete(id)
      agentIdentities.delete(id)
      toolPruner.releaseAgent(id)
      captures.clearDraft(id)
    })
    if (typeof offDisposed === 'function') cleanups.push(offDisposed)

    // Re-sync tools when preset changes on a live session
    const offPreset = ctx.on('agent-preset/selected', (sessionId: string, agentPreset?: string) => {
      if (typeof agentPreset === 'string' && agentPreset.length > 0) {
        sessionPresetCache.set(sessionId, agentPreset)
      }
      const agent = liveAgents.get(sessionId)
      if (agent) syncAgentTools(agent)
    })
    if (typeof offPreset === 'function') cleanups.push(offPreset)

    // Fallback root pre-step listener for minimal test hosts without agent.ctx.on
    const offPreStepRoot = ctx.on('agent/pre-step', handlePreStep, { prepend: true })
    if (typeof offPreStepRoot === 'function') cleanups.push(offPreStepRoot)

    // 2. System prompt assembly waterfall (outermost via prepend: true)
    const offAssemble = ctx.on(
      'system-prompt/assemble',
      async (
        assembly: DshPromptAssembly,
        context: {
          session?: { id: string }
          agent?: DshAgentLike
          modelSelection?: { provider?: string; model?: string }
        },
        next: () => Promise<DshPromptAssembly>,
      ) => {
        const result = await next()
        const sessionId = context?.session?.id ?? context?.agent?.id
        const agent = context?.agent ?? (sessionId ? liveAgents.get(sessionId) : undefined)
        const identity = agent
          ? extractAgentIdentity(agent, context?.modelSelection, resolvePresetForSession)
          : {
              origin: 'main' as const,
              ...(context?.modelSelection?.provider ? { provider: context.modelSelection.provider } : {}),
              ...(context?.modelSelection?.model ? { model: context.modelSelection.model } : {}),
            }

        const cfg = store.get()
        const bypassState = isBypassed(cfg)
        const matched = bypassState.bypassed ? null : findMatchingProfile(identity, cfg.profiles)
        const knownSet = new Set(cfg.knownBlocks)

        const { blocks, discoveredBlockNames } = processPromptAssembly(
          result,
          matched ? matched.promptRules : null,
          knownSet,
        )

        if (discoveredBlockNames.length > 0) {
          store.update(cur => ({
            ...cur,
            knownBlocks: [...new Set([...cur.knownBlocks, ...discoveredBlockNames])],
          }))
        }

        let allAvailableTools: ToolSchemaLike[] = []
        try {
          allAvailableTools = ctx.tools?.getAll?.() ?? []
        } catch {
          allAvailableTools = []
        }

        if (sessionId) {
          captures.setDraft({
            sessionId,
            identity,
            matchedProfileId: matched?.id ?? null,
            matchedProfileName: matched?.name ?? null,
            bypassed: bypassState.bypassed || matched === null,
            ...(bypassState.reason ? { bypassReason: bypassState.reason } : {}),
            blocks,
            allAvailableTools,
          })
        }

        return result
      },
      { prepend: true },
    )
    if (typeof offAssemble === 'function') cleanups.push(offAssemble)

    // 3. Final LLM stream capture & safety gate (intercepts hard-coded post-pre-step injections
    //    such as required:true runtime-context re-appended by dsh-agent-loop/src/agent.ts:457-459)
    const filteredStreamRequests = new WeakSet<object>()
    const offStream = ctx.on(
      'llm/stream',
      function (this: { stream?: (opts: DshGenerateOptionsLike) => AsyncIterable<unknown> }, options: DshGenerateOptionsLike, next: () => AsyncIterable<unknown>) {
        if (filteredStreamRequests.has(options)) {
          return next()
        }
        const fallbackIdentity = options.sessionId ? agentIdentities.get(options.sessionId) : undefined
        const cfg = store.get()
        const bypassState = isBypassed(cfg)
        const matched = (!bypassState.bypassed && fallbackIdentity)
          ? findMatchingProfile(fallbackIdentity, cfg.profiles)
          : null

        const recordCommit = (finalOpts: DshGenerateOptionsLike) => {
          const committed = captures.commitStream(finalOpts, fallbackIdentity)
          if (!committed.purpose) {
            const mp = committed.matchedProfileId
              ? store.get().profiles.find(p => p.id === committed.matchedProfileId)
              : findMatchingProfile(committed.identity, store.get().profiles)
            if (mp) baselines.mergeFromCapture(mp.id, committed)
          }
          notifyUpdated('capture-committed')
        }

        if (matched && typeof this?.stream === 'function') {
          let changed = false
          let nextMessages = options.messages
          if (Array.isArray(options.messages)) {
            const { keptMessages } = processPreStepInjections(
              options.messages,
              matched.promptRules,
              new Set(cfg.knownBlocks),
            )
            if (keptMessages.length !== options.messages.length) {
              nextMessages = keptMessages
              changed = true
            }
          }

          let nextTools = options.tools
          if (Array.isArray(options.tools) && options.tools.length > 0) {
            if (matched.toolRules.disableAllTools) {
              nextTools = undefined
              changed = true
            } else if (matched.toolRules.disabledTools.length > 0) {
              const disabledSet = new Set(matched.toolRules.disabledTools)
              const filteredTools = options.tools.filter(t => !disabledSet.has(t.name))
              if (filteredTools.length !== options.tools.length) {
                nextTools = filteredTools.length > 0 ? filteredTools : undefined
                changed = true
              }
            }
          }

          if (changed) {
            const cleanedOptions: DshGenerateOptionsLike = {
              ...options,
              ...(nextMessages !== undefined ? { messages: nextMessages } : {}),
            }
            if (nextTools === undefined) {
              delete cleanedOptions.tools
            } else {
              cleanedOptions.tools = nextTools
            }
            filteredStreamRequests.add(cleanedOptions)
            recordCommit(cleanedOptions)
            return this.stream(cleanedOptions)
          }
        }

        recordCommit(options)
        return next()
      },
    )
    if (typeof offStream === 'function') cleanups.push(offStream)
  }

  let disposed = false
  let remoteDispose: (() => void) | null = null

  const runtime: PromptDietRuntime = {
    compat,
    store,
    captures,
    baselines,
    toolPruner,
    api: null as unknown as PromptDietServiceApi,
    remoteReady: Promise.resolve(false),
    notifyUpdated,
    reapplyAllAgents,
    dispose() {
      disposed = true
      toolPruner.releaseAll()
      if (remoteDispose) {
        try {
          remoteDispose()
        } catch {
          // Ignore
        }
        remoteDispose = null
      }
      for (const fn of cleanups.splice(0)) {
        try {
          fn()
        } catch {
          // Ignore cleanup errors on shutdown.
        }
      }
      liveAgents.clear()
      agentIdentities.clear()
    },
  }

  const api = new PromptDietServiceApi(runtime)
  ;(runtime as { api: PromptDietServiceApi }).api = api

  if (options.registerRemote !== false) {
    const ready = registerPromptDietRemote(ctx, api, logger)
      .then(disposeFn => {
        if (disposed) {
          disposeFn?.()
          return false
        }
        remoteDispose = disposeFn
        if (disposeFn) {
          logger.info('[prompt-diet] Native TypertRemoteService "promptDiet" registered.')
        }
        return Boolean(disposeFn)
      })
      .catch(err => {
        logger.warn(`[prompt-diet] Remote service registration skipped: ${err instanceof Error ? err.message : String(err)}`)
        return false
      })
    ;(runtime as { remoteReady: Promise<boolean> }).remoteReady = ready
  }

  if (typeof ctx.effect === 'function') {
    ctx.effect(() => () => runtime.dispose())
  }

  return runtime
}

export * from './types.js'
export * from './compat.js'
export * from './token-estimator.js'
export * from './config-store.js'
export * from './matcher.js'
export * from './prompt-pruner.js'
export * from './tool-pruner.js'
export * from './capture-buffer.js'
export * from './baseline-store.js'
export * from './glossary.js'
export * from './remote.js'
