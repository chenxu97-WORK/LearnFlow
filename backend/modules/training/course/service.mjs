import { requireValue } from "../../../platform/validation.mjs";

export const methods = {
  course(id) {
    const c = this.store.course(id);
    requireValue(c, "课程不存在", 404);
    return c;
  },

  updateCourse(id, input) {
    const c = this.course(id);
    requireValue(
      typeof input.subject === "string" &&
        input.subject.trim() &&
        input.subject.length <= 120,
      "请先填写培训主题或考试科目。",
    );
    requireValue(
      ["exam", "review"].includes(input.mode),
      "请选择备考或持续学习。",
    );
    if (input.examDate)
      requireValue(
        /^\d{4}-\d{2}-\d{2}$/.test(input.examDate) &&
          !Number.isNaN(Date.parse(input.examDate)),
        "请检查考试或培训日期。",
      );
    const result = this.store.transaction(() => {
      const updated = this.store.putCourse({
        ...c,
        subject: input.subject.trim(),
        name: input.subject.trim(),
        mode: input.mode,
        examDate: input.examDate || null,
        confirmed: true,
        updatedAt: new Date().toISOString(),
      });
      this.store.markDirty(id);
      return updated;
    });
    this.store.materialize(id);
    return result;
  },
};
