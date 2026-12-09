import fs from "node:fs";
import path from "node:path";
import { parseEnv } from "node:util";

export const application = Object.freeze({
  name: "八一数科_对外产品演示",
  registryId: "app-005",
  displayCode: "030024",
});

export function loadModelConfig({ root, env = process.env } = {}) {
  const file = path.join(root, ".local", "models.env");
  const values = {
    ...(fs.existsSync(file) ? parseEnv(fs.readFileSync(file, "utf8")) : {}),
    ...env,
  };
  const timeout = Number(values.DEPT_LLM_TIMEOUT_MS || 60000);
  if (!Number.isInteger(timeout) || timeout < 1000 || timeout > 900000)
    throw new Error("模型等待时间需设置在 1000 到 900000 毫秒之间。");
  const authorization = String(values.DEPT_LLM_APP_ID || "").trim();
  if (/[\r\n]/.test(authorization))
    throw new Error("模型应用 ID 不能包含换行。");
  return [
    {
      id: "qwen4-max",
      name: "Qwen4-Max",
      endpoint:
        values.DEPT_LLM_QWEN_URL ||
        "https://jcpt-open.cscec.com/aijsxmywyapi/0510220001/v1.0/qwen_4_max_public/chat/completions",
      model: String(values.DEPT_LLM_QWEN_MODEL || "").trim(),
    },
    {
      id: "deepseek-v4.1-flash",
      name: "DeepSeek v4.1 Flash",
      endpoint:
        values.DEPT_LLM_FLASH_URL ||
        "https://jcpt-open.cscec.com/aijsxmywyapi/0510220001/v1.0/deepseek_v4_dot_1_flash_public/chat/completions",
      model: String(
        values.DEPT_LLM_FLASH_MODEL || "deepseek-v4.1-flash",
      ).trim(),
    },
  ].map((config) => {
    let url;
    try {
      url = new URL(config.endpoint);
    } catch {
      throw new Error(`${config.name} 的模型地址无效。`);
    }
    if (
      url.protocol !== "https:" ||
      url.username ||
      url.password ||
      url.search ||
      url.hash ||
      !url.pathname.endsWith("/chat/completions")
    )
      throw new Error(
        `${config.name} 需要不含凭据或查询参数的 HTTPS 对话接口地址。`,
      );
    return { ...config, endpoint: url.href, authorization, timeoutMs: timeout };
  });
}
