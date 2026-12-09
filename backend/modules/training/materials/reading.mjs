import { requireValue } from "../../../platform/validation.mjs";
import { relatedPractice } from "../practice/related-practice.mjs";

export class Reading {
  constructor({ store, documents, study }) {
    Object.assign(this, { store, documents, study });
  }

  page(course, id, number) {
    this.study.course(course);
    const doc = this.documents.get(course, id);
    requireValue(doc.category === "guide", "请打开一份学习讲义。", 409);
    const page = doc.pages.find((item) => item.page === Number(number));
    requireValue(page, "这一页还没有读取好，请换一页或重新读取资料。", 404);
    return { doc, page };
  }

  get(course, id, number) {
    const { doc, page } = this.page(course, id, number);
    const note = doc.reading?.notes?.[page.page] || {
      text: "",
      revision: 0,
      updatedAt: null,
    };
    const related = relatedPractice({
      store: this.store,
      documents: this.documents,
      course,
      target: { document: id },
      result: {
        source: { start: page.page, end: page.page },
        summary: page.text,
        points: [],
      },
      stale: false,
    });
    return {
      page: page.page,
      note,
      related,
      position: doc.reading?.page || page.page,
    };
  }

  save(course, id, input) {
    return this.store.transaction(() => {
      const { doc, page } = this.page(course, id, input?.page);
      const reading = {
        ...doc.reading,
        page: page.page,
        readAt: new Date().toISOString(),
        notes: { ...doc.reading?.notes },
      };
      if (input.note !== undefined) {
        requireValue(
          typeof input.note === "string" && input.note.length <= 4000,
          "笔记最多写 4000 字。",
        );
        const current = reading.notes[page.page] || { revision: 0 };
        requireValue(
          Number.isInteger(input.revision) &&
            current.revision === input.revision,
          "这一页的笔记已在另一个窗口更新。你的文字还在，请先复制保留再重新打开。",
          409,
        );
        reading.notes[page.page] = {
          text: input.note,
          revision: current.revision + 1,
          updatedAt: reading.readAt,
        };
      }
      this.store.put("documents", { ...doc, reading });
      return {
        page: page.page,
        note: reading.notes[page.page] || {
          text: "",
          revision: 0,
          updatedAt: null,
        },
      };
    });
  }

  practice(course, id, input) {
    const { related } = this.get(course, id, input?.page);
    const item = related.items.find(
      (question) => question.id === input.question,
    );
    requireValue(item, "还没有找到和这一页明确对应的可练习题目。", 409);
    const active = this.store
      .list("sessions", course)
      .find(
        (session) =>
          session.status === "active" &&
          session.questions.length === 1 &&
          session.questions.every(
            (id) => (this.store.question(course, id)?.parent || id) === item.id,
          ),
      );
    if (active) return this.study.sessionPublic(active);
    // Use the existing session service: numbering, drafts and hidden answers stay there.
    return this.study.startSession(course, {
      mode: "practice",
      ids: [item.id],
    });
  }
}
