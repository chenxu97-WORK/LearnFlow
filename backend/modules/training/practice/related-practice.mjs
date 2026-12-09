import { questionReady } from "../questions/quality.mjs";

const normalize = (value) =>
  String(value || "")
    .normalize("NFKC")
    .toLowerCase()
    .replace(/\s+/g, "");
const meaningful = (value) => {
  const term = normalize(value);
  return (
    term.length >= 2 &&
    term.length <= 60 &&
    ![
      "未标注",
      "原题练习",
      "概念辨析",
      "综合",
      "其他",
      "习题",
      "单选题",
      "多选题",
    ].includes(term) &&
    !/^(?:第)?[\d一二三四五六七八九十]+[章节套题]?$/.test(term)
  );
};

// 保守的显式关联：资料题位或完整考点词命中，不做模型推断或答案文本匹配。
export function relatedPractice({
  store,
  documents,
  course,
  target,
  result,
  stale,
}) {
  if (!result) return { items: [], reason: "先整理这份内容，再查找相关练习。" };
  if (stale)
    return {
      items: [],
      reason: "原文或题目已更新，请先核对或重新生成，再查找相关练习。",
    };
  const document = target.document
    ? documents.get(course, target.document)
    : null;
  const current = target.question
    ? store.question(course, target.question)
    : null;
  const excluded = current?.parent || current?.id;
  const rootsInRange = new Set(
    (document?.candidates || [])
      .filter(
        (item) =>
          Number(item.page) >= result.source.start &&
          Number(item.page) <= result.source.end,
      )
      .map((item) => item.questionId)
      .filter(Boolean),
  );
  const text = target.document
    ? normalize(
        [
          result.summary,
          ...(result.points || []).flatMap((point) => [
            point.text,
            point.quote,
          ]),
        ].join("\n"),
      )
    : normalize(current?.concept);
  const candidates = store
    .questions(course)
    .filter(
      (q) => !q.parent && !q.pending && q.id !== excluded && questionReady(q),
    );
  const selected = [];
  for (const q of candidates) {
    const pageRef =
      target.document &&
      (rootsInRange.has(q.id) ||
        (q.sourceFile === target.document &&
          Number(q.sourcePage) >= result.source.start &&
          Number(q.sourcePage) <= result.source.end) ||
        (q.sourceRefs || []).some(
          (ref) =>
            ref.document === target.document &&
            Number(ref.page) >= result.source.start &&
            Number(ref.page) <= result.source.end,
        ));
    const conceptMatch =
      meaningful(q.concept) &&
      (target.document
        ? text.includes(normalize(q.concept))
        : normalize(q.concept) === text);
    if (!pageRef && !conceptMatch) continue;
    selected.push({
      id: q.id,
      concept: q.concept || "资料原题",
      source: q.source,
      reason: pageRef ? "来自这次选择的资料页码" : `考点匹配：${q.concept}`,
      rank: pageRef ? 0 : 1,
    });
  }
  const items = selected
    .sort(
      (a, b) =>
        a.rank - b.rank || a.id.localeCompare(b.id, "en", { numeric: true }),
    )
    .slice(0, 5)
    .map(({ rank, ...item }) => item);
  return {
    items,
    reason: items.length
      ? "以下题目已有经过核对的参考答案，来自当前课程题库。"
      : "还没有找到考点明确对应、可以直接练习的题目。可以添加相关习题并完成核对后再来看看。",
  };
}
