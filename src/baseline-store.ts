/**
 * Per-profile persistent baseline snapshot store (~/.dsh/prompt-diet/baselines.json).
 * - Independent of captures.json: clearing captures NEVER clears baselines.
 * - Union-merges new main-conversation captures so disabled blocks (e.g. tools:sdk)
 *   remain visible in the Profile Workbench and can be re-enabled at any time.
 * - Atomic write with text-size cap and corruption backup/fallback.
 */

import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import type {
  CapturedRequest,
  ProfileBaselineBlock,
  ProfileBaselineSnapshot,
  ToolSnapshot,
} from './types.js'

const MAX_BASELINE_TEXT_CHARS = 120_000

function clipText(s: string): string {
  return s.length > MAX_BASELINE_TEXT_CHARS
    ? `${s.slice(0, MAX_BASELINE_TEXT_CHARS)}\n... [truncated ${s.length - MAX_BASELINE_TEXT_CHARS} chars]`
    : s
}

export class BaselineStore {
  private readonly map = new Map<string, ProfileBaselineSnapshot>()
  private readonly logger: { error: (...args: unknown[]) => void }

  constructor(
    public readonly filePath: string,
    logger: { error: (...args: unknown[]) => void } = console,
  ) {
    this.logger = logger
    this.loadFromDisk()
  }

  get(profileId: string): ProfileBaselineSnapshot | null {
    return this.map.get(profileId) ?? null
  }

  delete(profileId: string): void {
    if (this.map.delete(profileId)) {
      this.saveToDisk()
    }
  }

  /**
   * Union-merge a capture's raw blocks & tools into a profile's baseline.
   * Never drops existing blocks/tools that were absent in the new capture
   * (e.g. tools:sdk omitted because tools were disabled).
   */
  mergeFromCapture(profileId: string, capture: CapturedRequest): ProfileBaselineSnapshot {
    const existing = this.map.get(profileId)
    const blockMap = new Map<string, ProfileBaselineBlock>()
    for (const b of existing?.blocks ?? []) {
      if (b.kind === 'injection' && b.name.startsWith('plugin:')) continue
      blockMap.set(`${b.kind}:${b.name}`, b)
    }
    for (const b of capture.blocks) {
      if (b.kind === 'injection' && b.name.startsWith('plugin:')) continue
      blockMap.set(`${b.kind}:${b.name}`, {
        kind: b.kind,
        name: b.name,
        order: b.order,
        rawText: clipText(b.rawText),
        lockedComplete: b.status === 'locked-complete',
      })
    }

    const toolMap = new Map<string, ToolSnapshot>()
    for (const t of existing?.tools ?? []) {
      toolMap.set(t.name, t)
    }
    for (const t of capture.tools) {
      toolMap.set(t.name, {
        name: t.name,
        enabled: true,
        ptcRoot: t.ptcRoot,
        schemaChars: t.schemaChars,
        schemaTokens: t.schemaTokens,
        schema: t.schema,
      })
    }

    const snapshot: ProfileBaselineSnapshot = {
      profileId,
      updatedAt: new Date().toISOString(),
      blocks: [...blockMap.values()].sort((a, b) => a.order - b.order),
      tools: [...toolMap.values()],
    }
    this.map.set(profileId, snapshot)
    this.saveToDisk()
    return snapshot
  }

  private loadFromDisk(): void {
    if (!existsSync(this.filePath)) return
    try {
      const raw = readFileSync(this.filePath, 'utf8')
      const parsed = JSON.parse(raw) as unknown
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        throw new Error('baselines.json root must be a plain object')
      }
      for (const [pid, val] of Object.entries(parsed as Record<string, unknown>)) {
        if (val && typeof val === 'object' && Array.isArray((val as ProfileBaselineSnapshot).blocks)) {
          const snap = val as ProfileBaselineSnapshot
          snap.blocks = snap.blocks.filter(b => !(b.kind === 'injection' && b.name.startsWith('plugin:')))
          this.map.set(pid, snap)
        }
      }
    } catch (err) {
      this.logger.error(`[prompt-diet] Failed to load baselines from ${this.filePath}:`, err)
      try {
        renameSync(this.filePath, `${this.filePath}.corrupt.${Date.now()}.bak`)
      } catch {
        // Ignore backup failure
      }
      this.map.clear()
    }
  }

  private saveToDisk(): void {
    try {
      const dir = dirname(this.filePath)
      mkdirSync(dir, { recursive: true })
      const tmp = `${this.filePath}.${process.pid}.${Date.now()}.tmp`
      const obj: Record<string, ProfileBaselineSnapshot> = {}
      for (const [k, v] of this.map) obj[k] = v
      writeFileSync(tmp, JSON.stringify(obj), 'utf8')
      renameSync(tmp, this.filePath)
    } catch (err) {
      this.logger.error(`[prompt-diet] Failed to persist baselines to ${this.filePath}:`, err)
    }
  }
}
