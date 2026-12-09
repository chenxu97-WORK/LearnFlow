import { requireValue } from "../../../platform/validation.mjs";
import { clean, normalizeAnswer } from "../archive/legacy.mjs";
import { exactQuestionKey } from "./source-paper.mjs";
import { inspectQuestion } from "./quality.mjs";

export function validateQuestion(input, { allowMissingExplanation = false } = {}) {
  requireValue(
    typeof input.stem === "string" && input.stem.trim().length > 1,
    "请补上题目内容。",
  );
  requireValue(
    Array.isArray(input.options) &&
      input.options.length >= 2 &&
      input.options.length <= 8,
    "选项数量需要是 2 到 8 个。",
  );
  const keys = input.options.map((o) => o.key);
  requireValue(
    keys.every((k) => /^[A-H]$/.test(k)) && new Set(keys).size === keys.length,
    "每个选项请用不同的英文字母标记，例如 A、B、C。",
  );
  requireValue(
    input.options.every((o) => typeof o.text === "string" && o.text.trim()),
    "每个选项都需要填写内容。",
  );
  const answer = normalizeAnswer(input.answer);
  requireValue(
    answer && [...answer].every((k) => keys.includes(k)),
    "参考答案需要对应题目中的选项。",
  );
  if (input.questionType === "judgment") requireValue(keys.length === 2, "判断题需要两个选项。");
  if (["single", "judgment"].includes(input.questionType))
    requireValue(answer.length === 1, "这道单选题请填写一个正确选项。");
  requireValue(
    input.source?.trim(),
    "请写明这道题来自哪份资料、哪一页或哪个知识点。",
  );
  requireValue(
    allowMissingExplanation || (input.analysis?.trim() && input.knowledge?.trim()),
    "请补上答案说明和相关知识点，方便做完后回顾。",
  );
  requireValue(
    input.concept?.trim() && input.ability?.trim(),
    "请写明这道题在练什么内容。",
  );
  return {
    title: clean(input.title || input.concept),
    questionType: ["single", "multiple", "indefinite", "judgment"].includes(input.questionType)
      ? input.questionType
      : "unspecified",
    stem: input.stem.trim(),
    options: input.options.map((o) => ({ key: o.key, text: o.text.trim() })),
    answer,
    source: input.source.trim(),
    sourceType: input.sourceType || "reference",
    sourceFile: input.sourceFile || null,
    sourcePage: input.sourcePage || null,
    collection: String(input.collection || "").trim().slice(0, 120),
    topic: String(input.topic || "").trim().slice(0, 120),
    chapter: String(input.chapter || "未标注").trim(),
    analysis: input.analysis?.trim() || "",
    knowledge: input.knowledge?.trim() || "",
    ...(allowMissingExplanation && { answerOnly: true }),
    concept: input.concept.trim(),
    ability: input.ability.trim(),
    verified: true,
    complete: true,
    status: "verified",
    pending: false,
    fingerprint: exactQuestionKey(input),
  };
}

export function publicQuestion(q) {
  return {
    id: q.id,
    title: q.title,
    stem: q.stem,
    options: q.options,
    source: q.source,
    sourceType: q.sourceType,
    concept: q.concept || "未标注",
    questionType: q.questionType || "unspecified",
    chapter: q.chapter || "未标注",
    ability: q.ability,
    complete: q.complete,
    verified: q.verified,
    status: q.status,
    batch: q.batch,
    file: q.file || null,
    line: q.line || null,
    archiveRefs: q.archiveRefs || [],
    note: q.note || "",
    parent: q.parent || null,
    quality: inspectQuestion(q),
  };
}
