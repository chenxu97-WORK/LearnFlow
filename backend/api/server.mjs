import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { randomBytes } from "node:crypto";
import { requireValue } from "../platform/validation.mjs";
import {
  Store,
  Study,
  Documents,
  Materials,
  Imports,
  TrainingAI,
  DocumentQA,
  Reading,
  FullBackup,
} from "../modules/training/index.mjs";
import { createApiRouter } from "./training-router.mjs";
import { createModelGateway } from "../platform/llm/index.mjs";
import { ModelSettings } from "../platform/llm/settings.mjs";

export const projectRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../..",
);
const appDir = path.join(projectRoot, "app");

export function createApp({
  root = projectRoot,
  dataDir,
  port = 47831,
  modelEnv,
  modelFetch,
} = {}) {
  const models = createModelGateway({
    root,
    dataDir,
    env: modelEnv,
    fetchImpl: modelFetch,
  });
  const modelSettings = new ModelSettings({
    root,
    env: modelEnv,
    gateway: models,
  });
  const store = new Store(root, dataDir);
  store.initialize();
  const study = new Study(store);
  const documents = new Documents(store, { models });
  const materials = new Materials(store, documents, study);
  documents.catalog("economics");
  const imports = new Imports(store, documents, { models, modelSettings });
  const trainingAI = new TrainingAI({
    store,
    documents,
    study,
    models,
    modelSettings,
  });
  const documentQA = new DocumentQA({
    store,
    documents,
    study,
    models,
    modelSettings,
  });
  const reading = new Reading({ store, documents, study });
  const fullBackup = new FullBackup({ store, study, trainingAI });
  const csrf = randomBytes(24).toString("hex");
  let boundPort = port;
  const send = (res, status, data, headers = {}) => {
    res.writeHead(status, {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      ...headers,
    });
    res.end(
      Buffer.isBuffer(data) || typeof data === "string"
        ? data
        : JSON.stringify(data),
    );
  };
  const readBytes = async (req, limit = 43 * 1024 * 1024) => {
    const parts = [];
    let size = 0;
    for await (const part of req) {
      size += part.length;
      requireValue(size <= limit, "这份文件太大，请拆分后再添加。", 413);
      parts.push(part);
    }
    return Buffer.concat(parts);
  };
  const readBody = async (req) => {
    try {
      return JSON.parse((await readBytes(req)).toString("utf8") || "{}");
    } catch (error) {
      if (error.status) throw error;
      throw Object.assign(new Error("请求 JSON 格式错误"), { status: 400 });
    }
  };
  const apiRouter = createApiRouter({
    root,
    store,
    study,
    documents,
    materials,
    imports,
    models,
    modelSettings,
    trainingAI,
    documentQA,
    reading,
    fullBackup,
    send,
    readBytes,
    readBody,
    csrf,
  });
  const server = http.createServer(async (req, res) => {
    try {
      const expectedOrigin = `http://127.0.0.1:${boundPort}`;
      requireValue(
        req.headers.host === `127.0.0.1:${boundPort}` ||
          req.headers.host === `localhost:${boundPort}`,
        "主机地址无效",
        403,
      );
      const url = new URL(req.url, expectedOrigin);
      const route = url.pathname;
      if (route.startsWith("/api/"))
        return await apiRouter(req, res, { url, route, boundPort });
      requireValue(req.method === "GET", "方法不支持", 405);
      if (route.startsWith("/assets/")) {
        const assetRoot = path.resolve(appDir, "public", "assets");
        const assetPath = path.resolve(
          assetRoot,
          decodeURIComponent(route.slice("/assets/".length)),
        );
        requireValue(
          assetPath.startsWith(assetRoot + path.sep) &&
            fs.existsSync(assetPath) &&
            fs.statSync(assetPath).isFile(),
          "页面资源不存在",
          404,
        );
        const types = {
          ".js": "text/javascript",
          ".mjs": "text/javascript",
          ".wasm": "application/wasm",
          ".css": "text/css",
          ".svg": "image/svg+xml",
          ".woff": "font/woff",
          ".woff2": "font/woff2",
          ".ttf": "font/ttf",
        };
        res.writeHead(200, {
          "Content-Type": `${types[path.extname(assetPath)] || "application/octet-stream"}; charset=utf-8`,
          "Cache-Control": "no-store",
          "Content-Security-Policy":
            "default-src 'self'; style-src 'self' 'unsafe-inline'; script-src 'self' 'wasm-unsafe-eval'; img-src 'self' data:; font-src 'self' data:; object-src 'none'; frame-ancestors 'none'",
        });
        return res.end(fs.readFileSync(assetPath));
      }
      if (route === "/learnflow-logo.svg") {
        const logoPath = path.join(appDir, "public", "assets", "learnflow-logo.svg");
        requireValue(fs.existsSync(logoPath), "页面资源不存在", 404);
        res.writeHead(200, {
          "Content-Type": "image/svg+xml; charset=utf-8",
          "Cache-Control": "no-store",
          "Content-Security-Policy":
            "default-src 'none'; style-src 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'",
        });
        return res.end(fs.readFileSync(logoPath));
      }
      const files = {
        "/": ["assets/index.html", "text/html"],
      };
      requireValue(files[route], "页面不存在", 404);
      const [name, type] = files[route];
      res.writeHead(200, {
        "Content-Type": `${type}; charset=utf-8`,
        "Cache-Control": "no-store",
        "Content-Security-Policy":
          "default-src 'self'; style-src 'self' 'unsafe-inline'; script-src 'self' 'wasm-unsafe-eval'; img-src 'self' data:; font-src 'self' data:; object-src 'none'; frame-ancestors 'none'",
      });
      res.end(fs.readFileSync(path.join(appDir, "public", name)));
    } catch (error) {
      if (!res.headersSent)
        send(res, error.status || 500, {
          error: error.status
            ? error.message
            : "处理失败，请查看终端或稍后重试",
          detail: process.env.STUDY_DEBUG ? error.message : undefined,
        });
      else res.end();
      if (!error.status) console.error(error);
    }
  });
  return {
    server,
    store,
    study,
    documents,
    imports,
    models,
    listen: () =>
      new Promise((resolve) =>
        server.listen(port, "127.0.0.1", () => {
          boundPort = server.address().port;
          resolve(`http://127.0.0.1:${boundPort}`);
        }),
      ),
    close: async () => {
      await new Promise((resolve) => server.close(resolve));
      await imports.close();
      await documents.close();
      store.close();
    },
  };
}

export async function startServer({
  port = Number(process.env.STUDY_PORT) || 47831,
} = {}) {
  const app = createApp({ port });
  app.server.on("error", (error) => {
    console.error(
      error.code === "EADDRINUSE"
        ? "端口已被使用，请打开 http://127.0.0.1:47831 或设置 STUDY_PORT。"
        : error,
    );
    app.store.close();
    process.exitCode = 1;
  });
  console.log(`部门员工培训平台已启动 ${await app.listen()}`);
  for (const signal of ["SIGINT", "SIGTERM"])
    process.on(signal, async () => {
      await app.close();
      process.exit(0);
    });
  return app;
}
