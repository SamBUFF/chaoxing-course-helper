# chaoxing-course-helper

[![license: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![Node](https://img.shields.io/badge/Node-22%2B-339933?logo=node.js&logoColor=white)](#1-环境与安装首次配置)

> 超星学习通 / 泛雅课程全流程自动化 **Agent Skill** —— 自动完成章节视频、PPT/PDF 课件、章节测验与空白小节，并核查独立作业与考试，让整门课目录**稳妥点亮全部绿勾**。

本项目遵循 Agent Skills 规范，供 [WorkBuddy](https://www.workbuddy.cn)、Claude Code、Antigravity、Cursor 等支持 Skill 的 AI Agent 加载调用（非独立桌面软件）。**不接触账号密码**，直接复用你本地已登录的浏览器完成学习操作。

---

## 功能一览

- **音视频与课件任务点**：最高 `2x` 倍速静音真播，后台焦点保活（不抢鼠标窗口）；遇到限速 CDN 自动切换官方公网线路；PPT / PDF 自动走完阅读流程。
- **章节测验与简答题**：自动截图识别混淆字体（`font-cxsecret`）题面，支持单选、多选、判断与简答题作答；针对多选计分规则与常见判断题陷阱稳健答题，并内置**劳动教育、思想道德与法治、大学生心理健康教育、形势与政策**四门通识课已核验参考库。
- **全绿补齐与收尾核查**：自动访问无任务点的空白小节（将目录橙色 `0` 变为绿勾），收尾独立核查「作业列表」与「考试列表」，避免章节全绿却漏交课后作业。
- **省心运行保障**：内置本地 CDP 中继免去浏览器反复弹窗授权；浏览器重启后自动找回原学习页续跑；每次开工前自动检查版本更新（断网或超时自动跳过，绝不阻塞）。

## 安全与风控底线

1. **只真播，不秒刷**：严格按平台允许上限（`≤ 2x`）真实播放，不跳进度、不伪造接口上报，规避「学习异常」记录。
2. **默认不自动交卷**：除非你在指令中明确要求「完成 / 提交 / 交掉」，否则测验仅填涂保存草稿，留给你人工复核。
3. **不覆盖历史成绩**：已交卷测验默认不触发重做，防止覆盖已有高分。
4. **单标签页串行**：同一账号并行打开多个章节页会触发超星「多终端登录」风控，脚本全程单学习页串行推进。

---

## 1. 环境与安装（首次配置）

### 第一步：准备 Node.js 与浏览器调试开关

1. 安装 **Node.js 22+**。
2. 打开 **Chrome** 或 **Edge** 并登录超星学习通。
3. 在浏览器地址栏访问 `chrome://inspect/#remote-debugging`（Edge 访问 `edge://inspect/#remote-debugging`），勾选 **Allow remote debugging for this browser instance**。

### 第二步：安装前置依赖 `web-access`

本 Skill 依赖 [`web-access`](https://github.com/eze-is/web-access) 连接本地浏览器调试端口。将其安装到你的 Skills 目录后，运行以下命令确认输出包含 `browser: ok`：

```bash
# 以 WorkBuddy 为例；其他工具请替换为下方目录表中的路径
node "$HOME/.workbuddy/skills/web-access/scripts/check-deps.mjs"
```

### 第三步：安装本 Skill

**方式 A：下载 Release 安装包（推荐，无需 Git）**

1. 前往 [Releases](https://github.com/SamBUFF/chaoxing-course-helper/releases/latest) 下载 `chaoxing-course-helper-v<版本>.zip`（Windows）或 `.tar.gz`（macOS / Linux）。
   > 请下载带版本号的发布包，不要下载 GitHub 自动生成的 `Source code`（目录名带版本号会导致识别异常）。
2. 解压后得到 `chaoxing-course-helper` 文件夹（打开第一层应直接看到 `SKILL.md`），将其拖入对应 Agent 的 Skills 目录并重开会话即可。

**方式 B：Git 克隆（方便后续 `git pull` 更新）**

```bash
git clone https://github.com/SamBUFF/chaoxing-course-helper.git \
  "$HOME/.workbuddy/skills/chaoxing-course-helper"
```

**常见 Agent 的 Skills 目录对照：**

| Agent 工具 | Skills 目录路径 |
|---|---|
| WorkBuddy | `~/.workbuddy/skills/` |
| Claude Code | `~/.claude/skills/` |
| Antigravity | `~/.gemini/config/skills/` |
| DSH | `~/.dsh/skills/` |

---

## 2. 快速开始（复制话术给 Agent）

在已登录的浏览器中打开目标课程首页，复制地址栏完整链接（形如 `https://mooc2-ans.chaoxing.com/mooc2-ans/mycourse/stu?...`），把下面这段话发给 Agent：

```text
用 chaoxing-course-helper 完成这门课：
<粘贴课程页链接>

把章节视频、PPT/PDF 文档任务点、章节测验、课后作业都做完，
最后汇报：任务点 N/M 前后对比、每个测验的分数、每题答案与一句考点。
```

### 按需切换模式

替换话术中的要求，即可灵活控制执行范围与交卷策略：

| 你的需求 | 话术怎么改 | 实际效果 |
|---|---|---|
| **只填答案，自己检查后再交** | 改为「**学完视频和文档，测验只填答案不交卷**」 | 刷完音视频与课件，测验填好草稿但**不点提交** |
| **只刷视频与课件，不动测验** | 改为「**把视频和 PPT/PDF 学完，章节测验先别动**」 | 仅完成音视频与文档任务点，跳过所有测验 |
| **只学指定章节** | 改为「**只完成第 X 章（或 X.Y 小节）的任务点**」 | 定向处理指定章节，适合分批学习 |
| **只查进度，先不开跑** | 改为「**只读核查当前进度与待办清单，先别开跑**」 | 仅输出 `N/M` 进度与待办列表，不产生学习记录 |
| **收尾查漏** | 改为「**核查这门课有没有漏掉的作业和考试**」 | 单独检查独立作业列表与考试列表 |

---

## 工作流程（Agent 自动执行）

发出指令后，Agent 会按以下顺序自动推进，无需你手动敲脚本：

1. **版本自检**：查询 GitHub 是否有新版（发现更新会弹窗/终端提示先更新；断网或超时直接按本地最新继续）。
2. **启动本地中继**：后台运行 `relay.mjs` 复用单条调试长连接，避免每跑一步浏览器都弹「允许调试」。
3. **解析与摸底**：初始化课程参数，读取平台「已完成任务点 `N/M`」并生成待办清单。
4. **刷章节任务点**：单标签页串行推进——视频静音 `2x` 真播（遇慢速线路自动切其他官方公网 CDN），课件自动走完阅读流程。
5. **测验读题作答**：对混淆字体客观题按需抽样截图读题，判断题直读明文，简答题写入 UEditor 编辑器；按你的指令保存草稿或提交。
6. **补绿勾与收尾核查**：逐节打开无任务点的空白小节让目录全绿，最后核查独立的「作业列表」与「考试列表」。

---

## 常见问题

| 现象 | 原因与处理方式 |
|---|---|
| 浏览器反复弹出「允许调试」确认框 | 本地 CDP 中继未启动。由 Agent 或手动后台运行一次 `relay.mjs` 即可免去重复授权 |
| 日志卡住不动，但进程还活着（执行超时） | 同一账号同时打开了多个章节页，触发「多终端登录」风控。关闭多余章节页并将工作页跳回课程首页即可 |
| 视频显示 `2x` 但进度很慢，甚至 `timeout` | 当前公网 CDN 线路限速。脚本会自动检测并切换其他官方公网线路（日志带 `⇄` 标记）；切勿手动拖进度或改高倍速 |
| 浏览器重启后旧标签页 ID 失效 | 重启中继后直接重跑 `verify` 或 `run`，脚本会自动找回并接管同课程已打开的学习页，无需手改状态文件 |
| 刚跑完显示 `138/139`，但提示剩余 `0` 个任务点 | 页面完成状态回写有短暂延迟。立即运行一次 `drive.mjs verify` 刷新即可，无需重跑整门课 |
| 测验提交后显示「待批阅」 | 试卷含简答/论述题，需等待教师人工批阅；任务点已计入完成，无需重做 |
| `dump` 显示 `mode:view`，但页面仍写「待完成」 | 该测验为纯简答题（无客观选项可解析），并非已交卷；截图确认输入框后用 `filltext` 写入即可 |
| 补空白小节（`visit`）中途超时退出 | 待访问小节较多（如 25+ 节）时超过前台默认时限。改为后台执行即可；已访问过的小节绿勾已生效 |

---

## 进阶参考：手动命令与目录结构

日常由 Agent 自动调用；如需手动调试，可在任意工作目录执行（运行状态与日志保存在当前目录 `./.chaoxing/`）：

```bash
SK="$HOME/.workbuddy/skills/chaoxing-course-helper"

node "$SK/scripts/check-update.mjs"              # 检查 GitHub 新版本（失败自动回退）
node "$SK/scripts/relay.mjs"                     # 常驻本地 CDP 中继（免重复授权）
node "$SK/scripts/drive.mjs" init "<课程URL>"    # 解析课程参数并建立工作标签页
node "$SK/scripts/drive.mjs" verify              # 统计已完成任务点 N/M 与待办清单（进度唯一真值）
node "$SK/scripts/drive.mjs" run                 # 刷章节音视频与课件（支持 --only / --max / --pass）
node "$SK/scripts/drive.mjs" visit               # 访问无任务点小节补绿勾
node "$SK/scripts/quizcard.mjs" open <kid>       # 打开指定小节的章节测验
node "$SK/scripts/quizcard.mjs" shot all         # 测验截图（应对题面字体混淆）
node "$SK/scripts/quizcard.mjs" fill ans.json    # 填涂客观题，如 {"1":"D","6":"AC","9":"对"}
node "$SK/scripts/quizcard.mjs" filltext 1 a.txt # 简答题写入富文本
node "$SK/scripts/quizcard.mjs" submit --yes     # 提交章节测验（不可逆）
node "$SK/scripts/course-todo.mjs"               # 核查独立作业列表与考试列表
node "$SK/scripts/chaoxing.mjs" works            # 独立作业列表（work/list）拉题与作答流程
```

```text
chaoxing-course-helper/
├── SKILL.md                          # Agent 主指令与标准作业流程（SOP）
├── VERSION                           # 当前语义化版本号
├── CHANGELOG.md                      # 版本更新日志
├── package.json                      # 元数据与测试入口（零第三方依赖）
├── scripts/
│   ├── check-update.mjs              # 开工前版本自检与弹窗提示
│   ├── relay.mjs                     # 本地 CDP WebSocket 常驻中继
│   ├── drive.mjs                     # 章节初始化、进度核验、音视频/课件驱动、CDN 切换、补访问
│   ├── quizcard.mjs                  # 章节测验开卡、截图、填涂、简答写入、提交与回读
│   ├── course-todo.mjs               # 独立作业与考试入口核查
│   ├── chaoxing.mjs                  # 独立作业列表拉题、作答、交卷与答案回读
│   ├── lib-cdp.mjs                   # 底层 CDP 连接、中继回落与工作标签页接管
│   └── lib-cdn.mjs                   # 公网 CDN 线路选择与慢速判定逻辑
├── references/
│   ├── chaoxing-dom.md               # 超星页面 DOM 结构与反作弊约定参考
│   ├── labor-course-bank.md          # 《劳动教育》已核验题库
│   ├── ideology-law-bank.md          # 《思想道德与法治》已核验题库
│   ├── mental-health-bank.md         # 《大学生心理健康教育》已核验题库
│   └── politics-course-bank.md       # 《形势与政策》已核验要点与判断陷阱清单
└── tests/                            # Node 内置单元测试（node --test）
```

---

## 更新日志与免责声明

- 历史版本记录见 [CHANGELOG.md](CHANGELOG.md)。
- **免责声明**：本项目仅供**个人学习效率辅助与技术研究**使用。部分院校或平台对自动化辅助工具存在管理规定，请在使用前自行确认相关规范，账号、成绩及相关后果由使用者自行承担。

[MIT](LICENSE) © 2026 SamBUFF
