import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { randomUUID } from "node:crypto";
import { StringDecoder } from "node:string_decoder";
import { fileURLToPath } from "node:url";

const workerPath = fileURLToPath(
  new URL("./paddle_worker.py", import.meta.url),
);
const versions = {
  "PP-OCRv4_mobile": {
    pipeline: "PP-OCRv4",
    models: ["PP-OCRv4_mobile_det", "PP-OCRv4_mobile_rec"],
  },
  "PP-OCRv6_medium": {
    pipeline: "PP-OCRv6",
    models: ["PP-OCRv6_medium_det", "PP-OCRv6_medium_rec"],
  },
};
const modelSources = ["modelscope", "bos", "aistudio", "huggingface"];

export class PaddleOcrEngine {
  constructor({ root, dataDir, python = process.env.PADDLE_OCR_PYTHON } = {}) {
    this.root = root;
    this.dataDir = dataDir;
    this.settingsPath = path.join(root, ".local", "ocr.json");
    this.settings = this.readSettings();
    this.python =
      python ||
      path.join(
        root,
        ".local",
        "ocr-paddle",
        process.platform === "win32" ? "Scripts/python.exe" : "bin/python",
      );
    this.child = null;
    this.starting = null;
    this.pending = new Map();
    this.buffer = "";
    this.decoder = new StringDecoder("utf8");
    this.exitError = null;
    this.serial = Promise.resolve();
    this.idleTimer = null;
    this.workerReady = false;
  }

  async recognize(imagePath) {
    const run = this.serial.then(() => this.recognizeOnce(imagePath));
    this.serial = run.catch(() => {});
    return run;
  }

  async recognizeOnce(image) {
    if (!Buffer.isBuffer(image)) return this.run(image);
    const directory = fs.mkdtempSync(path.join(this.dataDir, "ocr-page-"));
    const imagePath = path.join(directory, "page.png");
    try {
      fs.writeFileSync(imagePath, image);
      return await this.run(imagePath);
    } finally {
      fs.rmSync(directory, { recursive: true, force: true });
    }
  }

  async run(imagePath) {
    clearTimeout(this.idleTimer);
    await this.start();
    const id = randomUUID();
    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        const child = this.child;
        this.fail(new Error("PP-OCRv6 单页识别超过 10 分钟。"));
        child?.kill();
      }, 600000);
      this.pending.set(id, {
        resolve: (result) => {
          clearTimeout(timeout);
          resolve(result);
        },
        reject: (error) => {
          clearTimeout(timeout);
          reject(error);
        },
      });
      this.child.stdin.write(
        `${JSON.stringify({ id, path: imagePath })}\n`,
        (error) => {
          if (!error) return;
          this.pending.delete(id);
          reject(error);
        },
      );
    });
  }

  async start() {
    if (this.child && !this.exitError) return;
    if (this.starting) return this.starting;
    this.starting = this.launch();
    try {
      await this.starting;
    } finally {
      this.starting = null;
    }
  }

  async launch() {
    if (!fs.existsSync(this.python)) {
      throw new Error(
        "PP-OCRv6 尚未安装。请在项目目录运行 scripts/setup-paddle-ocr.ps1。",
      );
    }
    this.exitError = null;
    const child = spawn(this.python, ["-u", workerPath], {
      cwd: this.root,
      windowsHide: true,
      stdio: ["pipe", "pipe", "pipe"],
      env: {
        ...process.env,
        PYTHONIOENCODING: "utf-8",
        PADDLE_PDX_MODEL_SOURCE:
          this.settings.source,
        PADDLE_PDX_DISABLE_MODEL_SOURCE_CHECK: "True",
        FLAGS_use_mkldnn: "0",
        PADDLE_OCR_VERSION: versions[this.settings.version].pipeline,
      },
    });
    this.child = child;
    this.workerReady = false;
    this.buffer = "";
    this.decoder = new StringDecoder("utf8");
    child.stderr.on("data", (chunk) => {
      if (process.env.STUDY_DEBUG) process.stderr.write(chunk);
    });
    child.stdout.on("data", (chunk) => this.read(chunk));
    child.on("error", (error) => this.fail(error));
    child.on("exit", (code) => {
      const error = this.workerReady
        ? new Error("PP-OCRv6 识别进程意外退出，请重试。")
        : new Error(
            "PP-OCRv6 启动失败，请重装环境并检查模型下载。设置 STUDY_DEBUG=1 可查看详细错误。",
          );
      this.fail(code === 0 ? new Error("PP-OCRv6 worker stopped.") : error);
    });
    await new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        this.fail(new Error("PP-OCRv6 首次启动超过 10 分钟，请检查模型下载。"));
      }, 600000);
      const check = (line) => {
        let message;
        try {
          message = JSON.parse(line);
        } catch {
          return;
        }
        if (message.ready) {
          clearTimeout(timeout);
          this.workerReady = true;
          this.readyHandler = null;
          this.readyReject = null;
          resolve();
        }
      };
      this.readyHandler = check;
      this.readyReject = (error) => {
        clearTimeout(timeout);
        reject(error);
      };
      if (this.exitError) this.readyReject(this.exitError);
    });
  }

  read(chunk) {
    this.buffer += this.decoder.write(chunk);
    let end;
    while ((end = this.buffer.indexOf("\n")) >= 0) {
      const line = this.buffer.slice(0, end).trim();
      this.buffer = this.buffer.slice(end + 1);
      this.readyHandler?.(line);
      let message;
      try {
        message = JSON.parse(line);
      } catch {
        continue;
      }
      const pending = this.pending.get(message.id);
      if (!pending) continue;
      this.pending.delete(message.id);
      if (message.error) pending.reject(new Error(message.error));
      else {
        pending.resolve(message);
        this.scheduleShutdown();
      }
    }
  }

  scheduleShutdown() {
    clearTimeout(this.idleTimer);
    this.idleTimer = setTimeout(() => this.close(), 120000);
    this.idleTimer.unref();
  }

  readSettings() {
    let saved = {};
    try {
      saved = JSON.parse(fs.readFileSync(this.settingsPath, "utf8"));
    } catch {}
    const version = Object.hasOwn(versions, saved.version)
      ? saved.version
      : "PP-OCRv6_medium";
    const source = process.env.PADDLE_PDX_MODEL_SOURCE ||
      (modelSources.includes(saved.source) ? saved.source : "modelscope");
    return { version, source };
  }

  status() {
    const modelCache = path.join(
      os.homedir(),
      ".paddlex",
      "official_models",
    );
    const models = versions[this.settings.version].models.map((name) => {
      const directory = path.join(modelCache, name);
      let bytes = 0;
      let cached = false;
      if (fs.existsSync(directory)) {
        const stack = [directory];
        while (stack.length) {
          const current = stack.pop();
          for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
            const location = path.join(current, entry.name);
            if (entry.isDirectory()) stack.push(location);
            else if (entry.isFile()) {
              bytes += fs.statSync(location).size;
              if (entry.name === "inference.pdiparams") cached = true;
            }
          }
        }
      }
      return { name, cached, bytes };
    });
    const pythonManagedByEnvironment = Boolean(process.env.PADDLE_OCR_PYTHON);
    const sourceManagedByEnvironment = Boolean(process.env.PADDLE_PDX_MODEL_SOURCE);
    return {
      installed: fs.existsSync(this.python),
      pythonManagedByEnvironment,
      python: pythonManagedByEnvironment ? "自定义路径" : ".local/ocr-paddle",
      version: this.settings.version,
      source: this.settings.source,
      sourceManagedByEnvironment,
      models,
      cached: models.every((model) => model.cached),
    };
  }

  async configure({ version, source }) {
    if (!Object.hasOwn(versions, version))
      throw new Error("请选择支持的 PP-OCRv4 mobile 或 PP-OCRv6 medium。");
    if (!modelSources.includes(source))
      throw new Error("模型下载来源无效。");
    await this.close();
    fs.mkdirSync(path.dirname(this.settingsPath), { recursive: true });
    const temporary = `${this.settingsPath}.${randomUUID()}.tmp`;
    try {
      fs.writeFileSync(
        temporary,
        JSON.stringify({ version, source }, null, 2) + "\n",
        { encoding: "utf8", mode: 0o600 },
      );
      fs.renameSync(temporary, this.settingsPath);
    } catch (error) {
      fs.rmSync(temporary, { force: true });
      throw error;
    }
    this.settings = { version, source };
    return this.status();
  }

  fail(error) {
    if (this.exitError) return;
    const child = this.child;
    this.exitError = error;
    this.child = null;
    this.workerReady = false;
    this.readyReject?.(error);
    this.readyHandler = null;
    this.readyReject = null;
    for (const pending of this.pending.values()) pending.reject(error);
    this.pending.clear();
    if (child && child.exitCode === null && error.message.includes("10 分钟"))
      child.kill();
  }

  async close() {
    clearTimeout(this.idleTimer);
    const child = this.child;
    this.child = null;
    this.exitError = new Error("PP-OCRv6 worker closed");
    if (!child || child.exitCode !== null) return;
    await new Promise((resolve) => {
      child.once("exit", resolve);
      child.stdin.end();
      const timeout = setTimeout(() => child.kill(), 2000);
      child.once("exit", () => clearTimeout(timeout));
    });
  }
}
