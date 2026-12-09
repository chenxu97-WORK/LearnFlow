# 前后端接口约定（现状兼容版）

本文件是当前 `/api` 的共同参考。接口路径和行为以现有应用为准；补充或修改接口时，同时更新本文件与对应的服务端、前端调用。重点响应结构见 [api.schema.json](./api.schema.json)，由接口测试用 JSON Schema Draft 2020-12 与 Ajv 校验；schema 暂用于测试，不在运行时增加新的请求拦截或改变兼容行为。

## 通用约定

- API 使用同源 `/api/` 路径。课程资料、题目、练习、报告和导入接口按 `course` 隔离；未传时服务端使用当前课程。页面调用应显式携带目标课程，避免切换页面期间写入错误课程。启动信息、课程选择／创建、模型配置／固定连接检测和历史档案审计是全局入口，不按课程参数筛选。
- 普通读取使用 `GET`；新增、更新或执行操作使用 `POST`。请求参数以 JSON 对象传递，批量文件内容使用独立的二进制上传接口。
- 除 `GET` 外的请求必须带 `X-Study-Token`，令牌由 `/api/bootstrap` 返回。带有 `Origin` 请求头时，服务端还会校验来源。
- JSON 请求体上限为 43 MiB；批量导入的单文件原始上传上限为 30 MiB。资料文件单独上传时以 Base64 放在 JSON 的 `base64` 字段中。
- 错误响应为 `{ "error": "给学习者看的说明" }`；调试模式可额外返回 `detail`。不能把内部堆栈作为常规页面文案。
- 常规成功响应为 JSON。`/api/documents/:id/file` 返回原始文件；`/api/export` 根据 `format` 返回 JSON 备份、Markdown 报告或 Anki TSV。
- 答题过程中返回的练习题不得包含参考答案。参考答案仅可出现在明确的批改、核对或导出响应中。
- 批量处理中的每份文件分别报告状态；HTTP 上传成功只表示服务已接收该文件，不代表资料已整理完成或题目可练习。

## 接口清单

`:id`、`:batchId`、`:fileId` 分别是服务端返回的资源标识；`:questionId` 沿用现有 `T` 编号。课程业务接口支持 `?course=<课程ID>`，未传时回退到当前课程。

| 方法与路径                                 | 成功状态 | 请求参数／请求体                               | 成功响应与用途                                                                                                 |
| ------------------------------------------ | -------- | ---------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| `GET /api/bootstrap`                       | 200      | 无                                             | `{ token, activeCourse, courses }`；初始化页面与取得写入令牌。                                                 |
| `GET /api/platform/models`                 | 200      | 无                                             | `{ application, models: [{ id, name, configured, missing }] }`；仅返回配置是否齐全，不返回凭据或断言订阅有效。 |
| `POST /api/platform/models/:id/check`      | 200      | 空对象                                         | `{ provider, model, content, usage, callId }`；仅发送固定合成连接测试，不转发请求体里的消息。                  |
| `GET /api/home`                            | 200      | 无                                             | 首页所需课程、进度与练习摘要。                                                                                 |
| `POST /api/course`                         | 200      | 课程目标或设置字段                             | 更新当前课程设置。                                                                                             |
| `POST /api/course/select`                  | 200      | `{ id }`                                       | `{ id }`；选择并保存当前课程。                                                                                 |
| `POST /api/course/new`                     | 201      | `{ name? }`                                    | 新课程对象；新建培训课程。                                                                                     |
| `GET /api/questions`                       | 200      | 查询参数：筛选、关键词、页码等                 | 题目检索结果；练习列表不带参考答案。                                                                           |
| `GET /api/questions/:questionId`           | 200      | 无                                             | 可查看的题目详情。                                                                                             |
| `GET /api/questions/:questionId/archive`   | 200      | 无                                             | `{ file, text }`；读取关联历史档案文本。                                                                       |
| `POST /api/questions/import`               | 201      | `{ questions: [...] }`                         | 新导入题目结果；不代表已创建练习或学习记录。                                                                   |
| `POST /api/questions/:questionId/verify`   | 200      | 核对所需字段                                   | 更新题目核对结果。                                                                                             |
| `POST /api/questions/:questionId/metadata` | 200      | 题目分类或元数据字段                           | 更新题目元数据。                                                                                               |
| `POST /api/questions/:questionId/quality`  | 200      | 质量状态与核对信息                             | 更新质量状态。                                                                                                 |
| `POST /api/sessions`                       | 201      | `{ mode?, ids?, count? }`                      | 新练习及不含答案的题目；`count` 服务端限制为 1–100，缺省为 5。                                                 |
| `GET /api/sessions/:id`                    | 200      | 无                                             | 练习进度、草稿和当前题目；参考答案保持隐藏。                                                                   |
| `POST /api/sessions/:id/draft`             | 200      | `{ drafts, position }`                         | `{ id }`；保存答案草稿和题目位置，不计为已提交作答。                                                           |
| `POST /api/sessions/:id/submit`            | 200      | `{ drafts }`                                   | 完成后的批改结果。                                                                                             |
| `POST /api/sessions/:id/reflection`        | 200      | 复盘字段                                       | 保存该次练习的复盘记录。                                                                                       |
| `GET /api/schedule`                        | 200      | `view?=overview`                               | 默认返回复习队列。指定 overview 时另返回未完成复习和导出选项。                                                  |
| `GET /api/report`                          | 200      | `mode?`、`period?=all\|7\|30`                   | 当前课程学习报告。首页复用同一报告结构。                                                                       |
| `GET /api/audit`                           | 200      | 无                                             | 历史档案检查摘要。                                                                                             |
| `GET /api/documents`                       | 200      | 无                                             | 当前课程资料目录。                                                                                             |
| `POST /api/documents`                      | 201      | `{ name, base64, version? }`                   | 新资料对象；当前单资料上传格式。                                                                               |
| `GET /api/documents/search`                | 200      | `q`                                            | 资料搜索结果。                                                                                                 |
| `GET /api/documents/:id`                   | 200      | `section?`                                     | 资料详情、页面文本和可用候选内容。                                                                             |
| `GET /api/documents/:id/file`              | 200      | `view?=1`                                      | 原始文件流；PDF 可选择浏览器内查看。                                                                           |
| `POST /api/documents/:id/extract`          | 202      | `{ ocr? }`                                     | 任务信息；异步读取资料。                                                                                       |
| `POST /api/documents/:id/verify`           | 200      | `{ verified }` 及可选版本字段                  | 更新资料核对状态。                                                                                             |
| `POST /api/documents/:id/practice`         | 201      | `{ strategy?, section?, key? }`                | 从资料开始练习；题目不含参考答案。                                                                             |
| `POST /api/documents/:id/review`           | 200      | `{ key }`                                      | 返回指定候选题的核对内容。                                                                                     |
| `POST /api/documents/:id/candidate`        | 200      | 候选题确认字段                                 | 确认或处理候选题。                                                                                             |
| `POST /api/documents/:id/delete`           | 200      | 空对象                                         | 删除用户添加的资料及其文件；历史学习记录按业务规则保留。                                                       |
| `GET /api/imports`                         | 200      | 无                                             | 当前课程批量导入记录。                                                                                         |
| `POST /api/imports`                        | 201      | `{ files: [{ name, bytes, kind }], version? }` | `{ id, course, files, counts, ... }`；创建批次并返回每份文件的上传标识。                                       |
| `GET /api/imports/:batchId`                | 200      | 无                                             | 批次当前状态和逐文件处理结果。                                                                                 |
| `POST /api/imports/:batchId/files/:fileId` | 201      | `application/octet-stream` 原始文件字节        | 更新后的批次状态；单文件最大 30 MiB。                                                                          |
| `POST /api/imports/:batchId/action`        | 200      | `{ action, file?, answerDocument?, kind? }`    | 更新后的批次；操作为 `stop`、`retry`、`uploadFailed`、`pair` 或 `kind`。                                       |
| `GET /api/jobs`                            | 200      | 无                                             | 当前课程异步任务状态。                                                                                         |
| `GET /api/export`                          | 200      | `format?=json\|markdown\|anki`                 | 下载课程备份、Markdown 报告或 Anki TSV。                                                                       |
| `POST /api/backup/import`                  | 201      | 版本为 `1` 的备份对象                          | `{ id }`；导入为隔离的新课程，不覆盖原课程。                                                                   |

未匹配的 API 路径返回 `404 { error: "功能路径不存在" }`。未知业务异常对客户端统一返回通用错误说明；具体状态码和字段校验由服务端业务规则决定。

## 后续逐步补齐的契约

### 问老师的资料检索能力

单份讲义可继续使用`/api/training/documents/:id/qa?course=<id>`；多份讲义使用`/api/training/qa?course=<id>&documents=<id1>,<id2>`。两种路径都使用既有课程和写入令牌校验。多资料一次限1到5份，ID不得重复，且必须属于当前课程。`GET` 返回 `{ available, reason, provider, configured, revision }`，其中 `provider` 按模型管理页中“问老师回答与依据核对”的选择返回，不调用模型。三个模型化流程的默认模型保存为本机平台配置，不写入课程学习档案。资料不存在或跨课程返回404。练习状态不影响问答；试卷/答案/支持文件、带外传限制标识或尚无可读文字的资料不可提问。

`POST { action: "preview", question, image? }`：问题2—500字；可选图片为 PNG、JPEG 或 WebP 的 base64 data URL，解码后不超过5 MB。返回上述状态及 `{ question, fingerprint, sources: [{ sourceId, document, name, page, text }] }`，不回显图片。问题和片段做常见联系方式脱敏，仅在所选讲义内检索，最多6片段、每页最多2片段，不调用模型。指纹绑定课程、全部所选资料内容/版本、问题、图片摘要、检索结果和提示模板。

`POST { action: "ask", question, image?, fingerprint, consent: true }`：返回 `{ status: "answered"|"insufficient"|"uncertain", answer, explanation?, citations: [{ sourceId, document, name, page, quote }], question, revision, fingerprint, provider, model?, callId? }`。默认 Qwen4-Max 按图文消息接收图片；回答后仍另一次调用检查问题相关性和依据。仅描述图片可观察内容的回答可以没有讲义引用，课程事实仍须有可定位讲义依据。没有图片且无匹配片段时本地返回依据不足；模型拒答/存疑使用固定友好说明。引用允许定位时忽略OCR空格、换行与兼容字符差别，返回的quote始终取自当前原文。文档名、页码由服务端生成。二次核对降低风险，不保证模型输出绝对正确。

问老师面板按已确认原型直接发送：用户提交问题后，前端顺序调用 preview 和 ask，本次主动发送对应 `consent: true`，不再重复展示勾选确认。接口仍拒绝缺少该标志的调用。输入框支持选择、粘贴和拖入单张 PNG、JPEG 或 WebP 图片，单张不超过5 MB；练习中不发送图片。图片只在本次问答期间随请求传输，不写入课程档案或本地持久化对话。草稿和文字对话按课程存于当前浏览器，重新展开先检查回答引用的资料版本及练习状态。对话不纳入完整备份，页码和笔记纳入完整备份。

`/api/training/qa?course=<id>&scope=course` 支持当前课程全部讲义：每次从当前文档读取、排除试卷、答案、无可读文字及带外传限制标识的资料；有未提交练习时仍可直接提问和检索讲义，资料集版本参与指纹。显式 `documents=` 仍限1—5份并逐份检查。

preview / ask / source 可携带 `history: string[]`（最多4个问题，每个最多500字）与 `reference: { document, page, quote?, pageOnly? }`。引用必须属于所选课程和资料范围，存在于当前页原文中，quote 最多600字；不接受客户端编造的引用或页码。当前页优先检索，`pageOnly: true` 限定该页，其他问法可补充课程其他页的相关片段。历史问题仅帮助理解追问，不接受上一轮模型回答充当来源。历史与引用一起脱敏、绑定指纹，查看旧出处须提交同组参数。

### 阅读位置、按页笔记和相关练习

`GET /api/training/documents/:id/reading?course=<id>&page=<n>` 返回 `{ page, note: { text, revision, updatedAt }, related: { items, reason }, position }`，只对当前课程讲义开放；不存在页返回404。related 仅返回已核对题目的编号、考点和来源，不泄露答案。

`POST` 同路径接收 `{ page, note?, revision? }`。只传page更新阅读位置；保存笔记需传字符串note（最多4000字）及当前修订号，冲突409，成功修订号加1。笔记和位置保存在资料reading字段，关联资料完整备份与恢复，删除资料时一同删除。

`POST { action: "practice", page, question }` 重新确认该页相关题仍可练习，复用已有练习服务创建或恢复该题的活动练习。返回提交前隐藏答案的练习，不用模型生成题目，不在阅读操作中记录成绩。提交前助手只给本地固定审题方法；提交后完整讲解复用 `/api/training/sessions/:sessionId/questions/:questionId/ai`。

`POST { action: "source", question, fingerprint, sourceId, quote }`：重新检查课程、资料、版本和练习状态，返回 `{ name, page, text, quote, fileUrl }`。fileUrl仅在当前PDF原件存在时返回同源文件路径和页码片段；否则为null，提取文字仍可核对。客户端每10秒检查可用状态/资料修订，更新、删除或新开始练习后收起旧回答；点击出处和生成等待结束时也重新验证。资料更新返回409，删除或跨课程返回404。

ask 请求可选 `stream: true`，响应为 NDJSON；事件为 `draft`（text 是当前累计正文）、`checking`、`result`（answer 为最终结果）或 `error`（message）。缓存命中可直接返回 result。

生成与查看出处都不保存作答、题库或B/T。相同指纹的并发请求合并，成功结果在服务内存中最多缓存50项，30分钟内可复用，不写数据库或备份。失败不进入缓存。限流返回429及保留问题、稍后重试的说明，不自动重试。响应schema见[document-qa.schema.json](./document-qa.schema.json)，回归见`tests/document-qa.test.mjs`与`tests/document-qa-browser.mjs`。当前模型接入使用对话接口，资料采用本地中文检索，不依赖向量库。

### 完整备份

- `GET /api/backup/full?course=<id>&scope=current|all`：返回 `application/gzip`、下载名 `training-full-backup.json.gz`，默认当前课程。清单 `format: "department-training-backup", version: 2`，含 `createdAt, courses, blobs`；旧版 `/api/export` 不变。
- `POST /api/backup/preview`：原始 Gzip 字节，最大 128 MiB，沿用 CSRF／Origin 校验；展开最多 256 MiB。校验文件及结构后返回 `{ token, createdAt, courses: [{ name, questions, answers, sessions, unfinished, documents, files, missingFiles, aiResults, notes }] }`，不新增课程。
- `POST /api/backup/restore`：`{ token }`，返回 `201 { courses: [{ id, name }], warnings: [] }`。token 有效期 1 小时，最近 3 份预览可用；重复确认同 token 返回同一恢复结果。恢复全部内容到新课程，既有课程不覆盖，活动导入和读取暂停。校验失败 400、超限上传 413。数据写入失败回滚新课程与本次新文件。

完整备份包括已保存的 AI 正文、笔记、反馈及可读原文件，不包括运行鉴权、模型配置、模型调用日志和全局设置。文件路径由后端生成，不从备份路径直接落盘。内部资源 ID 重映射、原 B/T 保留，并保留源课程下一编号下限。预览／恢复由培训域备份服务负责，测试见 `tests/backup.test.mjs` 和 `tests/backup-browser.mjs`。

### 培训模型辅助

`POST /api/training/documents/:id/ai` 与 `POST /api/training/sessions/:sessionId/questions/:questionId/ai` 使用当前课程隔离、主机来源校验与 CSRF。请求 `{ preview: true, start?, end? }` 返回 `{ kind, provider, label, text, fingerprint, configured }`，不会调用模型。资料页码必须为连续 1–5 页；题目讲解只允许该课程已提交且有效批改的练习题。

确认请求为 `{ consent: true, fingerprint, start?, end?, force?, previousCallId? }`，必须与预览内容一致。默认复用同指纹结果；`force: true` 明确重新生成，`previousCallId` 标识被替换的旧结果，重试时若已保存更新结果则直接复用，避免再次调用。返回 `status: "suggestion"` 与 `provider, model, callId, createdAt, fingerprint, source`；资料结果附 `summary, points: [{ text, page, quote }]`，讲解结果附 `explanation`。原文引用必须匹配所选页面，运行中资料更新、跨课程、未提交、无确认或格式无效均拒绝。结果保存到独立 AI 表，不直接入题库或改变成绩。

上述两个路径支持 `GET` 读取 `{ result, stale, generating, source }`；没有结果时 `result: null`。资料可指定 `?course=...&start=...&end=...`，不指定页码默认选择进行中的范围或最近保存的范围。此请求不调用模型。原文变化时 `stale: true`，旧结果仍供对照；跨课程、未提交及题目质量检查与生成时一致。接口不接受自由提示词；业务检查及持久化测试见 `tests/training-ai.test.mjs`、浏览器测试见 `tests/training-ai-browser.mjs`。

`GET` 另返回 `annotation: { note, feedback, feedbackCallId, revision, updatedAt }`，无笔记时为空文本、空反馈、修订号 0。前端只在 `feedbackCallId === result.callId` 时显示反馈，笔记则按课程和资源范围复用。两个路径均接受 `POST { action: "annotation", start?, end?, callId, note, feedback, revision }`，`note` 为不超过 4000 字的字符串，`feedback` 为 `null`、`"helpful"` 或 `"issue"`。成功返回更新后的 annotation，修订号加 1；修订冲突或生成记录已替换返回 409。生成反馈不等同于题目质量核验，不能影响批改。该操作仅本地保存，不调用模型。

`GET` 还返回 `related: { items: [{ id, concept, source, reason }], reason }`，最多 5 项。列表不含答案、解析、知识点或模型提示词；读取不调用模型，也不创建练习。内容过期或无明确关联题目时 items 为空。

两个路径接受 `POST { action: "practice", callId, ids, start?, end? }`，必须与该资源当前有效生成记录及当前推荐列表一致，ids 是 1–5 个不重复题号。成功返回 `201` 与普通练习会话，仍遵循隐藏答案契约。推荐已变化、题目暂停、无效题号或旧 callId 返回 409，跨课程资源返回 404。重复点击同资源、范围、callId 和有序 ids 会返回同一未完成练习，不重复创建 B/T；正式提交继续使用既有 session API。

当前 schema 已覆盖启动信息、首页摘要、学习报告、复习队列、复习总览、练习会话、资料详情、批量导入批次、题库检索和题目目录。首页复用报告、队列和练习会话的字段约定。报告校验作答计数、分组、趋势和建议，队列校验复习日期、练习资格、作答证据及上次结果，复习总览还校验续做进度、题目预览和导出选项。

练习会话中的草稿按题号索引，保存学习者所选答案，并可带有不确定标记、错因和复习评分。保存草稿返回会话 ID，重新打开会话可读回草稿和保存位置。进行中的会话返回空的批改结果列表。已提交但待批改的题目，其参考答案、解析和知识点均为空字符串。

批量导入列表、创建、查询、上传和操作响应共用批次契约。逐文件契约覆盖状态、读取进度、整理结果、待核对原因和可配对答案。操作请求契约列出五种操作，配对需提供答案资料 ID，调整用途需提供新的用途值。服务端根据实际文件状态和课程归属判断操作是否可执行。

备份契约覆盖旧版 JSON 的导出、导入和恢复回执，以及完整备份解压后的版本 2 清单、预览和恢复回执。清单校验课程、资料、作答、练习、文件引用和 AI 记录的基本结构。文件哈希与跨记录关联由备份服务验证。

每个 schema 应区分普通练习数据与允许显示答案的结果，不能以一个包含所有字段的题目对象同时服务两种场景。
