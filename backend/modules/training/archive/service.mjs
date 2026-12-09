export const methods = {
  exportData(course) {
    return {
      version: 1,
      exportedAt: new Date().toISOString(),
      course: this.course(course),
      questions: this.store.questions(course),
      events: this.store.events(course),
      sessions: this.store.list("sessions", course),
      batches: this.store.batches(course),
      documents: this.store
        .list("documents", course)
        .map(({ file, ...doc }) => doc),
    };
  },
};
