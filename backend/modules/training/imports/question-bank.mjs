import { exactQuestionKey, parseSourcePaper } from "../questions/source-paper.mjs";
import { normalizeId } from "../archive/legacy.mjs";
import { validateQuestion } from "../questions/validation.mjs";
import { questionReady } from "../questions/quality.mjs";

export function organizePaper(store, course, doc, answerDoc = null, options) {
  const parsed = parseSourcePaper(doc, answerDoc, options);
  const byKey = new Map();
  for (const q of store
    .questions(course)
    .filter((q) => !q.pending && q.complete && q.answer)) {
    const key = exactQuestionKey(q);
    if (!byKey.has(key)) byKey.set(key, []);
    byKey.get(key).push(q);
  }
  let added = 0;
  store.transaction(() => {
    let number = store.nextNumbers(course).question;
    const candidates = [];
    for (const item of parsed.questions) {
      const reasons = [...item.reviewReasons];
      const same = byKey.get(exactQuestionKey(item)) || [];
      if (item.answer && same.some((q) => q.answer !== item.answer))
        reasons.push("相同题目的参考答案有出入，需要对照原卷");
      if (reasons.includes("相同题目的参考答案有出入，需要对照原卷")) {
        for (const previous of same.filter(
          (q) => q.quality?.state !== "checked",
        )) {
          const quality = {
            state: "held",
            reason: "不同原资料对这道题的参考答案不一致，需要对照确认。",
            at: new Date().toISOString(),
          };
          store.putQuestion(
            course,
            {
              ...previous,
              quality,
              override:
                previous.origin === "archive"
                  ? { ...previous.override, quality }
                  : previous.override,
            },
            previous.origin,
          );
          for (const copy of store
            .questions(course)
            .filter((q) => q.pending && q.parent === previous.id))
            store.putQuestion(course, { ...copy, quality }, copy.origin);
          store.markDirty(course);
        }
      }
      let q;
      if (!reasons.length) {
        q = same.find((q) => q.verified) || null;
        const ref = {
          document: doc.id,
          key: item.key,
          page: item.page,
          originalNumber: item.originalNumber,
          section: item.section,
          source: item.source,
          answerFile: item.answerFile || doc.id,
          answerPage: item.answerPage,
          answerEvidence: item.answerEvidence,
        };
        if (!q) {
          q = {
            ...validateQuestion(item, { allowMissingExplanation: item.answerOnly }),
            id: normalizeId(`T${number++}`),
            origin: "bank",
            createdAt: new Date().toISOString(),
            sourceKey: item.key,
            sourceRefs: [ref],
          };
          store.putQuestion(course, q, "bank");
          byKey.set(exactQuestionKey(item), [...same, q]);
          added++;
        } else if (
          !(q.sourceRefs || []).some(
            (r) => r.document === doc.id && r.key === item.key,
          )
        ) {
          q = { ...q, sourceRefs: [...(q.sourceRefs || []), ref] };
          store.putQuestion(course, q, q.origin);
        }
      }
      candidates.push({
        key: item.key,
        section: item.section,
        originalNumber: item.originalNumber,
        page: item.page,
        stem: item.stem,
        options: item.options,
        questionType: item.questionType,
        source: item.source,
        questionId: q?.id || null,
        status: q ? "imported" : "needs-verification",
        reviewReasons: reasons,
      });
    }
    const updated = {
      ...store.get("documents", doc.id),
      category: "paper",
      candidates,
      sourceQuestions: parsed.questions,
      parseIssues: parsed.issues,
      importedCount: candidates.filter((c) => c.questionId).length,
      answerDocument: answerDoc?.id || null,
      organizedAt: new Date().toISOString(),
    };
    store.put("documents", updated);
    if (added) store.markDirty(course);
  });
  if (store.setting(`dirty:${course}`)) store.materialize(course);
  const saved = store.get("documents", doc.id);
  const ready = saved.candidates.filter(
    (c) => c.questionId && questionReady(store.question(course, c.questionId)),
  ).length;
  return {
    added,
    questions: saved.candidates.length,
    ready,
    held: saved.candidates.length - ready,
    issues: parsed.issues,
  };
}
