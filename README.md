# chaoxing-course-helper

[![license: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![Node](https://img.shields.io/badge/Node-22%2B-339933?logo=node.js&logoColor=white)](#安装与前置准备)

> 超星学习通 / 泛雅课程全流程自动化 **Agent Skill**：开工前先查 GitHub 更新，视频按平台允许倍速真播到达标（慢线路自动切换）、PPT/PDF 文档任务点走完阅读流程、章节测验截图读题与作答（含简答题）、空白小节补绿勾，以及作业/考试收尾核查，最终让整门课目录**全部显示绿勾**。

遵循 Agent Skills 规范，供 [WorkBuddy](https://www.workbuddy.cn)、Claude Code、Cursor、Antigravity 等支持 Skill 的 AI Agent 加载使用（不是独立开箱即用的桌面程序）。

---

## 核心能力

- **开工前版本自检**：先查询 GitHub 上的最新 `VERSION`，发现新版时终端提示并弹系统提示（Windows 消息框可打开更新日志），先更新再开工；断网、超时、限流等查询失败情况一律按本地已是最新继续，不弹窗、不阻塞任务
- **视频真播到达标**：自动逐节切换标签页、最高 2x 倍速真实播放，内置后台焦点保活（不跳进度、不伪造上报）；检测到当前公开 CDN 线路限速时，自动调用播放器官方 `selectCDN()` 换线路
- **工作 tab 恢复**：浏览器重启导致旧调试 tab id 失效时，自动接管同课程已打开的 `studentstudy` 学习页，避免误建重复 tab；平台已记录的进度以 `verify` 为准（接管后仍会按流程重新导航，不承诺保留播放器内的本地位置）
- **文档任务点阅读**：自动触发 PPT / PDF 阅读完成流程并校验任务点状态
- **章节测验与简答题**：针对超星题面字体混淆（`font-cxsecret`）自动逐题截图由 Agent 视觉读题，支持单选 / 多选 / 判断 / UEditor 简答题填写；**默认不交卷**，仅在明确指令下提交
- **省 Vision 的读题策略**：截图渲染出来是正常汉字，一张图约含 3.5 题，25 题测验只需看 `q1 / q5 / q9 / q13` 四张；判断题题干在 DOM 里本就是明文，直接读不截图
- **按计分规则作答**：多选"少选给部分分、错选一项直接 0 分"，因此拿不准时只勾高置信项；判断题专防"数字 / 顺序对调 / 日期 / 出处错配 / 绝对化"五类陷阱
- **空白小节补绿勾**：自动打开无任务点的橙色 `0` 小节，让课程目录全绿
- **收尾全面核查**：独立核查「作业列表」与「考试列表」，避免章节全绿但漏交课后作业
- **内置常见通识课参考库**：`references/` 已内置劳动教育、思想道德与法治、大学生心理健康教育三门课的已核验题库（其他课程亦可自动截图读题作答）

---

## 安装与前置准备

### 前提条件

- **Node.js 22+**
- **Chrome / Edge 浏览器**：提前登录超星学习通，并在浏览器地址栏打开 `chrome://inspect/#remote-debugging`（Edge 为 `edge://inspect/#remote-debugging`），勾选 **Allow remote debugging for this browser instance**。

### 1. 安装前置 Skill（必需）：`web-access`

本 Skill 不接触账号密码，复用你已登录浏览器的调试端口。请先安装 [`web-access`](https://github.com/eze-is/web-access) 并验证环境：

```bash
node "$HOME/.workbuddy/skills/web-access/scripts/check-deps.mjs"
# 确认输出包含 browser: ok
```

### 2. 安装本 Skill

**方式 A：下载 Release 安装包，解压后直接拖入（无需 git）**

1. 打开 [Releases](https://github.com/SamBUFF/chaoxing-course-helper/releases/latest)，下载 `chaoxing-course-helper-v<版本>.zip`（Windows）或 `.tar.gz`（macOS / Linux）。
2. 解压，得到第一层就是 `SKILL.md` 的 `chaoxing-course-helper` 文件夹（不要用 GitHub 自动生成的 “Source code” 压缩包，它的目录名带版本号）。
3. 把整个 `chaoxing-course-helper` 文件夹拖进你的 skills 目录（如 `~/.dsh/skills/`、`~/.workbuddy/skills/`、`~/.claude/skills/`），重开会话即可使用。

**方式 B：git clone（便于 `git pull` 更新）**

```bash
# WorkBuddy 目录示例（其他 Agent 请替换为对应的 skills 目录，如 ~/.claude/skills 或 ~/.gemini/config/skills）
git clone https://github.com/SamBUFF/chaoxing-course-helper.git \
  "$HOME/.workbuddy/skills/chaoxing-course-helper"
```

### 3. 开工前版本检查（Agent 自动执行）

Skill 规定每次新会话、第一次课程操作前先查更新：

```bash
node "$HOME/.workbuddy/skills/chaoxing-course-helper/scripts/check-update.mjs"
```

- 远端版本更高：按提示先 `git -C "$SK" pull --ff-only` 更新并重读 `SKILL.md`，再开工；
  - 脚本还会弹系统提示（Windows 为消息框，点「是」打开更新日志；macOS 为系统对话框，Linux 用 `notify-send`），无桌面环境则只保留终端文字；`CX_UPDATE_POPUP=0` 可关闭弹窗；
- 已是最新：直接开工；
- 无法查询（断网、超时、限流、非 2xx、版本号格式无效）：按本地已是最新继续，**不报错阻塞**。

### 4. 启动 CDP 中继（建议）

Chrome 对每次新建的调试 WebSocket 连接都会弹出「允许调试」。建议后台常驻本地中继（Agent 执行时也会按需检查，或可提前手动启动）：

```bash
node "$HOME/.workbuddy/skills/chaoxing-course-helper/scripts/relay.mjs"
```

---

## 使用方法（复制话术给 Agent）

在浏览器中打开目标课程目录页，复制地址栏完整链接（形如 `https://mooc2-ans.chaoxing.com/mooc2-ans/mycourse/stu?...`），把下面这段话发给 Agent 即可：

```text
用 chaoxing-course-helper 完成这门课：
<粘贴课程页链接>

章节视频、PPT/PDF 文档任务点、章节测验、课后作业都做掉，
做完报「任务点 N/M 前后对比」「每个测验的分数」「每题答案 + 一句考点」。
```

### 常用玩法切换

只需替换上面话术中的要求，即可控制自动化范围与提交策略：

| 替换写法 | 实际效果 |
|---|---|
| 「完成」→「学完（只填答案，不交卷）」 | 刷完视频/文档并填好测验答案，**不提交**由你人工复核 |
| 「把视频和文档学完，章节测验先不要动」 | 只刷视频与 PPT/PDF 任务点，不碰测验 |
| 「只学习第 X 章（或指定小节）的任务点」 | 定向完成指定章节，适合分批学习 |
| 「只读核查当前进度与待办，先别开跑」 | 仅输出 `N/M` 进度与待办清单，不产生学习操作 |
| 「核查这门课有没有漏掉的作业和考试」 | 仅做作业列表与考试列表收尾核查 |

---

## 脚本命令参考

> 日常使用时由 Agent 自动调用；如需手动调试，可在任意工作目录执行（运行状态与产物统一保存在当前目录的 `./.chaoxing/`）：

```bash
SK="$HOME/.workbuddy/skills/chaoxing-course-helper"

node "$SK/scripts/drive.mjs" init "<课程URL>"    # 解析课程参数并建立工作 tab
node "$SK/scripts/drive.mjs" verify              # 统计已完成任务点 N/M + 待办清单（进度唯一真值）
node "$SK/scripts/drive.mjs" run                 # 刷章节任务点（视频慢自动切官方线路，支持 --only / --max / --pass）
node "$SK/scripts/drive.mjs" visit               # 逐个访问空白小节补绿勾
node "$SK/scripts/quizcard.mjs" open <kid>       # 打开指定小节的章节测验
node "$SK/scripts/quizcard.mjs" shot all         # 逐题截图读题（应对字体混淆）
node "$SK/scripts/quizcard.mjs" fill ans.json    # 填涂客观题，如 {"1":"D","6":"AC","9":"对"}
node "$SK/scripts/quizcard.mjs" filltext 1 a.txt # 简答题写入 UEditor 文本
node "$SK/scripts/quizcard.mjs" submit --yes     # 提交测验（不可逆）
node "$SK/scripts/course-todo.mjs"               # 核查独立作业列表 + 考试列表
node "$SK/scripts/check-update.mjs"              # 查 GitHub 是否有新版本（查不到按本地最新）
```

---

## 目录结构

```text
chaoxing-course-helper/
├── SKILL.md                          # Agent Skill 主指令与工作流规范
├── VERSION                           # 语义化版本号（开发期更新检查用）
├── CHANGELOG.md                      # 更新日志
├── package.json                      # 测试与版本元数据（无第三方依赖）
├── scripts/
│   ├── check-update.mjs              # 开工前查 GitHub 新版本；查询失败按本地最新回退
│   ├── relay.mjs                     # 本地 CDP 常驻中继（免去反复弹窗授权）
│   ├── drive.mjs                     # 课程初始化、进度核验、任务点驱动、自适应切换官方 CDN 线路、补访问
│   ├── quizcard.mjs                  # 章节内测验的开卡、截图、填涂、简答写入、提交与结果回读
│   ├── course-todo.mjs               # 课程独立作业与考试入口核查
│   ├── chaoxing.mjs                  # 作业列表（work/list）拉题、作答、交卷与标准答案抓取
│   ├── lib-cdp.mjs                   # 底层 CDP 连接、中继回落与旧工作 tab 自动接管
│   └── lib-cdn.mjs                   # 公开 CDN 线路选择与慢速判定（单测覆盖）
├── tests/                            # Node 内置测试（更新检查、CDN、tab 恢复、中继断线重连）
└── references/
    ├── chaoxing-dom.md               # 超星页面 DOM 结构与选择器参考
    ├── labor-course-bank.md          # 劳动教育课已核验参考题库
    ├── ideology-law-bank.md          # 思想道德与法治已核验参考题库
    ├── mental-health-bank.md         # 大学生心理健康教育已核验参考题库
    └── politics-course-bank.md       # 形势与政策（2026 下）已核验要点 + 判断题陷阱清单
```

---

## 硬边界（风控与安全原则）

1. **视频只真播**：倍速上限 `2x`（设 `4x` 会被平台重置并暂停）；不跳进度、不伪造上报接口。
2. **默认不交卷**：`submit` 必须显式 `--yes`，只有用户明确说「完成 / 提交 / 交掉」才提交。
3. **不覆盖已有成绩**：重做会覆盖历史成绩，未要求提分时不触发重做。
4. **单账号单章节页串行**：同一账号同时打开两个章节页会触发「多终端登录」风控，导致视频中断且警告页 JS 永久挂起。
5. **章节全绿 ≠ 整门课完成**：作业列表与考试为独立入口，收尾阶段必须核查。

---

## 常见踩坑

| 现象 | 原因与处理 |
|---|---|
| 日志停但进程活着，`/eval` 超时 | 触发多终端登录风控。把工作 tab 导航回课程首页，关闭并行的其他章节 tab |
| 视频设为 2x 但 30 秒只前进十几秒，最后 `timeout` | 多半是当前公开 CDN 线路限速。2026-12-15 实测 `公网1(s2)` 约 157 KB/s、切到 `公网2(s1)` 约 883 KB/s 后恢复约 2x；新版 `drive.mjs` 会自适应切换并打 `⇄` 日志。不要 seek 或改倍速 |
| 浏览器重启后旧 `worker-tab` id 失效 | 重起中继后直接重跑 `verify`/`run`。`lib-cdp.mjs` 会自动接管同课程仍打开的 `studentstudy` 页，不手工改 `worker-tab.txt` |
| `run` 收工显示 138/139 但剩余 0 个任务点 | 目录 DOM / 完成标记回写延迟。马上重跑 `drive.mjs verify`，以它为准，不要重跑整门课 |
| `dump` 显示 `mode:view` 但页面写「待完成」 | 纯简答题无客观选项可解析，**并非**已提交。用 `shot 1` 确认 UEditor 后用 `filltext` 作答 |
| 提交结果页显示「待批阅」 | 含简答/论述题需等待教师批阅，任务点已计完成，无需重做 |
| 页面提示「未就绪」 | `#iframe` 偶发加载慢，重跑一次同一命令即可 |
| 截图题干被吸顶头遮挡 | 请使用 `quizcard.mjs shot`，不要直接调用裸 `Page.captureScreenshot` |
| `visit` 被 SIGTERM / 没有任何日志 | 25+ 个待访问小节要跑几十秒到几分钟，前台默认 120s 超时被砍。改用后台执行；访问实效已落地，再跑一次显示「待访问 0 个」但绿勾已刷新 |
| 拼图后视觉读题全是乱码 | 多张竖拼会被模型 downscale 到看不清字。一图一调用，只挑 `q1 / q5 / q9 / q13` |

---

## 更新日志

见 [CHANGELOG.md](CHANGELOG.md)。

---

## 免责声明

仅供**个人学习效率辅助与技术研究**用途。部分院校或平台对自动化辅助工具存在管理规定，请在使用前自行确认相关规范，账号、成绩与相关后果由使用者自行承担。

[MIT](LICENSE) © 2026 SamBUFF
