# 本地应用与对话共用学习记录

在项目根目录运行 Node.js 24 命令。`node app/cli.mjs help` 查看完整用法。

## 当前课程与检索

- `node app/cli.mjs courses` 查看课程 ID。
- `node app/cli.mjs home --course <ID>` 读取学习摘要。
- `node app/cli.mjs search <关键词> --course <ID>` 检索题目，不返回正确答案与解析。
- `node app/cli.mjs schedule --course <ID>` 查看错题/犹豫规则队列与 FSRS 并列建议。
- `node app/cli.mjs report --course <ID>` 按章节、考点、能力查看实际作答证据。

中级经济师历史课程 ID 是 `economics`；新员工培训课程的兼容 ID 是 `new-exam`，该 ID 属于内部标识，员工填写培训主题或考试科目。课程目标在界面“培训主题与备份”保存，也可以通过 `set-course --file 目标.json` 写入，字段为 `subject`、`mode`（`exam` 或 `review`）、可空的 `examDate`。

## 导题、独立作答与批改

先核验参考题。题目 JSON 为数组或 `questions` 数组对象，每项包含 `stem`、`options`（`key`、`text`）、`answer`、`concept`、`ability`、`analysis`、`knowledge`、`source`，可加 `chapter`、`sourceType`、`sourceFile` 与 `sourcePage`。完整解析遵循主 Skill 四部分要求。

1. `node app/cli.mjs import --file 题目.json --course <ID>` 导入已核验题库。候选提取结果须先对照原文。
2. `node app/cli.mjs start --id T01,T02 --course <ID>` 创建待答批次，自动分配连续 B/T 编号。可选 `--review` 或 `--exam`。该命令只返回题干、选项和出处，可直接在对话展示。
3. 用户作答后生成以新 T 编号为键的 JSON，例如 `{"T03":{"answer":"AC","hesitant":true,"reason":"分类依据混淆"}}`，再运行 `node app/cli.mjs submit --id <练习ID> --file 作答.json --course <ID>`。命令返回全部批改结果，在对话逐题重列题干及解析。重复提交返回同次结果。
4. 历史完整题若未有核验答案，可先保存为待批改。取得可靠答案和逐项解析后用 `verify --id <T编号> --file 完整题目.json` 更新并批改相应记录。

题库、练习页面在提交前隐藏答案。题库录入数据与完整备份含答案，应当作为内部文件使用；待答批次与题库档案导出会隐藏该次作答的答案和解析。用户主动请求历史档案或备份时，按请求展示已存在内容。

## 资料与档案

`sources`、`source-import --file <文件>`、`source-detail --id <资料ID>`、`source-search <词>` 和 `extract --id <资料ID> [--ocr]` 支持资料管理。OCR 首次下载语言模型，失败可重试；页码、原题号、提取置信度和相似题提示作为核验依据。

界面和 CLI 共用 SQLite 事务，新增作答同步导出 Markdown 批次、题目索引、题库 JSON 和学习事件 JSONL。中断后的未完成导出会在下次启动补写。历史摘要、矛盾判定和缺失题面分别标识，报告列出统计样本范围。

FSRS 使用默认参数给出对照日期，个人历史回测不足时继续积累证据。概念归类、方向判断、公式计算等能力分别记录，科目未确认不采用旧课程的考试日期。
