window.__ModuleLoader__.load({
  id: 'dsh-plugin-prompt-diet',
  factory: (require) => {
    var module = { exports: {} };
    var exports = module.exports;
    Object.defineProperty(exports, Symbol.toStringTag, { value: 'Module' });

    const ReactMod = require('react');
    const React = ReactMod && ReactMod.default ? ReactMod.default : ReactMod;
    const h = React.createElement;
    const { Component, useState, useEffect, useCallback, useRef } = React;

    const PANEL_ID = 'prompt-diet';
    const AUTHOR_ATTRIBUTION = '作者本人不参与任何代码开发，仅提供创思与作为 Ctrl+C + Ctrl+V';
    const SAVE_TOAST = '规则已实时保存生效；当前进行中会话将以增量方式更新，新建或定时轮转新会话后将从首轮彻底 0 残留生效。';

    const CSS = `
      .pd-root {
        display: flex; flex-direction: column; flex: 1 1 auto;
        height: 100%; min-height: 100%; width: 100%; min-width: 0;
        color: var(--text-primary, #e2e8f0);
        background: var(--bg-primary, #0f172a);
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "PingFang SC", "Microsoft YaHei", sans-serif;
        font-size: 13px; overflow: hidden; box-sizing: border-box;
      }
      .pd-root * { box-sizing: border-box; }
      .pd-header {
        display: flex; align-items: center; justify-content: space-between; gap: 10px;
        padding: 12px 18px; border-bottom: 1px solid var(--border-color, rgba(148,163,184,0.2));
        flex-wrap: wrap; flex-shrink: 0;
      }
      .pd-title { display: flex; align-items: center; gap: 8px; font-weight: 700; font-size: 15px; }
      .pd-row { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
      .pd-code-id {
        font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
        font-size: 11px; color: var(--text-secondary, #94a3b8);
        background: rgba(148,163,184,0.12); padding: 1px 6px; border-radius: 5px;
      }
      .pd-badge {
        display: inline-flex; align-items: center; padding: 2px 8px; border-radius: 999px;
        font-size: 11px; font-weight: 600;
      }
      .pd-badge-green { background: rgba(34,197,94,0.16); color: #22c55e; }
      .pd-badge-yellow { background: rgba(234,179,8,0.16); color: #eab308; }
      .pd-badge-orange { background: rgba(249,115,22,0.16); color: #fb923c; }
      .pd-badge-red { background: rgba(239,68,68,0.16); color: #ef4444; }
      .pd-badge-blue { background: rgba(56,189,248,0.16); color: #38bdf8; }
      .pd-badge-purple { background: rgba(168,85,247,0.18); color: #a855f7; }
      .pd-badge-gray { background: rgba(148,163,184,0.16); color: var(--text-secondary, #94a3b8); }
      .pd-btn {
        padding: 5px 10px; border-radius: 7px; font-size: 12px; font-weight: 600;
        cursor: pointer; border: 1px solid var(--border-color, rgba(148,163,184,0.28));
        background: var(--bg-secondary, rgba(148,163,184,0.1));
        color: var(--text-primary, inherit);
      }
      .pd-btn:hover { border-color: #38bdf8; }
      .pd-btn:disabled { opacity: 0.45; cursor: not-allowed; }
      .pd-btn-primary { background: #0284c7; color: #fff; border-color: transparent; }
      .pd-btn-danger { background: rgba(239,68,68,0.16); color: #ef4444; border-color: transparent; }
      .pd-btn-warn { background: rgba(234,179,8,0.18); color: #eab308; border-color: transparent; }
      .pd-pill {
        padding: 4px 10px; border-radius: 999px; font-size: 12px; font-weight: 600; cursor: pointer;
        border: 1px solid var(--border-color, rgba(148,163,184,0.25));
        background: transparent; color: var(--text-secondary, #94a3b8);
      }
      .pd-pill.active { background: rgba(56,189,248,0.16); color: #38bdf8; border-color: #38bdf8; }
      .pd-body { display: grid; grid-template-columns: 280px 1fr; flex: 1; min-height: 0; overflow: hidden; }
      .pd-side {
        border-right: 1px solid var(--border-color, rgba(148,163,184,0.2));
        display: flex; flex-direction: column; overflow: hidden;
      }
      .pd-side-head {
        padding: 10px 12px; border-bottom: 1px solid var(--border-color, rgba(148,163,184,0.18));
        display: flex; justify-content: space-between; align-items: center; font-weight: 600;
      }
      .pd-list { overflow-y: auto; flex: 1; padding: 8px; display: flex; flex-direction: column; gap: 6px; }
      .pd-item {
        padding: 9px 10px; border-radius: 8px; cursor: pointer;
        border: 1px solid var(--border-color, rgba(148,163,184,0.2));
        background: var(--bg-secondary, rgba(148,163,184,0.06));
        overflow-wrap: anywhere; word-break: break-all;
      }
      .pd-item.active { border-color: #38bdf8; background: rgba(56,189,248,0.12); }
      .pd-muted { font-size: 11px; color: var(--text-secondary, #94a3b8); }
      .pd-desc { font-size: 12px; color: var(--text-secondary, #cbd5e1); line-height: 1.45; }
      .pd-main { padding: 16px 20px; overflow-y: auto; display: flex; flex-direction: column; gap: 14px; }
      .pd-kpis { display: grid; grid-template-columns: repeat(4, minmax(120px, 1fr)); gap: 10px; }
      .pd-kpi {
        padding: 12px 14px; border-radius: 10px;
        border: 1px solid var(--border-color, rgba(148,163,184,0.2));
        background: var(--bg-secondary, rgba(148,163,184,0.06));
      }
      .pd-kpi-val { font-size: 22px; font-weight: 800; margin: 4px 0; }
      .pd-kpi-saved { color: #22c55e; }
      .pd-banner {
        padding: 11px 14px; border-radius: 10px; border: 1px solid #38bdf8;
        background: rgba(56,189,248,0.1); display: flex; justify-content: space-between;
        align-items: center; gap: 10px; flex-wrap: wrap;
      }
      .pd-success-card {
        padding: 16px 18px; border-radius: 10px; border: 1px solid #22c55e;
        background: rgba(34,197,94,0.12); color: #86efac;
        font-size: 14px; font-weight: 600; text-align: center;
      }
      .pd-error-box {
        padding: 12px 14px; border-radius: 10px; border: 1px solid #ef4444;
        background: rgba(239,68,68,0.12); color: #fca5a5;
        display: flex; flex-direction: column; gap: 6px;
      }
      .pd-tabs { display: flex; gap: 8px; border-bottom: 1px solid var(--border-color, rgba(148,163,184,0.2)); padding-bottom: 8px; align-items: center; flex-wrap: wrap; }
      .pd-tab { background: transparent; border: 1px solid transparent; padding: 5px 10px; border-radius: 7px; cursor: pointer; color: var(--text-secondary, #94a3b8); font-weight: 600; font-size: 12px; }
      .pd-tab.active { background: rgba(56,189,248,0.14); color: #38bdf8; border-color: #38bdf8; }
      .pd-card {
        padding: 12px 14px; border-radius: 10px;
        border: 1px solid var(--border-color, rgba(148,163,184,0.2));
        background: var(--bg-secondary, rgba(148,163,184,0.05));
        display: flex; flex-direction: column; gap: 7px;
      }
      .pd-msg-user { border-left: 3px solid #22c55e; background: rgba(34,197,94,0.08); }
      .pd-msg-sys { border-left: 3px solid #38bdf8; background: rgba(56,189,248,0.07); }
      .pd-msg-inj { border-left: 3px solid #eab308; background: rgba(234,179,8,0.08); }
      .pd-bar { height: 5px; border-radius: 99px; background: rgba(148,163,184,0.2); overflow: hidden; }
      .pd-bar-fill { height: 100%; background: #38bdf8; }
      .pd-bar-fill.pruned { background: #64748b; opacity: 0.4; }
      .pd-pre {
        margin: 0; padding: 10px 12px; border-radius: 8px; font-size: 12px; line-height: 1.5;
        font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
        background: rgba(0,0,0,0.24); white-space: pre-wrap; word-break: break-word;
        max-height: 300px; overflow: auto;
      }
      .pd-prose {
        margin: 0; padding: 10px 12px; border-radius: 8px; font-size: 12.5px; line-height: 1.55;
        background: rgba(0,0,0,0.18); white-space: pre-wrap; word-break: break-word;
        max-height: 280px; overflow: auto;
      }
      .pd-input {
        padding: 5px 8px; border-radius: 6px; font-size: 12px;
        border: 1px solid var(--border-color, rgba(148,163,184,0.28));
        background: var(--bg-primary, rgba(0,0,0,0.2)); color: inherit;
      }
      .pd-modal-bg {
        position: fixed; inset: 0; background: rgba(0,0,0,0.6); z-index: 9990;
        display: flex; align-items: center; justify-content: center; padding: 20px;
      }
      .pd-modal {
        width: 100%; max-width: 640px; max-height: 85vh; overflow-y: auto;
        background: var(--bg-primary, #1e293b); border: 1px solid var(--border-color, #334155);
        border-radius: 12px; padding: 18px 20px; display: flex; flex-direction: column; gap: 12px;
        box-shadow: 0 16px 40px rgba(0,0,0,0.5);
      }
      .pd-toast {
        position: fixed; right: 20px; bottom: 48px; max-width: 420px; z-index: 9999;
        padding: 9px 14px; border-radius: 8px; border: 1px solid #38bdf8;
        background: var(--bg-primary, #1e293b); color: var(--text-primary, #f1f5f9);
        box-shadow: 0 8px 24px rgba(0,0,0,0.35); font-size: 12px;
      }
      .pd-footer {
        padding: 8px 16px; text-align: center; font-size: 11px;
        color: var(--text-secondary, #94a3b8);
        border-top: 1px solid var(--border-color, rgba(148,163,184,0.2));
        flex-shrink: 0;
      }
    `;

    let activeRemote = null;
    let activeSubscribe = null;

    function DietIcon() {
      return h('svg', {
        width: 16, height: 16, viewBox: '0 0 24 24', fill: 'none',
        stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round',
      },
        h('polygon', { points: '22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3' })
      );
    }

    function extractMsgText(msg) {
      if (!msg || typeof msg !== 'object') return '';
      if (typeof msg.content === 'string') return msg.content;
      if (Array.isArray(msg.content)) {
        return msg.content.map(p => (p && typeof p.text === 'string' ? p.text : '')).filter(Boolean).join('\n');
      }
      return '';
    }

    function copyText(text, onDone) {
      try {
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(text).then(() => onDone && onDone('已复制到剪贴板'));
          return;
        }
      } catch (_) {}
      if (onDone) onDone('当前环境不支持剪贴板自动复制');
    }

    class PromptDietErrorBoundary extends Component {
      constructor(props) {
        super(props);
        this.state = { error: null };
      }
      static getDerivedStateFromError(error) {
        return { error };
      }
      render() {
        if (this.state.error) {
          const err = this.state.error;
          const headline = (err && err.name ? err.name : 'Error') + ': ' + (err && err.message ? err.message : String(err));
          const fullText = headline + '\n\n' + String(err && err.stack ? err.stack : '');
          return h('div', { className: 'pd-root' },
            h('style', null, CSS),
            h('div', { className: 'pd-main' },
              h('div', { className: 'pd-error-box' },
                h('strong', null, '提示词瘦身器面板渲染异常（已由 ErrorBoundary 拦截）'),
                h('div', { style: { fontWeight: 700, color: '#fecaca', wordBreak: 'break-word' } }, headline),
                h('pre', { className: 'pd-pre' }, String(err && (err.stack || err.message || err))),
                h('div', { className: 'pd-row' },
                  h('button', { className: 'pd-btn pd-btn-primary', onClick: () => this.setState({ error: null }) }, '重试渲染'),
                  h('button', { className: 'pd-btn', onClick: () => copyText(fullText) }, '复制错误信息')
                )
              )
            ),
            h('div', { className: 'pd-footer' }, AUTHOR_ATTRIBUTION)
          );
        }
        return this.props.children;
      }
    }

    function PromptDietPageInner(props) {
      const remote = (props && props.remote) || activeRemote;
      const subscribe = (props && props.subscribe) || activeSubscribe;

      const [state, setState] = useState(null);
      const [loading, setLoading] = useState(true);
      const [rpcError, setRpcError] = useState('');
      const [viewMode, setViewMode] = useState('capture'); // 'profile' | 'capture'
      const [selectedCaptureId, setSelectedCaptureId] = useState(null);
      const [selectedProfileId, setSelectedProfileId] = useState(null);
      const [capture, setCapture] = useState(null);
      const [workbench, setWorkbench] = useState(null);
      const [showAux, setShowAux] = useState(false);
      const [tab, setTab] = useState('prompt'); // 'prompt' | 'tools' | 'preview'
      const [previewFormat, setPreviewFormat] = useState('visual'); // 'visual' | 'json'
      const [captureFormat, setCaptureFormat] = useState('visual'); // 'visual' | 'json'
      const [promptFilter, setPromptFilter] = useState('all');
      const [toolFilter, setToolFilter] = useState('all');
      const [sortMode, setSortMode] = useState('tokens');
      const [toast, setToast] = useState('');
      const [excInputs, setExcInputs] = useState({});
      const [modal, setModal] = useState(null); // { kind: 'export' | 'import', fileName?, data?, rawText? }

      const viewModeRef = useRef('capture');
      const selectedCaptureIdRef = useRef(null);
      const selectedProfileIdRef = useRef(null);
      const fileRef = useRef(null);
      const toastTimer = useRef(null);

      const showToast = useCallback((msg) => {
        setToast(msg);
        clearTimeout(toastTimer.current);
        toastTimer.current = setTimeout(() => setToast(''), 4200);
      }, []);

      const glossary = (state && state.glossary) || {};
      const metaOf = useCallback((name, fallbackText) => {
        if (glossary[name]) return glossary[name];
        const firstLine = typeof fallbackText === 'string'
          ? fallbackText.split(/\r?\n/).map(l => l.trim()).find(l => l.length > 0 && !l.startsWith('<') && !l.startsWith('#'))
          : '';
        const desc = firstLine ? (firstLine.length > 72 ? firstLine.slice(0, 72) + '...' : firstLine) : '来自第三方插件或自定义配置的扩展内容，可按需开关。';
        return { title: name, description: desc, advice: 'optional', isCustom: true };
      }, [glossary]);

      const renderAdviceBadge = (advice) => {
        if (advice === 'cut') return h('span', { className: 'pd-badge pd-badge-orange' }, '纯聊建议关闭');
        if (advice === 'keep') return h('span', { className: 'pd-badge pd-badge-green' }, '聊天建议保留');
        if (advice === 'caution') return h('span', { className: 'pd-badge pd-badge-purple' }, '编程场景核心');
        return h('span', { className: 'pd-badge pd-badge-gray' }, '按需开启');
      };

      const loadWorkbench = useCallback(async (profileId) => {
        if (!profileId || !remote) { setWorkbench(null); return; }
        const wb = await remote.getProfileWorkbench({ profileId });
        setWorkbench(wb);
      }, [remote]);

      const loadCapture = useCallback(async (captureId) => {
        if (!captureId || !remote) { setCapture(null); return; }
        const detail = await remote.getCapture(captureId);
        setCapture(detail);
      }, [remote]);

      const refresh = useCallback(async () => {
        if (!remote) {
          setLoading(false);
          setRpcError('未检测到 Host RPC 连接对象 (remote)，请重启桌面端 DSH 后重试。');
          return;
        }
        try {
          setRpcError('');
          const st = await remote.getState();
          setState(st);
          const caps = (st && st.captures) || [];
          const profiles = (st && st.profiles) || [];

          if (viewModeRef.current === 'profile') {
            const keepPid = selectedProfileIdRef.current;
            const validPid = keepPid && profiles.some(p => p.id === keepPid)
              ? keepPid
              : (profiles[0] ? profiles[0].id : null);
            selectedProfileIdRef.current = validPid;
            setSelectedProfileId(validPid);
            if (validPid) {
              await loadWorkbench(validPid);
            } else {
              viewModeRef.current = 'capture';
              setViewMode('capture');
              setWorkbench(null);
            }
          }

          if (viewModeRef.current === 'capture') {
            const keepCid = selectedCaptureIdRef.current;
            let targetCid = null;
            if (keepCid && caps.some(c => c.id === keepCid)) {
              targetCid = keepCid;
            } else {
              const firstPrimary = caps.find(c => !c.purpose);
              targetCid = firstPrimary ? firstPrimary.id : (caps[0] ? caps[0].id : null);
            }
            selectedCaptureIdRef.current = targetCid;
            setSelectedCaptureId(targetCid);
            if (targetCid) {
              await loadCapture(targetCid);
            } else if (profiles.length > 0) {
              viewModeRef.current = 'profile';
              setViewMode('profile');
              selectedProfileIdRef.current = profiles[0].id;
              setSelectedProfileId(profiles[0].id);
              await loadWorkbench(profiles[0].id);
            } else {
              setCapture(null);
            }
          }
        } catch (err) {
          const msg = err && err.message ? err.message : String(err);
          setRpcError('连接提示词瘦身器后端 RPC 失败：' + msg);
        } finally {
          setLoading(false);
        }
      }, [remote, loadWorkbench, loadCapture]);

      useEffect(() => {
        refresh();
        let unsub = null;
        if (typeof subscribe === 'function') {
          try {
            const maybeUnsub = subscribe(() => { refresh(); });
            if (typeof maybeUnsub === 'function') unsub = maybeUnsub;
          } catch (_) {}
        }
        const timer = setInterval(() => { refresh(); }, 3000);
        return () => {
          clearInterval(timer);
          if (typeof unsub === 'function') { try { unsub(); } catch (_) {} }
        };
      }, [refresh, subscribe]);

      const openProfileWorkbench = async (profileId) => {
        viewModeRef.current = 'profile';
        selectedProfileIdRef.current = profileId;
        setViewMode('profile');
        setSelectedProfileId(profileId);
        setTab('prompt');
        try { await loadWorkbench(profileId); } catch (err) { showToast('加载目标工作台失败：' + (err.message || err)); }
      };

      const openCaptureView = async (captureId) => {
        viewModeRef.current = 'capture';
        selectedCaptureIdRef.current = captureId;
        setViewMode('capture');
        setSelectedCaptureId(captureId);
        try { await loadCapture(captureId); } catch (err) { showToast('加载抓包详情失败：' + (err.message || err)); }
      };

      const saveProfile = async (updated) => {
        await remote.updateProfile(updated.id, updated);
        showToast(SAVE_TOAST);
        await refresh();
      };

      const openExportModal = async () => {
        const profiles = (state && state.profiles) || [];
        const pid = selectedProfileIdRef.current || (profiles[0] && profiles[0].id);
        if (!pid) { showToast('请先绑定至少一个目标规则后再导出。'); return; }
        const res = await remote.exportProfile(pid);
        setModal({ kind: 'export', fileName: res.fileName, data: res.data, rawText: JSON.stringify(res.data, null, 2) });
      };

      const renderSchemeSummary = (exportData) => {
        const list = (exportData && Array.isArray(exportData.profiles)) ? exportData.profiles : [];
        if (list.length === 0) return h('div', { className: 'pd-muted' }, '未识别到有效规则方案。');
        return list.map((p, idx) => {
          const disPrompts = [...(p.promptRules.disabledSections || []), ...(p.promptRules.disabledContexts || [])];
          const disInj = p.promptRules.disabledInjections || [];
          const prot = p.promptRules.protectedNames || [];
          return h('div', { key: idx, className: 'pd-card' },
            h('strong', null, '方案名称：' + p.name),
            h('div', { className: 'pd-desc' }, '🔒 工具策略：' + (p.toolRules.disableAllTools ? '一键关闭全部工具（纯聊天瘦身模式）' : ('单独关闭 ' + (p.toolRules.disabledTools || []).length + ' 个工具'))),
            h('div', { className: 'pd-desc' }, '✂️ 将剔除 ' + disPrompts.length + ' 项提示词与动态上下文：'),
            h('div', { className: 'pd-row' },
              disPrompts.length === 0
                ? h('span', { className: 'pd-muted' }, '无')
                : disPrompts.map(n => h('span', { key: n, className: 'pd-badge pd-badge-red', title: n }, metaOf(n).title))
            ),
            h('div', { className: 'pd-desc' }, '💉 将剔除 ' + disInj.length + ' 项框架上下文注入：'),
            h('div', { className: 'pd-row' },
              disInj.length === 0
                ? h('span', { className: 'pd-muted' }, '无')
                : disInj.map(n => h('span', { key: n, className: 'pd-badge pd-badge-yellow', title: n }, metaOf(n).title))
            ),
            prot.length > 0 && h('div', { className: 'pd-desc' }, '🛡️ 受保护项：' + prot.map(n => metaOf(n).title).join('、'))
          );
        });
      };

      const compat = state ? state.compat : null;
      const compatClass = !compat ? 'pd-badge-gray'
        : compat.status === 'verified' ? 'pd-badge-green'
        : compat.status === 'compatible-untested' ? 'pd-badge-yellow' : 'pd-badge-red';
      const compatText = !compat ? (loading ? '连接后端中...' : '未连接')
        : compat.status === 'verified' ? ('DSH ' + (compat.dshVersion || '') + ' · 已验证兼容')
        : compat.status === 'compatible-untested' ? ('DSH ' + (compat.dshVersion || 'unknown') + ' · 新版能力通过')
        : ('DSH ' + (compat.dshVersion || 'unknown') + ' · 不兼容已熔断');

      const allCaptures = (state && state.captures) || [];
      const visibleCaptures = showAux ? allCaptures : allCaptures.filter(c => !c.purpose);
      const profiles = (state && state.profiles) || [];

      const renderWorkbenchMain = () => {
        if (!workbench) {
          return h('div', { className: 'pd-muted', style: { textAlign: 'center', padding: 48 } }, '正在加载目标工作台...');
        }
        const p = workbench.profile;
        const t = workbench.totals;
        const cnt = workbench.counts;

        if (!workbench.hasBaseline) {
          return h('div', { className: 'pd-card', style: { gap: 12 } },
            h('div', { className: 'pd-row', style: { justifyContent: 'space-between' } },
              h('strong', { style: { fontSize: 15, overflowWrap: 'anywhere' } }, '目标主控制台：' + p.name),
              h('span', { className: 'pd-badge ' + (p.enabled ? 'pd-badge-green' : 'pd-badge-gray') }, p.enabled ? '已启用' : '已停用')
            ),
            h('div', { className: 'pd-desc' }, '在 DSH 中向该目标发 1 句对话后，将永久锁定其全部提示词与工具开关清单（此后清空抓包也不会丢失）。'),
            h('div', { className: 'pd-row' },
              h('button', {
                className: 'pd-btn ' + (p.toolRules.disableAllTools ? 'pd-btn-primary' : 'pd-btn-danger'),
                onClick: () => { const next = structuredClone(p); next.toolRules.disableAllTools = !next.toolRules.disableAllTools; saveProfile(next); },
              }, p.toolRules.disableAllTools ? '全部工具已关（点击恢复）' : '一键关闭全部工具')
            )
          );
        }

        const filteredBlocks = workbench.blocks.filter(b => {
          const isDisabled = b.status === 'pruned';
          if (promptFilter === 'sending') return !isDisabled;
          if (promptFilter === 'disabled') return isDisabled;
          return true;
        });
        if (sortMode === 'tokens') filteredBlocks.sort((a, b) => b.rawTokens - a.rawTokens);
        const maxTok = Math.max(1, ...workbench.blocks.map(b => b.rawTokens));

        const filteredTools = workbench.tools.filter(tl => {
          if (toolFilter === 'sending') return tl.enabled;
          if (toolFilter === 'disabled') return !tl.enabled;
          return true;
        }).sort((a, b) => b.schemaTokens - a.schemaTokens);

        const hasToolsSdk = workbench.blocks.some(b => b.name === 'tools:sdk');
        const toolsSdkDisabled = p.promptRules.disabledSections.includes('tools:sdk');
        const unlockedBlocks = workbench.blocks.filter(b => !p.promptRules.protectedNames.includes(b.name) && b.status !== 'locked-complete');
        const allUnlockedPromptsClosed = unlockedBlocks.length > 0 && unlockedBlocks.every(b => b.status === 'pruned');
        const isAllClosed = allUnlockedPromptsClosed && Boolean(p.toolRules.disableAllTools);

        const disableAllUnlockedPrompts = (next) => {
          const sec = new Set(next.promptRules.disabledSections || []);
          const ctxs = new Set(next.promptRules.disabledContexts || []);
          const injs = new Set(next.promptRules.disabledInjections || []);
          for (const b of unlockedBlocks) {
            if (b.kind === 'section') sec.add(b.name);
            else if (b.kind === 'context') ctxs.add(b.name);
            else injs.add(b.name);
          }
          next.promptRules.disabledSections = [...sec];
          next.promptRules.disabledContexts = [...ctxs];
          next.promptRules.disabledInjections = [...injs];
        };

        const previewRawObj = {
          systemSections: workbench.preview.finalSections,
          dynamicContexts: workbench.preview.finalContexts,
          contextInjections: workbench.preview.finalInjections || [],
          tools: workbench.preview.finalTools.map(x => x.name),
        };
        const previewSecCount = workbench.preview.finalSections.length;
        const previewCtxCount = workbench.preview.finalContexts.length;
        const previewInjCount = (workbench.preview.finalInjections || []).length;
        const previewToolCount = workbench.preview.finalTools.length;
        const isPureBareChat = previewSecCount === 0 && previewCtxCount === 0 && previewInjCount === 0 && previewToolCount === 0;

        return [
          h('div', { key: 'wb-banner', className: 'pd-banner' },
            h('div', null,
              h('div', { className: 'pd-row' },
                h('strong', { style: { fontSize: 14, overflowWrap: 'anywhere' } }, '目标主控制台：' + p.name),
                h('span', { className: 'pd-badge ' + (p.enabled ? 'pd-badge-green' : 'pd-badge-gray') }, p.enabled ? '已启用' : '已停用'),
                h('span', { className: 'pd-badge pd-badge-blue' }, '永久基准快照（清空抓包不丢失）')
              ),
              h('div', { className: 'pd-row', style: { marginTop: 6 } },
                h('span', { className: 'pd-badge pd-badge-green' }, '提示词：依旧发送 ' + cnt.activePromptCount + ' 项'),
                h('span', { className: 'pd-badge pd-badge-red' }, '已关闭 ' + cnt.disabledPromptCount + ' 项'),
                h('span', { className: 'pd-badge pd-badge-green' }, '工具：依旧发送 ' + cnt.activeToolCount + ' 项'),
                h('span', { className: 'pd-badge pd-badge-red' }, '已关闭 ' + cnt.disabledToolCount + ' 项')
              )
            ),
            h('button', {
              className: 'pd-btn ' + (isAllClosed ? 'pd-btn-primary' : 'pd-btn-danger'),
              onClick: () => {
                const next = structuredClone(p);
                if (isAllClosed) {
                  next.promptRules.disabledSections = [];
                  next.promptRules.disabledContexts = [];
                  next.promptRules.disabledInjections = [];
                  next.toolRules.disableAllTools = false;
                  next.toolRules.disabledTools = [];
                } else {
                  disableAllUnlockedPrompts(next);
                  next.toolRules.disableAllTools = true;
                }
                saveProfile(next);
              },
            }, isAllClosed ? '已全部关闭（一键恢复）' : '一键全关（提示词 + 工具）')
          ),
          h('div', { key: 'wb-kpis', className: 'pd-kpis' },
            h('div', { className: 'pd-kpi' }, h('div', { className: 'pd-muted' }, '原始基准 Token'), h('div', { className: 'pd-kpi-val' }, String(t.rawTotalTokens)), h('div', { className: 'pd-muted' }, t.rawChars + ' Chars')),
            h('div', { className: 'pd-kpi' }, h('div', { className: 'pd-muted' }, '预计发送 Token'), h('div', { className: 'pd-kpi-val' }, String(t.finalTotalTokens)), h('div', { className: 'pd-muted' }, t.finalChars + ' Chars')),
            h('div', { className: 'pd-kpi' }, h('div', { className: 'pd-muted' }, '预计瘦身节省'), h('div', { className: 'pd-kpi-val pd-kpi-saved' }, (t.savedTokens > 0 ? '-' + t.savedTokens : '0') + ' (' + t.savedPercent + '%)'), h('div', { className: 'pd-muted' }, '新会话即刻生效')),
            h('div', { className: 'pd-kpi' }, h('div', { className: 'pd-muted' }, '保留工具数'), h('div', { className: 'pd-kpi-val' }, cnt.activeToolCount + ' / ' + workbench.tools.length), h('div', { className: 'pd-muted' }, '工具占用 ' + t.finalToolTokens + ' tok'))
          ),
          h('div', { key: 'wb-tabs', className: 'pd-tabs' },
            h('button', { className: 'pd-tab ' + (tab === 'prompt' ? 'active' : ''), onClick: () => setTab('prompt') }, '提示词开关 (' + workbench.blocks.length + ')'),
            h('button', { className: 'pd-tab ' + (tab === 'tools' ? 'active' : ''), onClick: () => setTab('tools') }, '工具开关 (' + workbench.tools.length + ')'),
            h('button', { className: 'pd-tab ' + (tab === 'preview' ? 'active' : ''), onClick: () => setTab('preview') }, '最终发包预览')
          ),
          tab === 'prompt' && [
            h('div', { key: 'p-batch', className: 'pd-card', style: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap' } },
              h('div', null,
                h('strong', null, '提示词与上下文批量控制'),
                h('div', { className: 'pd-desc' }, '一键关闭所有未加保护锁的提示词与上下文注入，或一键恢复全部发送。')
              ),
              h('div', { className: 'pd-row' },
                h('button', {
                  className: 'pd-btn pd-btn-danger',
                  onClick: () => {
                    const next = structuredClone(p);
                    disableAllUnlockedPrompts(next);
                    saveProfile(next);
                  },
                }, '全部关闭'),
                h('button', {
                  className: 'pd-btn pd-btn-primary',
                  onClick: () => {
                    const next = structuredClone(p);
                    next.promptRules.disabledSections = [];
                    next.promptRules.disabledContexts = [];
                    next.promptRules.disabledInjections = [];
                    saveProfile(next);
                  },
                }, '全部开启')
              )
            ),
            h('div', { key: 'p-filters', className: 'pd-row', style: { justifyContent: 'space-between' } },
              h('div', { className: 'pd-row' },
                h('button', { className: 'pd-pill ' + (promptFilter === 'all' ? 'active' : ''), onClick: () => setPromptFilter('all') }, '全部 (' + workbench.blocks.length + ')'),
                h('button', { className: 'pd-pill ' + (promptFilter === 'sending' ? 'active' : ''), onClick: () => setPromptFilter('sending') }, '依旧发送 (' + cnt.activePromptCount + ')'),
                h('button', { className: 'pd-pill ' + (promptFilter === 'disabled' ? 'active' : ''), onClick: () => setPromptFilter('disabled') }, '已关闭 (' + cnt.disabledPromptCount + ')')
              ),
              h('select', { className: 'pd-input', value: sortMode, onChange: (ev) => setSortMode(ev.target.value) },
                h('option', { value: 'tokens' }, '按 Token 从高到低'),
                h('option', { value: 'order' }, '按原始顺序')
              )
            ),
            ...filteredBlocks.map(b => {
              const meta = metaOf(b.name, b.rawText);
              const pct = Math.min(100, Math.round((b.rawTokens / maxTok) * 100));
              const isProtected = p.promptRules.protectedNames.includes(b.name);
              const isDisabled = b.status === 'pruned';
              const isLocked = b.status === 'locked-complete';
              const excisions = p.promptRules.localExcisions.filter(e => e.targetName === b.name);
              const inp = excInputs[b.name] || { mode: 'substring', pattern: '' };

              return h('div', { key: b.kind + ':' + b.name, className: 'pd-card' },
                h('div', { className: 'pd-row', style: { justifyContent: 'space-between' } },
                  h('div', { className: 'pd-row' },
                    h('strong', null, meta.title),
                    meta.isCustom
                      ? h('span', { className: 'pd-badge pd-badge-gray' }, '自定义 / 第三方扩展')
                      : h('span', { className: 'pd-code-id' }, b.name),
                    h('span', { className: 'pd-badge ' + (isDisabled ? 'pd-badge-red' : 'pd-badge-green') }, isDisabled ? '已关闭' : (b.status === 'excised' ? '局部挖除后发送' : '依旧发送')),
                    h('span', { className: 'pd-badge ' + (b.kind === 'injection' ? 'pd-badge-yellow' : 'pd-badge-blue') }, b.kind === 'section' ? 'System Section' : (b.kind === 'context' ? 'Dynamic Context' : '上下文注入')),
                    renderAdviceBadge(meta.advice),
                    b.status === 'unintercepted' && h('span', { className: 'pd-badge pd-badge-red' }, '⚠️ 未拦截注入'),
                    isProtected && h('span', { className: 'pd-badge pd-badge-purple' }, '受保护锁'),
                    b.orphanToolWarnings && b.orphanToolWarnings.length > 0 && h('span', { className: 'pd-badge pd-badge-red' }, '⚠️ 引用已关工具: ' + b.orphanToolWarnings.join(', '))
                  ),
                  !isLocked && h('div', { className: 'pd-row' },
                    h('button', {
                      className: 'pd-btn',
                      onClick: () => {
                        const next = structuredClone(p);
                        const idx = next.promptRules.protectedNames.indexOf(b.name);
                        if (idx >= 0) next.promptRules.protectedNames.splice(idx, 1); else next.promptRules.protectedNames.push(b.name);
                        saveProfile(next);
                      },
                    }, isProtected ? '🔓 解除保护' : '🔒 加保护锁'),
                    h('button', {
                      className: 'pd-btn ' + (isDisabled ? 'pd-btn-primary' : 'pd-btn-danger'),
                      disabled: isProtected,
                      title: isProtected ? '请先点击左侧「🔓 解除保护」后再关闭' : '',
                      onClick: () => {
                        const next = structuredClone(p);
                        if (!Array.isArray(next.promptRules.disabledInjections)) next.promptRules.disabledInjections = [];
                        const arr = b.kind === 'section'
                          ? next.promptRules.disabledSections
                          : (b.kind === 'context' ? next.promptRules.disabledContexts : next.promptRules.disabledInjections);
                        const idx = arr.indexOf(b.name);
                        if (idx >= 0) arr.splice(idx, 1); else arr.push(b.name);
                        saveProfile(next);
                      },
                    }, isProtected ? '已锁定（先解锁）' : (isDisabled ? '恢复发送' : '整块剔除'))
                  )
                ),
                h('div', { className: 'pd-desc' }, meta.description),
                h('div', { className: 'pd-muted' }, '估算 Token: ' + b.rawTokens + ' → ' + b.finalTokens + ' · 字符: ' + b.rawChars + ' → ' + b.finalChars),
                h('div', { className: 'pd-bar' }, h('div', { className: 'pd-bar-fill ' + (isDisabled ? 'pruned' : ''), style: { width: pct + '%' } })),
                h('details', null,
                  h('summary', { className: 'pd-muted', style: { cursor: 'pointer' } }, '展开原文预览'),
                  h('div', { className: 'pd-prose', style: { marginTop: 6 } }, b.finalText || b.rawText)
                ),
                !isLocked && h('details', null,
                  h('summary', { style: { cursor: 'pointer', fontSize: 11, color: '#38bdf8' } }, '局部关键词 / 正则挖除 (' + excisions.length + ')'),
                  h('div', { style: { marginTop: 6, display: 'flex', flexDirection: 'column', gap: 6 } },
                    excisions.map(e => h('div', { key: e.id, className: 'pd-row', style: { justifyContent: 'space-between' } },
                      h('span', { className: 'pd-muted' }, '[' + e.mode + '] ' + e.pattern),
                      h('button', {
                        className: 'pd-btn pd-btn-danger',
                        onClick: () => {
                          const next = structuredClone(p);
                          next.promptRules.localExcisions = next.promptRules.localExcisions.filter(x => x.id !== e.id);
                          saveProfile(next);
                        },
                      }, '删除')
                    )),
                    h('div', { className: 'pd-row' },
                      h('select', { className: 'pd-input', value: inp.mode, onChange: (ev) => setExcInputs(prev => ({ ...prev, [b.name]: { ...inp, mode: ev.target.value } })) },
                        h('option', { value: 'substring' }, '子串'), h('option', { value: 'regex' }, '正则')),
                      h('input', { className: 'pd-input', style: { flex: 1 }, placeholder: '输入要挖除的文本或正则', value: inp.pattern, onChange: (ev) => setExcInputs(prev => ({ ...prev, [b.name]: { ...inp, pattern: ev.target.value } })) }),
                      h('button', {
                        className: 'pd-btn pd-btn-primary',
                        onClick: () => {
                          if (!inp.pattern) return;
                          const next = structuredClone(p);
                          next.promptRules.localExcisions.push({ id: 'exc-' + Date.now(), targetName: b.name, mode: inp.mode, pattern: inp.pattern, enabled: true });
                          setExcInputs(prev => ({ ...prev, [b.name]: { ...inp, pattern: '' } }));
                          saveProfile(next);
                        },
                      }, '添加挖除')
                    )
                  )
                )
              );
            }),
          ],
          tab === 'tools' && [
            h('div', { key: 't-bar', className: 'pd-card', style: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap' } },
              h('div', null,
                h('strong', null, '一键关闭全部工具（纯聊天瘦身模式）'),
                h('div', { className: 'pd-desc' }, 'Gemini / OpenAI / DeepSeek 原生安全省略 tools（PTC 模式下同步清空 run_code），零 400 报错。')
              ),
              h('div', { className: 'pd-row' },
                hasToolsSdk && !toolsSdkDisabled && h('button', {
                  className: 'pd-btn pd-btn-warn',
                  onClick: () => {
                    const next = structuredClone(p);
                    if (!next.promptRules.disabledSections.includes('tools:sdk')) next.promptRules.disabledSections.push('tools:sdk');
                    saveProfile(next);
                  },
                }, '联动关闭 PTC 手册（立省 ~1.4万 tok）'),
                h('button', {
                  className: 'pd-btn ' + (p.toolRules.disableAllTools ? 'pd-btn-primary' : 'pd-btn-danger'),
                  onClick: () => { const next = structuredClone(p); next.toolRules.disableAllTools = !next.toolRules.disableAllTools; saveProfile(next); },
                }, p.toolRules.disableAllTools ? '已开启全关（点击恢复）' : '一键全关全部工具')
              )
            ),
            h('div', { key: 't-filters', className: 'pd-row' },
              h('button', { className: 'pd-pill ' + (toolFilter === 'all' ? 'active' : ''), onClick: () => setToolFilter('all') }, '全部 (' + workbench.tools.length + ')'),
              h('button', { className: 'pd-pill ' + (toolFilter === 'sending' ? 'active' : ''), onClick: () => setToolFilter('sending') }, '依旧发送 (' + cnt.activeToolCount + ')'),
              h('button', { className: 'pd-pill ' + (toolFilter === 'disabled' ? 'active' : ''), onClick: () => setToolFilter('disabled') }, '已关闭 (' + cnt.disabledToolCount + ')')
            ),
            ...filteredTools.map(tl => {
              const tMeta = metaOf(tl.name, tl.schema && tl.schema.description);
              return h('div', { key: tl.name, className: 'pd-card' },
                h('div', { className: 'pd-row', style: { justifyContent: 'space-between' } },
                  h('div', { className: 'pd-row' },
                    h('strong', null, tMeta.title),
                    tMeta.isCustom
                      ? h('span', { className: 'pd-badge pd-badge-gray' }, '自定义 / 第三方扩展')
                      : h('span', { className: 'pd-code-id' }, tl.name),
                    h('span', { className: 'pd-badge ' + (tl.enabled ? 'pd-badge-green' : 'pd-badge-red') }, tl.enabled ? '依旧发送' : '已关闭'),
                    h('span', { className: 'pd-badge pd-badge-gray' }, tl.schemaTokens + ' Est. Tokens'),
                    renderAdviceBadge(tMeta.advice)
                  ),
                  h('button', {
                    className: 'pd-btn ' + (tl.enabled ? 'pd-btn-danger' : 'pd-btn-primary'),
                    onClick: () => {
                      const next = structuredClone(p);
                      if (next.toolRules.disableAllTools) {
                        // Exit disableAllTools and keep all OTHER tools disabled so only this tool is restored
                        next.toolRules.disableAllTools = false;
                        next.toolRules.disabledTools = workbench.tools
                          .map(x => x.name)
                          .filter(n => n !== tl.name);
                      } else {
                        const idx = next.toolRules.disabledTools.indexOf(tl.name);
                        if (idx >= 0) next.toolRules.disabledTools.splice(idx, 1);
                        else next.toolRules.disabledTools.push(tl.name);
                      }
                      saveProfile(next);
                    },
                  }, tl.enabled ? '关闭工具' : '恢复工具')
                ),
                h('div', { className: 'pd-desc' }, tMeta.description)
              );
            }),
          ],
          tab === 'preview' && [
            h('div', { key: 'prev-head', className: 'pd-row', style: { justifyContent: 'space-between' } },
              h('span', { className: 'pd-desc' }, '系统提示词 ' + previewSecCount + ' 项 · 动态上下文 ' + previewCtxCount + ' 项 · 上下文注入 ' + previewInjCount + ' 项 · 挂载工具 ' + previewToolCount + ' 个'),
              h('div', { className: 'pd-row' },
                h('button', { className: 'pd-pill ' + (previewFormat === 'visual' ? 'active' : ''), onClick: () => setPreviewFormat('visual') }, '直观视图'),
                h('button', { className: 'pd-pill ' + (previewFormat === 'json' ? 'active' : ''), onClick: () => setPreviewFormat('json') }, '原始 JSON'),
                h('button', { className: 'pd-btn', onClick: () => copyText(JSON.stringify(previewRawObj, null, 2), showToast) }, '一键复制')
              )
            ),
            h('div', { key: 'prev-off', className: 'pd-card' },
              h('strong', null, '已关闭（不发送给模型）'),
              h('div', { className: 'pd-row' },
                workbench.preview.disabledPromptNames.length === 0 && workbench.preview.disabledToolNames.length === 0
                  ? h('span', { className: 'pd-muted' }, '当前未关闭任何提示词块或工具')
                  : [
                      ...workbench.preview.disabledPromptNames.map(n => h('span', { key: 'dp:' + n, className: 'pd-badge pd-badge-red', title: n }, metaOf(n).title)),
                      ...workbench.preview.disabledToolNames.map(n => h('span', { key: 'dt:' + n, className: 'pd-badge pd-badge-gray', title: n }, '工具: ' + metaOf(n).title)),
                    ]
              )
            ),
            previewFormat === 'json'
              ? h('div', { key: 'prev-json', className: 'pd-card' },
                  h('strong', null, '原始 JSON 预览'),
                  h('pre', { className: 'pd-pre', style: { maxHeight: 420 } }, JSON.stringify(previewRawObj, null, 2))
                )
              : isPureBareChat
                ? h('div', { key: 'prev-bare', className: 'pd-success-card' }, '✨ 已清空全部框架杂音与工具：下一轮新会话将进入纯裸聊模式，仅发送你的对话内容')
                : h('div', { key: 'prev-visual', style: { display: 'flex', flexDirection: 'column', gap: 10 } },
                    ...workbench.preview.finalSections.map(s => {
                      const m = metaOf(s.name, s.text);
                      return h('div', { key: 'fs:' + s.name, className: 'pd-card pd-msg-sys' },
                        h('div', { className: 'pd-row' }, h('strong', null, '🤖 ' + m.title), h('span', { className: 'pd-code-id' }, s.name), h('span', { className: 'pd-badge pd-badge-blue' }, s.tokens + ' tok')),
                        h('div', { className: 'pd-prose' }, s.text)
                      );
                    }),
                    ...[...workbench.preview.finalContexts, ...(workbench.preview.finalInjections || [])].map(s => {
                      const m = metaOf(s.name, s.text);
                      return h('div', { key: 'fi:' + s.name, className: 'pd-card pd-msg-inj' },
                        h('div', { className: 'pd-row' }, h('strong', null, '💉 ' + m.title), h('span', { className: 'pd-code-id' }, s.name), h('span', { className: 'pd-badge pd-badge-yellow' }, s.tokens + ' tok')),
                        h('div', { className: 'pd-prose' }, s.text)
                      );
                    }),
                    previewToolCount > 0 && h('div', { key: 'ft-list', className: 'pd-card' },
                      h('strong', null, '🔧 挂载工具清单 (' + previewToolCount + ')'),
                      h('div', { className: 'pd-row' }, workbench.preview.finalTools.map(tl => h('span', { key: tl.name, className: 'pd-badge pd-badge-gray', title: tl.name }, metaOf(tl.name).title)))
                    )
                  ),
          ],
        ];
      };

      const renderCaptureMain = () => {
        if (!capture) {
          return h('div', { className: 'pd-muted', style: { textAlign: 'center', padding: 48 } }, '暂无抓包记录。请在 DSH 中发起一次对话，或点击左下角已绑定目标规则进入永久工作台。');
        }
        const matchedProfile = capture.matchedProfileId
          ? profiles.find(p => p.id === capture.matchedProfileId)
          : profiles.find(p => p.enabled && p.match && p.match.cwds && capture.identity.cwd && p.match.cwds.some(c => c.toLowerCase() === capture.identity.cwd.toLowerCase()));
        const rawChars = capture.blocks.reduce((s, b) => s + b.rawChars, 0) + capture.tools.reduce((s, x) => s + x.schemaChars, 0);
        const finalChars = capture.blocks.reduce((s, b) => s + b.finalChars, 0) + capture.tools.filter(x => x.enabled).reduce((s, x) => s + x.schemaChars, 0);
        const enabledTools = capture.tools.filter(x => x.enabled).length;
        const summary = capture.finalRequestSummary || { messages: [], toolCount: 0, messageCount: 0 };

        return [
          matchedProfile
            ? h('div', { key: 'cap-bound', className: 'pd-banner' },
                h('div', null,
                  h('div', { className: 'pd-row' },
                    h('strong', null, '已关联目标规则：' + matchedProfile.name),
                    h('span', { className: 'pd-badge ' + (capture.bypassed ? 'pd-badge-gray' : 'pd-badge-green') }, capture.bypassed ? '历史直通抓包' : '真实已净化发包')
                  ),
                  h('div', { className: 'pd-muted', style: { marginTop: 3 } }, '单次抓包用于核验真实实发记录；如需调开关、看全量清单或预览，请进入目标主控制台。')
                ),
                h('button', { className: 'pd-btn pd-btn-primary', onClick: () => openProfileWorkbench(matchedProfile.id) }, '前往该目标工作台配置开关 →')
              )
            : h('div', { key: 'cap-unbind', className: 'pd-banner' },
                h('div', null,
                  h('strong', null, '此目标当前为原生直通放行'),
                  h('div', { className: 'pd-muted', style: { marginTop: 3 } }, '一键绑定后将永久保存基准快照并自动进入目标主控制台，绝不误伤编程 Agent，跨轮转新会话自动继承。')
                ),
                h('button', {
                  className: 'pd-btn pd-btn-primary',
                  onClick: async () => {
                    const res = await remote.bindFromCapture({ captureId: capture.id });
                    showToast('已一键绑定目标并保存永久基准快照！');
                    await refresh();
                    if (res && res.profile && res.profile.id) await openProfileWorkbench(res.profile.id);
                  },
                }, '一键绑定此目标并启用净化')
              ),
          h('div', { key: 'cap-kpis', className: 'pd-kpis' },
            h('div', { className: 'pd-kpi' }, h('div', { className: 'pd-muted' }, '原始估算 Token'), h('div', { className: 'pd-kpi-val' }, String(capture.totals.rawTotalTokens)), h('div', { className: 'pd-muted' }, rawChars + ' Chars')),
            h('div', { className: 'pd-kpi' }, h('div', { className: 'pd-muted' }, '实发估算 Token'), h('div', { className: 'pd-kpi-val' }, String(capture.totals.finalTotalTokens)), h('div', { className: 'pd-muted' }, finalChars + ' Chars')),
            h('div', { className: 'pd-kpi' }, h('div', { className: 'pd-muted' }, '本次实省'), h('div', { className: 'pd-kpi-val pd-kpi-saved' }, (capture.totals.savedTokens > 0 ? '-' + capture.totals.savedTokens : '0') + ' (' + capture.totals.savedPercent + '%)'), h('div', { className: 'pd-muted' }, '提示词 + 工具总计')),
            h('div', { className: 'pd-kpi' }, h('div', { className: 'pd-muted' }, '实发工具数'), h('div', { className: 'pd-kpi-val' }, enabledTools + ' / ' + capture.tools.length), h('div', { className: 'pd-muted' }, '工具占用 ' + capture.totals.finalToolTokens + ' tok'))
          ),
          h('div', { key: 'cap-bar', className: 'pd-row', style: { justifyContent: 'space-between' } },
            h('div', { className: 'pd-row' },
              h('span', { className: 'pd-badge pd-badge-blue' }, '模型: ' + (summary.model || capture.identity.model || '-')),
              h('span', { className: 'pd-badge pd-badge-green' }, '共 ' + summary.messageCount + ' 条消息'),
              h('span', { className: 'pd-badge ' + (summary.toolCount === 0 ? 'pd-badge-green' : 'pd-badge-gray') }, summary.toolCount === 0 ? '无工具挂载（0 Token）' : (summary.toolCount + ' 个工具'))
            ),
            h('div', { className: 'pd-row' },
              h('button', { className: 'pd-pill ' + (captureFormat === 'visual' ? 'active' : ''), onClick: () => setCaptureFormat('visual') }, '直观视图'),
              h('button', { className: 'pd-pill ' + (captureFormat === 'json' ? 'active' : ''), onClick: () => setCaptureFormat('json') }, '原始 JSON'),
              h('button', { className: 'pd-btn', onClick: () => copyText(JSON.stringify(summary, null, 2), showToast) }, '一键复制')
            )
          ),
          captureFormat === 'json'
            ? h('div', { key: 'cap-json', className: 'pd-card' },
                h('strong', null, '最终冻结实发 (llm/stream Final JSON)'),
                h('pre', { className: 'pd-pre', style: { maxHeight: 460 } }, JSON.stringify(summary, null, 2))
              )
            : h('div', { key: 'cap-timeline', style: { display: 'flex', flexDirection: 'column', gap: 10 } },
                (summary.messages || []).map((msg, idx) => {
                  const text = extractMsgText(msg);
                  const srcKind = msg && msg.source && msg.source.kind;
                  if (msg && msg.role === 'system') {
                    return h('div', { key: idx, className: 'pd-card pd-msg-sys' },
                      h('div', { className: 'pd-row' }, h('strong', null, '🤖 系统提示词'), h('span', { className: 'pd-badge pd-badge-blue' }, text.length + ' 字符')),
                      h('details', null, h('summary', { className: 'pd-muted', style: { cursor: 'pointer' } }, '展开查看完整系统提示词'), h('div', { className: 'pd-prose', style: { marginTop: 6 } }, text))
                    );
                  }
                  if (srcKind && srcKind !== 'user') {
                    const m = metaOf(srcKind, text);
                    return h('div', { key: idx, className: 'pd-card pd-msg-inj' },
                      h('div', { className: 'pd-row' }, h('strong', null, '💉 ' + m.title), h('span', { className: 'pd-code-id' }, srcKind)),
                      h('div', { className: 'pd-desc' }, m.description),
                      h('div', { className: 'pd-prose' }, text)
                    );
                  }
                  return h('div', { key: idx, className: 'pd-card pd-msg-user' },
                    h('strong', null, '🧑 你的真实发言'),
                    h('div', { className: 'pd-prose' }, text || '(空文本或图片附件)')
                  );
                })
              ),
        ];
      };

      return h('div', { className: 'pd-root' },
        h('style', null, CSS),
        h('div', { className: 'pd-header' },
          h('div', { className: 'pd-title' },
            h(DietIcon),
            h('span', null, 'DSH 提示词瘦身器 · Prompt Diet'),
            h('span', { className: 'pd-badge ' + compatClass, title: compat ? compat.summary : '' }, compatText)
          ),
          h('div', { className: 'pd-row' },
            h('button', {
              className: 'pd-btn ' + (state && state.config && state.config.globalBypass ? 'pd-btn-warn' : ''),
              disabled: !state || !state.config,
              onClick: async () => {
                if (!state || !state.config) return;
                await remote.setBypass(!state.config.globalBypass);
                showToast('已切换全局旁路状态。');
                await refresh();
              },
            }, state && state.config && state.config.globalBypass ? '全局旁路：已开启（原生直通）' : '全局旁路：关闭（净化就绪）'),
            h('button', { className: 'pd-btn', onClick: openExportModal }, '导出脱敏方案'),
            h('button', { className: 'pd-btn', onClick: () => setModal({ kind: 'import', data: null, rawText: '' }) }, '导入方案')
          )
        ),
        h('div', { className: 'pd-body' },
          h('div', { className: 'pd-side' },
            h('div', { className: 'pd-side-head' },
              h('span', null, '最近抓包 (' + visibleCaptures.length + ')'),
              h('div', { className: 'pd-row' },
                h('label', { className: 'pd-muted', style: { display: 'flex', alignItems: 'center', gap: 3, cursor: 'pointer' } },
                  h('input', { type: 'checkbox', checked: showAux, onChange: (ev) => setShowAux(Boolean(ev.target.checked)) }),
                  '含辅助'
                ),
                h('button', { className: 'pd-btn', onClick: () => refresh() }, '刷新'),
                h('button', { className: 'pd-btn pd-btn-danger', onClick: async () => { await remote.clearCaptures(); selectedCaptureIdRef.current = null; await refresh(); } }, '清空')
              )
            ),
            h('div', { className: 'pd-list' },
              visibleCaptures.length === 0
                ? h('div', { className: 'pd-muted', style: { textAlign: 'center', padding: 18 } }, loading ? '正在连接后端...' : '暂无抓包（点击下方目标规则仍可随时配置）')
                : visibleCaptures.map(c => h('div', {
                    key: c.id,
                    className: 'pd-item ' + (viewMode === 'capture' && c.id === selectedCaptureId ? 'active' : ''),
                    onClick: () => openCaptureView(c.id),
                  },
                    h('div', { className: 'pd-row', style: { justifyContent: 'space-between' } },
                      h('strong', null, new Date(c.timestamp).toLocaleTimeString()),
                      c.purpose
                        ? h('span', { className: 'pd-badge pd-badge-purple' }, '辅助请求')
                        : c.bypassed
                          ? h('span', { className: 'pd-badge pd-badge-gray' }, '直通放行')
                          : h('span', { className: 'pd-badge pd-badge-green' }, '已净化 -' + c.savedPercent + '%')
                    ),
                    h('div', { className: 'pd-muted' }, c.identity.presetId || c.identity.cwd || c.identity.model || '未命名目标'),
                    h('div', { className: 'pd-muted' }, (c.identity.model || '-') + ' · ' + c.finalTotalTokens + ' tok')
                  ))
            ),
            h('div', { className: 'pd-side-head', style: { borderTop: '1px solid var(--border-color, rgba(148,163,184,0.2))' } },
              h('span', null, '已绑定目标规则（主控台）'),
              h('span', { className: 'pd-badge pd-badge-gray' }, String(profiles.length))
            ),
            h('div', { className: 'pd-list', style: { maxHeight: 220 } },
              profiles.length === 0
                ? h('div', { className: 'pd-muted', style: { textAlign: 'center', padding: 10 } }, '暂无绑定目标（默认全放行）')
                : profiles.map(p => h('div', {
                    key: p.id,
                    className: 'pd-item ' + (viewMode === 'profile' && selectedProfileId === p.id ? 'active' : ''),
                    onClick: () => openProfileWorkbench(p.id),
                  },
                    h('div', { className: 'pd-row', style: { justifyContent: 'space-between' } },
                      h('strong', null, p.name),
                      h('span', { className: 'pd-badge ' + (p.enabled ? 'pd-badge-green' : 'pd-badge-gray') }, p.enabled ? '启用' : '停用')
                    ),
                    h('div', { className: 'pd-row', style: { marginTop: 6 } },
                      h('button', { className: 'pd-btn', onClick: (ev) => { ev.stopPropagation(); saveProfile({ ...p, enabled: !p.enabled }); } }, p.enabled ? '停用' : '启用'),
                      h('button', { className: 'pd-btn pd-btn-danger', onClick: async (ev) => { ev.stopPropagation(); if (selectedProfileIdRef.current === p.id) { selectedProfileIdRef.current = null; setSelectedProfileId(null); } await remote.deleteProfile(p.id); showToast('已删除规则目标及其基准快照。'); await refresh(); } }, '删除')
                    )
                  ))
            )
          ),
          h('div', { className: 'pd-main' },
            rpcError && h('div', { className: 'pd-error-box' },
              h('strong', null, rpcError),
              h('div', null, h('button', { className: 'pd-btn pd-btn-primary', onClick: () => refresh() }, '重试连接'))
            ),
            loading && !state
              ? h('div', { className: 'pd-muted', style: { textAlign: 'center', padding: 48 } }, '正在连接提示词瘦身器后端...')
              : (viewMode === 'profile' ? renderWorkbenchMain() : renderCaptureMain())
          )
        ),
        modal && h('div', { className: 'pd-modal-bg', onClick: () => setModal(null) },
          h('div', { className: 'pd-modal', onClick: (ev) => ev.stopPropagation() },
            h('div', { className: 'pd-row', style: { justifyContent: 'space-between' } },
              h('strong', { style: { fontSize: 15 } }, modal.kind === 'export' ? '导出脱敏方案（安全分享给社区）' : '导入脱敏方案（先解读再套用）'),
              h('button', { className: 'pd-btn', onClick: () => setModal(null) }, '关闭')
            ),
            modal.kind === 'export'
              ? [
                  h('div', { key: 'exp-sum' }, renderSchemeSummary(modal.data)),
                  h('div', { key: 'exp-acts', className: 'pd-row' },
                    h('button', {
                      className: 'pd-btn pd-btn-primary',
                      onClick: () => {
                        const blob = new Blob([modal.rawText], { type: 'application/json' });
                        const url = URL.createObjectURL(blob);
                        const a = document.createElement('a');
                        a.href = url; a.download = modal.fileName || 'prompt-diet-rules.json';
                        a.click(); URL.revokeObjectURL(url);
                        showToast('已下载脱敏方案文件。');
                      },
                    }, '一键下载方案文件 (.json)'),
                    h('button', { className: 'pd-btn', onClick: () => copyText(modal.rawText, showToast) }, '复制方案代码')
                  ),
                  h('details', { key: 'exp-raw' },
                    h('summary', { className: 'pd-muted', style: { cursor: 'pointer' } }, '查看原始 JSON 代码'),
                    h('pre', { className: 'pd-pre', style: { marginTop: 6 } }, modal.rawText)
                  ),
                ]
              : [
                  h('div', { key: 'imp-pick', className: 'pd-row' },
                    h('button', { className: 'pd-btn pd-btn-primary', onClick: () => fileRef.current && fileRef.current.click() }, '选择 .json 方案文件'),
                    h('input', {
                      ref: fileRef, type: 'file', accept: '.json', style: { display: 'none' },
                      onChange: async (ev) => {
                        const f = ev.target.files && ev.target.files[0];
                        if (!f) return;
                        try {
                          const txt = await f.text();
                          setModal({ kind: 'import', rawText: txt, data: JSON.parse(txt) });
                        } catch (err) { showToast('JSON 格式解析失败：' + err.message); }
                        ev.target.value = '';
                      },
                    })
                  ),
                  h('textarea', {
                    key: 'imp-txt', className: 'pd-input', rows: 4,
                    placeholder: '或者直接把别人分享的脱敏方案 JSON 粘贴到这里...',
                    value: modal.rawText || '',
                    onChange: (ev) => {
                      const txt = ev.target.value;
                      let parsed = null;
                      try { parsed = JSON.parse(txt); } catch (_) {}
                      setModal({ kind: 'import', rawText: txt, data: parsed });
                    },
                  }),
                  modal.data && h('div', { key: 'imp-sum' }, renderSchemeSummary(modal.data)),
                  h('div', { key: 'imp-go', className: 'pd-row' },
                    h('button', {
                      className: 'pd-btn pd-btn-primary',
                      disabled: !modal.data,
                      onClick: async () => {
                        await remote.importRules({ data: modal.data });
                        setModal(null);
                        showToast('脱敏方案导入成功！请在左下角规则栏启用或查看。');
                        await refresh();
                      },
                    }, '确认套用方案')
                  ),
                ]
          )
        ),
        toast && h('div', { className: 'pd-toast' }, toast),
        h('div', { className: 'pd-footer' }, AUTHOR_ATTRIBUTION)
      );
    }

    function PromptDietPage(props) {
      return h(PromptDietErrorBoundary, null, h(PromptDietPageInner, props));
    }

    exports.inject = ['slots', 'connection', 'remote', 'layout'];
    exports.apply = function apply(ctx) {
      const callRemote = async (method, namedArgs) => {
        const argsObj = (namedArgs && typeof namedArgs === 'object' && !Array.isArray(namedArgs)) ? namedArgs : {};
        const res = await ctx.connection.rpc.call('/api', 'promptDiet/' + method, { args: argsObj });
        if (res && typeof res === 'object' && 'ok' in res) {
          if (!res.ok) {
            const msg = (res.error && res.error.message) ? res.error.message : JSON.stringify(res.error || res);
            throw new Error(msg);
          }
          return res.value;
        }
        return res;
      };

      const remote = {
        getState: () => callRemote('getState', {}),
        getCapture: (id) => callRemote('getCapture', { id }),
        clearCaptures: () => callRemote('clearCaptures', {}),
        setBypass: (enabled) => callRemote('setBypass', { enabled }),
        bindFromCapture: (payload) => callRemote('bindFromCapture', { payload }),
        updateProfile: (id, patch) => callRemote('updateProfile', { id, patch }),
        deleteProfile: (id) => callRemote('deleteProfile', { id }),
        exportProfile: (profileId) => callRemote('exportProfile', { profileId }),
        importRules: (payload) => callRemote('importRules', { payload }),
        simulateCapture: (payload) => callRemote('simulateCapture', { payload }),
        getProfileWorkbench: (payload) => callRemote('getProfileWorkbench', { payload }),
      };

      const subscribe = (cb) => {
        try {
          if (ctx.remote && typeof ctx.remote.$on === 'function') {
            return ctx.remote.$on('prompt-diet/updated', cb);
          }
        } catch (_) {}
        return () => {};
      };

      activeRemote = remote;
      activeSubscribe = subscribe;

      ctx.slots.inject('main', () => ctx.slots.register({
        name: 'main',
        key: PANEL_ID,
        inject: () => ({ remote, subscribe }),
      }, PromptDietPage));

      ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
        name: 'sidebar.panellist',
        id: PANEL_ID,
        order: 25,
        label: () => '提示词瘦身器',
      }, DietIcon));
    };

    return module.exports;
  },
});
