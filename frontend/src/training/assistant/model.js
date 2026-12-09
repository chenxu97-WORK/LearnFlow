const STORAGE = "learning-teacher-v2";
let persisted = {};
try {
  persisted = JSON.parse(localStorage.getItem(STORAGE) || "{}");
} catch {}
const blank = () => ({
  draft: "",
  quote: null,
  image: null,
  scope: "course",
  turns: [],
  scroll: null,
});
const valid = (value) =>
  value && typeof value.draft === "string" && Array.isArray(value.turns);

export class TeacherModel {
  listeners = new Set();
  snapshot = {
    open: false,
    wide: true,
    version: 0,
    course: "",
    resources: [],
    context: null,
    courseName: "",
  };
  courses = new Map();
  busy = new Map();
  statuses = new Map();
  notices = new Map();
  failures = new Map();
  verified = new Set();
  refreshTickets = new Map();
  subscribe = (callback) => {
    this.listeners.add(callback);
    return () => this.listeners.delete(callback);
  };
  getSnapshot = () => this.snapshot;
  constructor(environment) {
    this.environment = environment;
  }
  course(id = this.snapshot.course) {
    if (!this.courses.has(id)) {
      const candidate = persisted?.[id];
      this.courses.set(
        id,
        valid(candidate)
          ? {
              ...blank(),
              ...candidate,
              turns: candidate.turns
                .filter(
                  (turn) =>
                    turn?.request &&
                    turn.answer?.citations &&
                    typeof turn.answer.answer === "string",
                )
                .slice(-30),
            }
          : blank(),
      );
    }
    return this.courses.get(id);
  }
  emit(patch = {}) {
    this.snapshot = {
      ...this.snapshot,
      ...patch,
      version: this.snapshot.version + 1,
    };
    this.listeners.forEach((callback) => callback());
    clearTimeout(this.persistTimer);
    this.persistTimer = setTimeout(() => this.persist(), 100);
  }
  persist() {
    try {
      for (const [id, data] of this.courses)
        persisted[id] = {
          ...data,
          image: null,
          turns: data.turns
            .filter((turn) => !turn.local)
            .slice(-30)
            .map(({ imagePreview, ...turn }) => ({
              ...turn,
              request: turn.request
                ? (({ image, ...request }) => request)(turn.request)
                : turn.request,
            })),
        };
      localStorage.setItem(STORAGE, JSON.stringify(persisted));
    } catch {
      /* Keep the active conversation usable when storage is full. */
    }
  }
  patch(patch, id = this.snapshot.course) {
    Object.assign(this.course(id), patch);
    this.emit();
  }
  setContext(context) {
    const changed = context.course !== this.snapshot.course;
    const practiceChanged =
      context.practice?.session !== this.snapshot.practice?.session ||
      context.practice?.status !== this.snapshot.practice?.status;
    if (changed || practiceChanged) this.verified.delete(context.course);
    this.emit({
      course: context.course,
      courseName: context.courseName,
      context: context.reading || null,
      practice: context.practice || null,
      ...(changed ? { open: false, resources: [] } : {}),
    });
    if (practiceChanged && this.snapshot.open) this.refresh(context.course);
  }
  async open(options) {
    const course = options.course;
    const data = this.course(course);
    if (
      options.resources &&
      data.scope !== "course" &&
      !options.resources.some((item) => item.id === data.scope)
    )
      data.scope = "course";
    if (options.scope) data.scope = options.scope;
    if (options.reference?.quote) data.quote = options.reference;
    if (options.initialQuestion) data.draft = options.initialQuestion;
    if (
      options.reference &&
      data.scope !== "course" &&
      data.scope !== options.reference.document
    )
      data.scope = options.reference.document;
    this.verified.delete(course);
    this.emit({
      open: true,
      course,
      resources: options.resources || this.snapshot.resources,
      courseName: options.courseName || this.snapshot.courseName,
    });
    await this.refresh(course);
    if (options.send && data.draft.trim())
      this.ask(data.draft, { reference: options.reference });
  }
  close() {
    this.persist();
    this.emit({ open: false });
    requestAnimationFrame(() =>
      document.querySelector("#qa-launcher")?.focus(),
    );
  }
  route(course, scope) {
    return scope === "course"
      ? `training/qa?scope=course&course=${encodeURIComponent(course)}`
      : `training/documents/${encodeURIComponent(scope)}/qa?course=${encodeURIComponent(course)}`;
  }
  async refresh(course = this.snapshot.course) {
    const data = this.course(course);
    const scope = data.scope;
    const turns = data.turns;
    const ticket = (this.refreshTickets.get(course) || 0) + 1;
    this.refreshTickets.set(course, ticket);
    const current = () =>
      this.refreshTickets.get(course) === ticket && data.scope === scope;
    try {
      const status = await this.environment.api(this.route(course, data.scope));
      if (!current()) return;
      this.statuses.set(course, status);
      const checks = new Map([[this.route(course, data.scope), status]]);
      const kept = [];
      for (const turn of turns) {
        if (turn.local) {
          if (
            turn.practice === this.snapshot.practice?.session &&
            this.snapshot.practice?.status === "active"
          )
            kept.push(turn);
          continue;
        }
        if (turn.kind === "practice") {
          try {
            const current = await this.environment.api(turn.target);
            if (
              !current.stale &&
              current.result?.fingerprint === turn.answer.revision
            )
              kept.push(turn);
          } catch {}
          continue;
        }
        const route = this.route(course, turn.scope);
        if (!checks.has(route))
          checks.set(route, await this.environment.api(route));
        if (!current()) return;
        const next = checks.get(route);
        if (next.available && next.revision === turn.answer.revision)
          kept.push(turn);
      }
      if (data.turns !== turns) return;
      if (kept.length !== turns.length) {
        data.turns = kept;
        this.notices.set(
          course,
          "资料或练习状态已变化，之前的回答需要重新核对。",
        );
      }
    } catch (error) {
      if (!current()) return;
      this.statuses.set(course, { available: false, reason: error.message });
      data.turns = [];
    }
    if (!current()) return;
    this.verified.add(course);
    this.emit();
  }
  async ask(text, options = {}) {
    const course = this.snapshot.course,
      data = this.course(course);
    if (this.busy.get(course) || !text.trim()) return;
    if (
      !this.statuses.get(course)?.available ||
      !this.statuses.get(course)?.configured
    )
      return;
    const last =
      options.turn || data.turns.filter((turn) => !turn.local).at(-1);
    const scope = options.turn?.scope || data.scope;
    const continuation = last?.scope === scope && (
      options.turn ||
      /^(为什么|那|再|讲简单|举个|这个|这里|它|这两|能不能|详细)/.test(text));
    const selected = this.snapshot.resources.find((resource) => resource.id === scope);
    const asksAboutPage = /这(?:一|个)?页|本页|当前页/.test(text);
    const reference =
      options.reference ||
      data.quote ||
      (asksAboutPage && (scope === "course" || this.snapshot.context?.document === scope) && this.snapshot.context
        ? { document: this.snapshot.context.document, page: this.snapshot.context.page, pageOnly: true }
        : asksAboutPage && selected
          ? { document: selected.id, page: selected.lastReadPage || 1, pageOnly: true }
        : continuation
        ? last?.request?.reference
        : this.snapshot.context && (scope === "course" || this.snapshot.context.document === scope)
          ? {
              document: this.snapshot.context.document,
              page: this.snapshot.context.page,
            }
          : undefined);
    const question = text.trim();
    // An explicitly chosen quote must stay inside the visible document scope.
    if (reference && scope !== "course" && reference.document !== scope) {
      this.notices.set(
        course,
        "这段原文属于另一份讲义，请先切回它或选择全部讲义。",
      );
      this.emit();
      return;
    }
    const image =
      data.image?.dataUrl ||
      (continuation ? last?.request?.image : undefined);
    const request = options.retry || {
      question,
      ...(image ? { image } : {}),
      ...(continuation && last
        ? {
            history: [
              ...(last.request.history || []),
              last.request.question,
            ].slice(-4),
          }
        : {}),
      ...(reference
        ? {
            reference: {
              document: reference.document,
              page: reference.page,
              ...(reference.pageOnly ? { pageOnly: true } : {}),
              ...(reference.quote ? { quote: reference.quote } : {}),
            },
          }
        : {}),
    };
    const target = this.route(course, scope);
    this.busy.set(course, { question: request.question, reference });
    this.failures.delete(course);
    this.emit();
    try {
      const preview = await this.environment.api(target, {
        ...request,
        action: "preview",
      });
      const sourceCount = preview.sources.length;
      this.busy.set(course, { question: request.question, reference, sourceCount });
      this.emit();
      const answer = await this.environment.api(target, {
        ...request,
        action: "ask",
        stream: true,
        fingerprint: preview.fingerprint,
        consent: true,
      }, { onProgress: (event) => {
        const busy = this.busy.get(course);
        if (event.type === "draft") busy.draftAnswer = event.text;
        if (event.type === "checking") busy.checking = true;
        this.emit();
      } });
      data.turns = [
        ...data.turns,
        {
          id: crypto.randomUUID(),
          question: preview.question,
          sourceCount,
          scope,
          request: { ...request, fingerprint: preview.fingerprint },
          answer,
          reference,
          ...(request.image ? { imagePreview: request.image } : {}),
        },
      ].slice(-30);
      this.verified.add(course);
      if (data.draft === text) data.draft = "";
      data.image = null;
      if (data.quote === reference) data.quote = null;
      this.notices.delete(course);
    } catch (error) {
      this.failures.set(course, { message: error.message, request, scope });
    } finally {
      this.busy.delete(course);
      this.emit();
      this.persist();
    }
  }
  async source(turn, index) {
    const course = this.snapshot.course,
      ref = turn.answer.citations[index];
    try {
      const source = await this.environment.api(
        this.route(course, turn.scope),
        {
          ...turn.request,
          action: "source",
          sourceId: ref.sourceId,
          quote: ref.quote,
        },
      );
      if (course !== this.snapshot.course) return;
      this.environment.onSource({ ...ref, ...source, course });
    } catch (error) {
      this.course(course).turns = [];
      this.notices.set(course, error.message);
      this.emit();
    }
  }
}
