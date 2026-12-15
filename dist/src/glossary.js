/**
 * Built-in plain-Chinese glossary for DeepSeek Harness (DSH) prompt sections,
 * dynamic contexts, pre-step context injections, and built-in tools.
 * Includes smart fallback for unknown / third-party plugin items.
 */
export const BUILTIN_GLOSSARY = {
    // --- System Sections ---
    'harness:identity': {
        title: 'DSH 框架身份声明',
        description: '告诉模型自己运行在 DeepSeek Harness 开发框架中及基础行为准则。',
        advice: 'cut',
    },
    'deployment:persona-prefix': {
        title: '默认“编程助手”开场白',
        description: '官方默认注入“You are a coding agent...”开场白，纯聊天极易稀释人设。',
        advice: 'cut',
    },
    'deployment:persona-suffix': {
        title: '默认人设后缀',
        description: '跟在主系统提示词末尾的补充人设段落，空白环境通常为空。',
        advice: 'optional',
    },
    'tools:sdk': {
        title: 'PTC 工具调用手册（超大头）',
        description: '约 1.4 万 Token 的 TypeScript 工具编程文档，关闭工具后强烈建议一并剔除。',
        advice: 'cut',
    },
    'tools:ptc-only': {
        title: 'PTC 仅代码执行规范',
        description: '要求模型只能通过 run_code 写脚本来调用工具的约束说明。',
        advice: 'cut',
    },
    'plan:policy': {
        title: '规划模式规范',
        description: '指导编程 Agent 如何进入 Plan Mode 制定多步实施计划的规则。',
        advice: 'cut',
    },
    'plan:status': {
        title: '规划模式当前状态',
        description: '告知模型当前是否处于 Plan Mode 规划状态。',
        advice: 'cut',
    },
    'team:policy': {
        title: '多智能体团队协作规范',
        description: '指导多个子 Agent 分工协作、领取任务的编程团队规则。',
        advice: 'cut',
    },
    'context:file-reference': {
        title: '文件引用语法说明',
        description: '教模型如何解析用户粘贴的本地文件路径与代码行号引用。',
        advice: 'cut',
    },
    'ui:deliverable-file-references': {
        title: '文件交付物引用格式',
        description: '要求模型在回复中按特定 Markdown 链接格式输出生成的文件路径。',
        advice: 'cut',
    },
    'harness:source': {
        title: 'DSH 框架源码开发说明',
        description: '向模型介绍当前 DSH 运行环境与源码调试信息的开发者说明。',
        advice: 'cut',
    },
    'app:web-surface': {
        title: '桌面端/网页界面渲染说明',
        description: '告知模型当前客户端界面的 Markdown、卡片与前端展示能力。',
        advice: 'cut',
    },
    'mcp-resource-servers': {
        title: 'MCP 外部资源服务说明',
        description: '列出已连接的 MCP 扩展服务器及其资源读取方式。',
        advice: 'optional',
    },
    'tool:pwsh': {
        title: 'PowerShell 终端工具说明',
        description: '教模型如何在 Windows 下通过 PowerShell 执行系统命令。',
        advice: 'caution',
    },
    'tool:bash': {
        title: 'Bash 终端工具说明',
        description: '教模型如何在终端执行 Shell 脚本与命令行操作。',
        advice: 'caution',
    },
    'tool:read': {
        title: '文件读取工具说明',
        description: '指导模型如何按行号读取本地代码或文本文件。',
        advice: 'caution',
    },
    'tool:write': {
        title: '文件写入工具说明',
        description: '指导模型如何创建或覆盖写入本地文件。',
        advice: 'caution',
    },
    'tool:edit': {
        title: '文件精准编辑工具说明',
        description: '指导模型如何对已有文件做局部文本替换修改。',
        advice: 'caution',
    },
    'tool:apply_patch': {
        title: '补丁应用工具说明',
        description: '指导模型使用 diff patch 格式批量修改代码文件。',
        advice: 'caution',
    },
    'tool:glob': {
        title: '文件通配搜索工具说明',
        description: '指导模型按文件名通配符检索工作区目录。',
        advice: 'caution',
    },
    'tool:grep': {
        title: '文本内容检索工具说明',
        description: '指导模型在代码库中按关键词/正则全文搜索。',
        advice: 'caution',
    },
    'tool:jobs': {
        title: '后台任务管理工具说明',
        description: '指导模型管理长时间运行的后台进程任务。',
        advice: 'cut',
    },
    'tool:web_search': {
        title: '联网搜索工具说明',
        description: '指导模型何时以及如何发起网页搜索查询实时信息。',
        advice: 'optional',
    },
    'tool:web_fetch': {
        title: '网页抓取工具说明',
        description: '指导模型如何读取指定 URL 的网页正文内容。',
        advice: 'optional',
    },
    'tool:goal': {
        title: '长期目标追踪工具说明',
        description: '指导模型使用 Goal 模式进行多轮自主任务推进。',
        advice: 'cut',
    },
    'tool:schedule': {
        title: '定时自动化任务说明',
        description: '指导模型创建与管理定时提醒或周期性自动任务。',
        advice: 'optional',
    },
    'tool:subagent': {
        title: '子智能体派发工具说明',
        description: '指导主 Agent 如何拆分任务并启动后台子 Agent 协助执行。',
        advice: 'cut',
    },
    'tool:pty-panel': {
        title: '交互式终端面板说明',
        description: '指导模型如何操作侧边栏里的交互式 PTY 终端窗口。',
        advice: 'cut',
    },
    // --- Dynamic Contexts ---
    'working-directory:current': {
        title: '当前工作目录路径',
        description: '把你电脑上的当前工作区绝对路径实时告诉模型，纯聊不需要。',
        advice: 'cut',
    },
    'sandbox:policy': {
        title: '沙箱安全策略状态',
        description: '告知模型当前文件与命令执行的沙箱隔离权限范围。',
        advice: 'cut',
    },
    'approval:policy': {
        title: '用户审批策略状态',
        description: '告知模型哪些高危操作需要弹窗请用户手动确认。',
        advice: 'cut',
    },
    'subagent:identity': {
        title: '多智能体协作身份',
        description: '告知模型当前是主 Agent 还是子 Agent 及嵌套层级。',
        advice: 'cut',
    },
    'tool:subagent:depth': {
        title: '子智能体递归深度限制',
        description: '告知模型当前允许派发子 Agent 的最大嵌套层数。',
        advice: 'cut',
    },
    'tool:subagent_fork:depth': {
        title: '子智能体分叉深度限制',
        description: '告知模型当前允许分叉上下文创建子会话的最大深度。',
        advice: 'cut',
    },
    // --- Pre-step Context Injections ---
    'skill-catalog': {
        title: '内置技能目录',
        description: '向模型灌输一整段英文内置技能列表（含排查沙箱、文档等），纯聊极占 Token。',
        advice: 'cut',
    },
    'time-context': {
        title: '当前时间与时区',
        description: '告诉模型当前的真实日期时间、距上条消息间隔与时区，聊天陪伴建议按需保留。',
        advice: 'keep',
    },
    'runtime-context': {
        title: '运行时环境快照',
        description: '汇总当前工作目录、沙箱、审批等运行时动态信息的系统提醒消息。',
        advice: 'cut',
    },
    'agent-instructions': {
        title: '工作区指令文件 (AGENTS.md)',
        description: '自动读取当前目录下的 AGENTS.md 等项目规则文件并注入给模型。',
        advice: 'optional',
    },
    'tmux-context': {
        title: 'Tmux 终端会话上下文',
        description: '将当前运行的 Tmux 终端窗口状态注入给模型。',
        advice: 'cut',
    },
    'dsh-session-title-llm': {
        title: '自动生成会话标题请求',
        description: 'DSH 后台自动为新对话起标题的辅助模型请求。',
        advice: 'optional',
    },
    // --- Third-Party Channel Plugins (dsh-onebot-qq) ---
    'channel:dsh-onebot': {
        title: 'QQ 通道人设与平台规范',
        description: 'dsh-onebot-qq 注入的私聊/群聊设定、记忆文件与 QQ 回复规范（通道核心，请谨慎关闭）。',
        advice: 'keep',
    },
    'qq_send_text': {
        title: 'QQ 发送纯文本消息',
        description: '向当前或指定 QQ 私聊/群聊发送纯文本回复（通道核心，请谨慎关闭）。',
        advice: 'keep',
    },
    'qq_send_segments': {
        title: 'QQ 分条发送消息',
        description: '按自然对话节奏把回复拆成多条短消息依次发往 QQ（通道核心，按需保留）。',
        advice: 'keep',
    },
    'qq_send_image': {
        title: 'QQ 发送图片',
        description: '向 QQ 会话发送本地图片或网络图片链接，最多 9 张（通道核心，按需保留）。',
        advice: 'optional',
    },
    'qq_send_voice': {
        title: 'QQ 发送语音',
        description: '向 QQ 会话发送本地或网络语音文件（通道核心，按需开启）。',
        advice: 'optional',
    },
    'qq_send_video': {
        title: 'QQ 发送视频',
        description: '向 QQ 会话发送本地或网络短视频文件（通道核心，按需开启）。',
        advice: 'optional',
    },
    'qq_send_file': {
        title: 'QQ 发送文件',
        description: '向 QQ 私聊或群聊上传并发送本地文件（通道核心，按需开启）。',
        advice: 'optional',
    },
    'qq_send_forward': {
        title: 'QQ 发送合并转发记录',
        description: '将多条消息打包为 QQ 合并转发卡片发送（通道核心，按需开启）。',
        advice: 'optional',
    },
    'qq_napcat_api': {
        title: 'QQ NapCat 扩展接口',
        description: '调用白名单内的 OneBot / NapCat 扩展能力（如群管、戳一戳等，通道核心，按需开启）。',
        advice: 'optional',
    },
    'qq_group_history': {
        title: '读取 QQ 群聊历史消息',
        description: '拉取当前或指定 QQ 群的近期聊天记录供模型参考上下文（通道核心，按需保留）。',
        advice: 'optional',
    },
    // --- Built-in Tools ---
    'run_code': {
        title: 'PTC 统一代码执行入口',
        description: 'DSH 默认 PTC 模式的根工具，允许模型编写脚本批量调用底层工具（约 1400 Token）。',
        advice: 'cut',
    },
    'load_workspace_dependencies': {
        title: '加载工作区依赖信息',
        description: '读取项目 package.json / 依赖树供编程 Agent 理解工程结构。',
        advice: 'cut',
    },
    'team_task_create': {
        title: '创建团队协作任务',
        description: '在多 Agent 团队看板中新建一条待办任务。',
        advice: 'cut',
    },
    'team_task_list': {
        title: '列出团队协作任务',
        description: '查看多 Agent 团队看板中的全部任务列表。',
        advice: 'cut',
    },
    'team_task_get': {
        title: '查看团队任务详情',
        description: '读取指定团队协作任务的完整说明与状态。',
        advice: 'cut',
    },
    'team_task_update': {
        title: '更新团队任务状态',
        description: '修改多 Agent 团队协作任务的进度或结果。',
        advice: 'cut',
    },
    // --- Standard (Native) Mode Built-in Tools ---
    'read': {
        title: '读取本地文件',
        description: '按行号读取工作区或本地代码/文本文件内容。',
        advice: 'caution',
    },
    'read_image': {
        title: '读取本地图片',
        description: '读取本地图片文件供多模态模型查看与分析。',
        advice: 'optional',
    },
    'write': {
        title: '写入/创建文件',
        description: '在本地工作区新建或覆盖写入指定文件。',
        advice: 'caution',
    },
    'edit': {
        title: '精准编辑文件',
        description: '对已有文件执行局部文本替换修改。',
        advice: 'caution',
    },
    'apply_patch': {
        title: '应用代码补丁',
        description: '使用 diff patch 格式批量增删改代码文件。',
        advice: 'caution',
    },
    'glob': {
        title: '通配符找文件',
        description: '按文件名通配符快速列出工作区内的匹配文件。',
        advice: 'caution',
    },
    'grep': {
        title: '全文内容搜索',
        description: '在本地代码库中按关键词或正则表达式检索内容。',
        advice: 'caution',
    },
    'pwsh': {
        title: 'PowerShell 终端命令',
        description: '在 Windows 环境下通过 PowerShell 执行系统命令与脚本。',
        advice: 'caution',
    },
    'bash': {
        title: 'Bash 终端命令',
        description: '在终端中执行 Shell 命令与自动化脚本。',
        advice: 'caution',
    },
    'web_search': {
        title: '联网搜索',
        description: '通过搜索引擎查询互联网实时信息与资料。',
        advice: 'optional',
    },
    'web_fetch': {
        title: '抓取网页正文',
        description: '读取指定 URL 网页的文本内容供模型参考。',
        advice: 'optional',
    },
    'skill': {
        title: '调用内置技能',
        description: '加载并执行 DSH 内置或社区安装的技能说明文档。',
        advice: 'cut',
    },
    'ask_user_question': {
        title: '向用户弹窗提问',
        description: '在任务不确定时弹出选择题向用户确认需求。',
        advice: 'optional',
    },
    'present': {
        title: '展示交付物/结果',
        description: '向用户呈现结构化的成果文件或可视化内容。',
        advice: 'cut',
    },
    'todo_write': {
        title: '维护待办清单',
        description: '记录并更新复杂编程任务的步骤进度清单。',
        advice: 'cut',
    },
    'job_list': {
        title: '查看后台任务列表',
        description: '列出当前正在运行的后台进程任务。',
        advice: 'cut',
    },
    'job_output': {
        title: '读取后台任务输出',
        description: '获取指定后台进程的最新日志输出。',
        advice: 'cut',
    },
    'job_kill': {
        title: '终止后台任务',
        description: '强制结束正在运行的指定后台进程。',
        advice: 'cut',
    },
    'create_goal': {
        title: '创建长期目标',
        description: '开启多轮自主推进的 Goal 目标追踪任务。',
        advice: 'cut',
    },
    'get_goal': {
        title: '查看目标进度',
        description: '读取当前 Goal 目标的状态与检查点。',
        advice: 'cut',
    },
    'update_goal': {
        title: '更新目标状态',
        description: '修改 Goal 目标的完成进度或子任务状态。',
        advice: 'cut',
    },
    'schedule_create': {
        title: '创建定时任务',
        description: '新建一次性定时提醒或周期性自动化任务。',
        advice: 'optional',
    },
    'schedule_list': {
        title: '查看定时任务列表',
        description: '列出当前已设置的全部定时/自动化任务。',
        advice: 'optional',
    },
    'schedule_view': {
        title: '查看定时任务详情',
        description: '查看指定定时任务的配置与执行历史。',
        advice: 'optional',
    },
    'schedule_edit': {
        title: '修改/取消定时任务',
        description: '调整已有定时任务的触发时间、内容或将其删除。',
        advice: 'optional',
    },
    'subagent': {
        title: '启动子智能体',
        description: '派发一个后台子 Agent 并行处理独立子任务。',
        advice: 'cut',
    },
    'subagent_fork': {
        title: '分叉子智能体',
        description: '基于当前对话上下文分叉出新的子 Agent。',
        advice: 'cut',
    },
    'list_agents': {
        title: '查看子智能体列表',
        description: '列出当前正在运行或已派发的子 Agent 状态。',
        advice: 'cut',
    },
    'list_subagent_models': {
        title: '查询子智能体可用模型',
        description: '查看允许分配给子 Agent 使用的模型列表。',
        advice: 'cut',
    },
    'send_message': {
        title: '给子智能体发消息',
        description: '向运行中的子 Agent 发送指令或补充信息。',
        advice: 'cut',
    },
    'wait_agent': {
        title: '等待子智能体完成',
        description: '阻塞等待指定后台子 Agent 返回最终执行结果。',
        advice: 'cut',
    },
    'workflow': {
        title: '编排多步工作流',
        description: '运行多 Agent 协同编排的自动化工作流脚本。',
        advice: 'cut',
    },
    'plugin_manager': {
        title: '插件管理工具',
        description: '允许模型查询、安装或管理 DSH 插件。',
        advice: 'cut',
    },
    'cordis_inspect': {
        title: 'Cordis 容器自检',
        description: '供开发者诊断 DSH 内部插件与服务运行状态。',
        advice: 'cut',
    },
};
export const BUILTIN_GLOSSARY_COUNT = Object.keys(BUILTIN_GLOSSARY).length;
/**
 * Resolve plain-Chinese glossary metadata for any prompt block, injection, or tool.
 * Automatically provides smart fallback for unknown / third-party plugin items.
 */
export function resolveGlossaryMeta(name, fallbackText) {
    const exact = BUILTIN_GLOSSARY[name];
    if (exact)
        return exact;
    const firstLine = typeof fallbackText === 'string'
        ? fallbackText
            .split(/\r?\n/)
            .map(l => l.trim())
            .find(l => l.length > 0 && !l.startsWith('<') && !l.startsWith('#'))
        : undefined;
    const summary = firstLine
        ? (firstLine.length > 72 ? `${firstLine.slice(0, 72)}...` : firstLine)
        : '来自第三方插件或自定义配置的扩展内容，可按实际需要开关。';
    return {
        title: name,
        description: summary,
        advice: 'optional',
        isCustom: true,
    };
}
//# sourceMappingURL=glossary.js.map