import { createEmptyCard, Rating } from "ts-fsrs";
import { questionReady } from "../questions/quality.mjs";
import { hash } from "../archive/legacy.mjs";

export const methods = {
  cardKey(q) {
    return hash(
      `${q.concept || q.parent || q.id}|${q.ability || "未标注"}`,
    ).slice(0, 24);
  },

  reviewOverview(course) {
    const drafts = this.store.list("sessions", course)
      .filter((s) => s.mode === "review" && s.status === "active")
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map((s) => ({
        id: s.id, batch: s.batch, total: s.questions.length,
        answered: s.questions.filter((id) => s.drafts?.[id]?.answer).length,
      }));
    const rows = this.schedule(course);
    if (drafts.length) {
      const session = this.store.get("sessions", drafts[0].id);
      const byKey = new Map(rows.map((r) => [r.key, r]));
      drafts[0].preview = session.questions.slice(0, 5).map((id) => {
        const q = this.store.question(course, id);
        return { concept: q.concept || q.title || id, ability: q.ability,
          key: this.cardKey(q), questionType: q.questionType,
          reason: byKey.get(this.cardKey(q))?.reason };
      });
    }
    return { rows, drafts, reviewExport: true, reviewExportFormats: ["docx", "md"] };
  },

  reviewRecap(session, priorEvents) {
    const cutoff = session.completedAt || session.results[0]?.at;
    const before = priorEvents ?? this.store.events(session.course)
      .filter((event) => event.session !== session.id && event.at < cutoff);
    const through = [...before, ...session.results].sort((a, b) => a.at.localeCompare(b.at) || String(a.id || a.question).localeCompare(String(b.id || b.question)));
    const previous = new Map(this.schedule(session.course, before).map((row) => [row.key, row]));
    const next = new Map(this.schedule(session.course, through).map((row) => [row.key, row]));
    return session.results.map((result) => {
      const question = this.store.question(session.course, result.question);
      const key = this.cardKey(question);
      const last = previous.get(key);
      return {
        key, concept: question.concept || question.title, ability: question.ability,
        previous: last ? { result: last.lastResult, hesitant: last.hesitant } : null,
        result: result.result, hesitant: result.hesitant,
        due: result.result === "ungraded" ? null : next.get(key)?.due,
      };
    });
  },

  schedule(course, history = this.store.events(course)) {
    const questions = this.store.questions(course);
    const events = history
      .filter((e) => ["correct", "wrong"].includes(e.result));
    const cards = new Map();
    for (const event of events) {
      const q = this.store.question(course, event.question);
      if (!q || event.conflict) continue;
      const key = this.cardKey(q);
      const prior = cards.get(key);
      const at = new Date(event.at);
      const rating =
        event.result === "wrong"
          ? Rating.Again
          : event.hesitant
            ? Rating.Hard
            : [2, 3, 4].includes(event.rating)
              ? event.rating
              : Rating.Good;
      const card = prior?.card || createEmptyCard(at);
      const next = this.scheduler.repeat(card, at)[rating].card;
      const errors = event.result === "wrong" ? (prior?.errors || 0) + 1 : 0;
      const days =
        event.result === "wrong"
          ? errors > 1
            ? 1
            : 2
          : event.hesitant
            ? 3
            : Math.min(60, Math.max(7, (prior?.interval || 3) * 2));
      const ruleDate = new Date(at.getTime() + days * 86400000).toISOString();
      cards.set(key, {
        key,
        question: q.parent || q.id,
        concept: q.concept || q.title,
        ability: q.ability,
        card: next,
        ruleDue: ruleDate,
        fsrsDue: next.due.toISOString(),
        last: event,
        errors,
        interval: days,
        eventCount: (prior?.eventCount || 0) + 1,
      });
    }
    const ready = new Set(questions.filter((q) => !q.pending && questionReady(q)).map((q) => q.id));
    const selectable = questions.filter((q) => ready.has(q.id) && (!q.parent || ready.has(q.parent)));
    const now = Date.now();
    return [...cards.values()]
      .map((card) => {
        const q = selectable.find((q) => this.cardKey(q) === card.key);
        const original = !q && this.store.question(course, card.question);
        let unavailableReason = "";
        if (!q) {
          if (original?.quality?.state === "held" || original?.conflict) unavailableReason = "题源待核对";
          else if (original && (!original.complete || !original.stem?.trim() || (original.options?.length || 0) < 2)) unavailableReason = "题目内容不完整";
          else unavailableReason = "暂无可练题目";
        }
        return {
          unavailableReason, consecutiveErrors: card.errors,
          questionType: (q || original)?.questionType,
          key: card.key,
          question: q?.id || card.question,
          concept: card.concept,
          ability: card.ability,
          due: card.ruleDue,
          fsrsDue: card.fsrsDue,
          dueNow: Date.parse(card.ruleDue) <= now,
          priority:
            card.errors > 1
              ? 3
              : card.last.result === "wrong"
                ? 2
                : card.last.hesitant
                  ? 1
                  : 0,
          reason:
            card.errors > 1
              ? `这种题上次错了 ${card.errors} 次，可以再练一题。`
              : card.last.result === "wrong"
                ? "上次这类题答错了。"
                : card.last.hesitant
                  ? "上次答对了，不过你说还不太确定。"
                  : "隔了一段时间，来回顾一下。",
          evidence: card.eventCount,
          eligible: Boolean(q),
          lastResult: card.last.result,
          hesitant: card.last.hesitant,
        };
      })
      .sort(
        (a, b) =>
          Number(b.dueNow) - Number(a.dueNow) ||
          b.priority - a.priority ||
          a.due.localeCompare(b.due),
      );
  },
};
