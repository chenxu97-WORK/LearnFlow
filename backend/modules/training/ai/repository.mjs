// 与业务数据库共用事务和备份文件；不写题目、作答或学习档案表。
export class TrainingAIRepository {
  constructor(db) {
    this.db = db;
    db.exec(`CREATE TABLE IF NOT EXISTS training_ai_results (
      course TEXT NOT NULL, target TEXT NOT NULL, scope TEXT NOT NULL,
      fingerprint TEXT NOT NULL, created_at TEXT NOT NULL, data TEXT NOT NULL,
      PRIMARY KEY(course, target, scope, fingerprint)
    );
    CREATE TABLE IF NOT EXISTS training_ai_annotations (
      course TEXT NOT NULL, target TEXT NOT NULL, scope TEXT NOT NULL,
      data TEXT NOT NULL, PRIMARY KEY(course, target, scope)
    );`);
  }

  latest(course, target, scope) {
    const row =
      scope === undefined
        ? this.db
            .prepare(
              "SELECT data FROM training_ai_results WHERE course=? AND target=? ORDER BY created_at DESC, rowid DESC LIMIT 1",
            )
            .get(course, target)
        : this.db
            .prepare(
              "SELECT data FROM training_ai_results WHERE course=? AND target=? AND scope=? ORDER BY created_at DESC, rowid DESC LIMIT 1",
            )
            .get(course, target, scope);
    return row ? JSON.parse(row.data) : null;
  }

  find(course, target, scope, fingerprint) {
    const row = this.db
      .prepare(
        "SELECT data FROM training_ai_results WHERE course=? AND target=? AND scope=? AND fingerprint=?",
      )
      .get(course, target, scope, fingerprint);
    return row ? JSON.parse(row.data) : null;
  }

  save(course, target, scope, result) {
    this.db
      .prepare(
        "INSERT OR REPLACE INTO training_ai_results VALUES (?,?,?,?,?,?)",
      )
      .run(
        course,
        target,
        scope,
        result.fingerprint,
        result.createdAt,
        JSON.stringify(result),
      );
    return result;
  }

  hasCall(course, target, scope, callId) {
    return Boolean(
      this.db
        .prepare(
          "SELECT 1 FROM training_ai_results WHERE course=? AND target=? AND scope=? AND json_extract(data,'$.callId')=? LIMIT 1",
        )
        .get(course, target, scope, callId),
    );
  }

  annotation(course, target, scope) {
    const row = this.db
      .prepare(
        "SELECT data FROM training_ai_annotations WHERE course=? AND target=? AND scope=?",
      )
      .get(course, target, scope);
    return row
      ? JSON.parse(row.data)
      : {
          note: "",
          feedback: null,
          feedbackCallId: null,
          revision: 0,
          updatedAt: null,
        };
  }

  saveAnnotation(course, target, scope, data) {
    this.db
      .prepare(
        "INSERT OR REPLACE INTO training_ai_annotations VALUES (?,?,?,?)",
      )
      .run(course, target, scope, JSON.stringify(data));
    return data;
  }
}
