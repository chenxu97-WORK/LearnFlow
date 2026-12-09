# LearnFlow

面向部门培训和个人备考的本地学习工作台。LearnFlow 把资料整理、题目练习、错题复习和学习记录放在同一个课程空间中，适合需要保留原始资料、练习过程和复习依据的学习场景。

项目默认在本机运行。学习资料、答题记录和模型结果保存在本地数据库，模型调用需要用户主动配置并确认。

## 功能

- **课程与资料**
  - 按培训主题或考试科目管理课程
  - 导入 PDF、TXT、Markdown 和常见图片
  - 保留原始文件、提取文本和资料来源
  - 使用 PDF.js 在应用内阅读 PDF
  - 支持资料搜索、批量导入、资料删除和导入进度恢复
- **题目训练**
  - 支持章节练习、整卷练习、限时模拟和继续上次练习
  - 提交前隐藏参考答案，提交后显示答案、解析、知识点和来源
  - 记录犹豫题、错题和待核对题目
  - 生成连续的 B/T 题目编号和课程档案
- **复习与统计**
  - 根据错题和犹豫记录生成复习队列
  - 查看课程学习情况、正确率和知识点表现
  - 导出 Anki TSV 和完整课程备份
- **资料问答**
  - 对讲义选中内容提问
  - 按页梳理重点、保存笔记和反馈
  - 从当前课程题库推荐相关练习
  - 保留来源和内容指纹，资料更新后提示重新核对
- **本地识别与模型接入**
  - 可选使用 PaddleOCR 识别扫描资料
  - 可选接入 Qwen4-Max 和 DeepSeek v4.1 Flash
  - 凭据保存在本机 `.local/`，不会进入版本库或课程备份

## 快速开始

### 环境要求

- Node.js 24 或更高版本
- pnpm
- Windows 用户可选安装 PowerShell 7

### 安装和启动

```powershell
pnpm install
pnpm start
```

`pnpm start` 会先构建前端，再启动本地服务。直接启动时默认访问 <http://127.0.0.1:47831>。

Windows 也可以使用启动脚本。脚本默认使用端口 `47833`。

```powershell
pwsh -File 启动学习.ps1
pwsh -File 启动学习.ps1 -Port 47831
```

直接启动时可以使用 `STUDY_PORT` 修改端口。

```powershell
$env:STUDY_PORT = "47831"
pnpm start
```

### 首次使用

1. 打开“培训主题与备份”，创建或选择课程。
2. 打开“我的资料”，添加讲义、习题或答案文件。
3. 等待资料整理完成后，从首页开始推荐练习，或在“测试题库”中选择题目。
4. 提交后查看解析，在“错题与复习”中继续复习。

## 可选配置

### PaddleOCR

扫描 PDF 或图片需要额外安装本地 OCR 环境。项目脚本会创建隔离的 Python 3.12 环境并安装 PaddleOCR。

```powershell
pwsh -File scripts/setup-paddle-ocr.ps1
```

首次识别时可能需要从 ModelScope 下载模型。若项目找不到 Python，可以显式指定 Python 3.12 的路径。

```powershell
pwsh -File scripts/setup-paddle-ocr.ps1 -BasePythonPath "C:\Python312\python.exe"
```

也可以设置 `PADDLE_OCR_PYTHON`，让后端使用已有的 Python 可执行文件。OCR 结果需要对照原 PDF 核验。

### 模型接入

模型功能是可选能力。复制示例配置到本地目录，再填写真实应用 ID。

```powershell
New-Item -ItemType Directory -Force .local
Copy-Item models.env.example .local/models.env
```

模型配置说明和连通性检查见 [模型接入说明](docs/模型接入.md)。

```powershell
node scripts/check-models.mjs
node scripts/check-models.mjs qwen4-max
node scripts/check-models.mjs deepseek-v4.1-flash
```

模型调用从后端发起。页面会在发送前展示实际文本并要求确认，模型输出只作为待核对的学习建议，不会自动修改题库答案、成绩或学习记录。

## 常用操作

### 资料和练习

资料导入后可以在资料详情中查看提取文本、题目完整性和来源。题目缺少答案、解析不完整、图表无法识别或存在计算疑点时，会进入待核对状态，并暂停自动推荐。

练习页面在提交前只显示题干、选项和出处。提交后才显示参考答案和解析。已完成的练习会进入学习记录，并参与后续复习安排。

### 命令行

命令行与网页端共用同一份本地数据库。

```powershell
node app/cli.mjs home
node app/cli.mjs courses
node app/cli.mjs audit
node app/cli.mjs search 关键词 --course economics
node app/cli.mjs report --course economics
node app/cli.mjs schedule --course economics
node app/cli.mjs help
```

需要迁移已有中级经济师资料时，可以使用迁移脚本。脚本会先备份数据库和课程档案，并按文件内容去重。

```powershell
node app/migrate-economics.mjs "D:\浏览器"
```

## 数据和备份

运行时数据默认位于以下位置。

| 路径 | 内容 |
| --- | --- |
| `.local/study.sqlite` | 课程、题库、资料索引、练习、笔记和反馈 |
| `.local/uploads/` | 用户上传的原始资料 |
| `.local/models.env` | 模型接入凭据 |
| `学习档案/课程/<课程ID>/` | 课程档案、题库、批次和学习事件 |

`.local/`、`tests/` 和 `tmp/` 默认不进入版本库。`学习档案/` 保存本地历史学习数据，也不作为应用源码发布。

“培训主题与备份”可以导出当前课程或全部课程的 `.json.gz` 完整备份。备份包含原始资料、题库、练习、草稿、AI 结果、笔记和反馈，不包含模型凭据和模型调用日志。恢复操作会创建新课程，原课程会保留。

## 项目结构

```text
app/                  启动入口、命令行兼容入口和静态资源
backend/api/          HTTP 服务和路由
backend/modules/      培训、资料、题目、练习、复习和备份业务
backend/platform/     SQLite、模型网关、OCR 等共用技术能力
frontend/src/         React 和 Ant Design 前端
contracts/             API 文档和 JSON Schema
docs/                  设计说明、接入说明和备份规则
exam-study-coach/      题目训练相关 Skill
scripts/               启动、迁移、OCR 和检查脚本
```

业务代码按领域放在 `backend/modules/`。`app/` 保留为现有启动和兼容入口，新业务实现应优先放入后端模块或平台能力目录。

## 开发和检查

```powershell
pnpm run build:frontend
pnpm test
pnpm run test:browser
pnpm run test:materials-browser
pnpm run test:qa-browser
```

测试文件只用于本地验证，不属于运行时功能。

更多页面设计约束见 [前端设计系统](docs/前端设计系统.md)，资料问答流程见 [资料问答说明](docs/资料问答.md)，备份格式见 [完整备份说明](docs/完整备份.md)。

## 当前边界

- 当前交付目标是桌面网页端，手机端专项适配暂未展开。
- 论文和报告写作尚未实现，后续应作为独立业务模块设计。
- OCR、模型生成和题目解析都需要人工核对，不能替代教材或原始试卷校验。
- 模型接入依赖组织内部网关和有效应用凭据，未配置时资料整理、练习和复习等本地功能仍可使用。
