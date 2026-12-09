import { questionReady } from "../questions/quality.mjs";
import { today, auditArchive } from "../archive/legacy.mjs";

export const methods = {
  report(course, mode = "all", period = "all") {
    this.course(course);
    const all = this.store.events(course);
    const days = period === "7" ? 7 : period === "30" ? 30 : 0;
    const end = today();
    const midnight = Date.parse(end + "T00:00:00+08:00");
    const start = days ? today(midnight - (days - 1) * 86400000) : null;
    const firstDay = midnight - (days - 1) * 86400000;
    const events = all.filter((e) => {
      if (mode !== "all" && e.mode !== mode) return false;
      if (!days) return true;
      const at = Date.parse(e.at);
      return at >= firstDay && at < midnight + 86400000;
    });
    const valid = events.filter((e) => !e.conflict && ["correct", "wrong"].includes(e.result));
    const groups = (field) => {
      const map = new Map();
      for (const e of valid.filter(
        (event) => field !== "errorReason" || event.result === "wrong",
      )) {
        const key = e[field] || "未标注";
        if (!map.has(key))
          map.set(key, {
            name: key,
            total: 0,
            correct: 0,
            hesitant: 0,
            questions: new Set(),
            wrong: new Set(),
          });
        const g = map.get(key);
        g.total++;
        g.correct += Number(e.result === "correct");
        g.hesitant += Number(e.hesitant);
        g.questions.add(e.question);
        if (e.result === "wrong") g.wrong.add(e.question);
      }
      return [...map.values()]
        .map((g) => ({
          ...g,
          questions: [...g.questions],
          wrong: [...g.wrong],
          accuracy: g.correct / g.total,
        }))
        .sort((a, b) => a.accuracy - b.accuracy || b.total - a.total);
    };
    const buckets = new Map();
    for (let i = days - 1; i >= 0; i--) {
      const date = today(midnight - i * 86400000);
      buckets.set(date, { date, total: 0, correct: 0, hesitant: 0 });
    }
    for (const e of valid) {
      const day = today(e.at);
      if (!buckets.has(day))
        buckets.set(day, { date: day, total: 0, correct: 0, hesitant: 0 });
      const b = buckets.get(day);
      b.total++;
      b.correct += Number(e.result === "correct");
      b.hesitant += Number(e.hesitant);
    }
    const app = valid.filter((e) => e.origin !== "archive");
    const shadow = this.schedule(course);
    const questions = new Map(this.store.questions(course).map((q) => [q.id, q]));
    const originals = new Set();
    const evidence = new Map();
    for (const event of valid) {
      const q = questions.get(event.question);
      originals.add(q?.parent || event.question);
      if (!q) continue;
      const key = this.cardKey(q);
      const record = evidence.get(key) || { count: 0, errors: 0 };
      record.count++;
      record.errors = event.result === "wrong" ? record.errors + 1 : 0;
      record.last = event;
      evidence.set(key, record);
    }
    const recommendations = shadow.flatMap((row) => {
      const sample = evidence.get(row.key);
      if (!sample || !row.eligible || !row.priority || (!sample.errors && !sample.last.hesitant)) return [];
      const reason = sample.errors > 1 ? `连续 ${sample.errors} 次答错` : sample.errors ? "最近一次答错" : "最近一次答对但不确定";
      return [{ key: row.key, question: row.question, concept: row.concept, ability: row.ability, reason,
        count: sample.count, dueNow: row.dueNow, priority: sample.errors > 1 ? 3 : sample.errors ? 2 : 1, at: sample.last.at }];
    }).sort((a, b) => Number(b.dueNow) - Number(a.dueNow) || b.priority - a.priority ||
      b.count - a.count || b.at.localeCompare(a.at)).slice(0, 3);
    return {
      period: days ? String(days) : "all", start, end, uniqueQuestions: originals.size, recommendations,
      hesitantCorrect: valid.filter((e) => e.hesitant && e.result === "correct").length,
      hesitantWrong: valid.filter((e) => e.hesitant && e.result === "wrong").length,
      total: valid.length,
      correct: valid.filter((e) => e.result === "correct").length,
      hesitant: valid.filter((e) => e.hesitant).length,
      abnormal: events.filter((e) => e.result === "abnormal").length,
      conflicts: events.filter((e) => e.conflict || e.result === "conflict").length,
      ungraded: events.filter((e) => e.result === "ungraded").length,
      native: app.length,
      legacy: valid.length - app.length,
      historicalSummary:
        course === "economics"
          ? this.store.archive.cumulative
          : this.course(course).backupHistoricalSummary || null,
      byConcept: groups("concept"),
      byChapter: groups("chapter"),
      byAbility: groups("ability"),
      errors: groups("errorReason").filter((g) => g.name !== "未标注"),
      schedulerComparison: {
        cards: shadow.length,
        ruleDue: shadow.filter((s) => s.dueNow).length,
        fsrsDue: shadow.filter((s) => Date.parse(s.fsrsDue) <= Date.now())
          .length,
        differingDays: shadow.filter(
          (s) => s.due.slice(0, 10) !== s.fsrsDue.slice(0, 10),
        ).length,
        nativeReviews: app.filter((e) => e.mode === "review").length,
      },
      trend: [...buckets.values()]
        .sort((a, b) => a.date.localeCompare(b.date))
        .slice(-30),
      scope:
        "统计基于可核对的逐题作答，异常、矛盾和待批改记录分别列出。原档案累计数另列供对照。",
    };
  },

  home(course) {
    const profile = this.course(course);
    const questions = this.store.questions(course);
    const queue = this.schedule(course);
    const sessions = this.store.list("sessions", course);
    const warnings = [];
    if (!profile.confirmed) warnings.push("填写科目后，首页就能为你推荐练习。");
    if (profile.examDate && profile.examDate < today())
      warnings.push(`当前设置的考试日期 ${profile.examDate} 已过`);
    return {
      course: profile,
      courses: this.store.courses(),
      counts: {
        questions: questions.length,
        ready: new Set(
          questions
            .filter(
              (q) => questionReady(q) && !q.conflict && q.result !== "abnormal",
            )
            .map((q) => q.parent || q.id),
        ).size,
        summary: questions.filter((q) => !q.complete).length,
        due: queue.filter((q) => q.dueNow && q.eligible).length,
        documents: this.store.list("documents", course).length,
      },
      recommendation: this.practicePlan(course),
      warnings,
      archiveUpdated:
        course === "economics" ? this.store.archive.updated : null,
      report: this.report(course),
      queue: queue.slice(0, 15),
      sessions: sessions.slice(0, 10).map((s) => this.sessionPublic(s)),
      audit:
        course === "economics"
          ? auditArchive(this.store.root, this.store.archive)
          : [],
      nextNumbers: this.store.nextNumbers(course),
    };
  },
};
