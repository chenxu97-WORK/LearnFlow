import { randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { createParser } from "eventsource-parser";
import { application } from "./config.mjs";

const failure = (code, message, status) =>
  Object.assign(new Error(message), { code, status });

export class ModelGateway {
  #configs;
  #fetch;
  #audit;
  #now;
  #calls = [];
  #inFlight = 0;

  constructor({
    configs,
    fetchImpl = fetch,
    audit = () => {},
    now = Date.now,
  }) {
    this.#configs = new Map(
      configs.map((config) => [config.id, { ...config }]),
    );
    this.#fetch = fetchImpl;
    this.#audit = audit;
    this.#now = now;
  }

  status() {
    return {
      application,
      models: [...this.#configs.values()].map(
        ({ id, name, endpoint, model, authorization, timeoutMs }) => ({
          id,
          name,
          endpoint,
          model,
          timeoutMs,
          configured: Boolean(authorization),
          missing: authorization ? [] : ["DEPT_LLM_APP_ID"],
        }),
      ),
    };
  }

  replaceConfigs(configs) {
    this.#configs = new Map(configs.map((config) => [config.id, { ...config }]));
  }

  async check(id) {
    return this.complete(id, {
      purpose: "connection-check-v1",
      messages: [
        { role: "system", content: "你是部门员工培训系统的连接检测助手。" },
        {
          role: "user",
          content: "这是合成连接测试，不包含业务资料。请只回复：连接成功。",
        },
      ],
    });
  }

  // 业务域在调用前负责资料访问权限、脱敏、提示模板与输出结构检查。
  // 此模块只处理文本协议，不读取数据库、资料文件或聊天记录。
  async complete(id, { messages, purpose, jsonOutput = false, onContent, waitForRateLimit = false }) {
    const config = this.#configs.get(id);
    if (!config) throw failure("MODEL_NOT_FOUND", "没有配置这个模型。", 404);
    if (!config.authorization)
      throw failure(
        "MODEL_NOT_CONFIGURED",
        "请先在本机配置对外产品演示应用的调用 ID。",
        503,
      );
    const hasImage = Array.isArray(messages) && messages.some(
      (message) =>
        Array.isArray(message?.content) &&
        message.content.some((part) => part?.type === "image_url"),
    );
    if (
      !Array.isArray(messages) ||
      !messages.length ||
      messages.some(
        (message) =>
          !message ||
          !["system", "user", "assistant"].includes(message.role) ||
          !(typeof message.content === "string" || Array.isArray(message.content)) ||
          (Array.isArray(message.content) &&
            message.content.some(
              (part) =>
                !part ||
                (part.type === "text" && typeof part.text !== "string") ||
                (part.type === "image_url" &&
                  (typeof part.image_url?.url !== "string" ||
                    !/^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/]+=*$/.test(
                      part.image_url.url,
                    ))) ||
                !["text", "image_url"].includes(part.type),
            )),
      ) ||
      typeof purpose !== "string" ||
      !/^[a-z0-9-]{1,80}$/.test(purpose)
    )
      throw failure(
        "MODEL_INPUT_INVALID",
        "模型调用需要文字消息和明确的任务类型。",
        400,
      );
    const body = JSON.stringify({
      messages: messages.map(({ role, content }) => ({ role, content })),
      ...(config.model ? { model: config.model } : {}),
      ...(jsonOutput ? { response_format: { type: "json_object" } } : {}),
      stream: Boolean(onContent),
    });
    if (Buffer.byteLength(body) > (hasImage ? 8 * 1024 * 1024 : 100 * 1024))
      throw failure(
        "MODEL_INPUT_TOO_LARGE",
        "本次发送的文字超过接口 100 KB 限制，请分段处理。",
        413,
      );

    let started = this.#now();
    this.#calls = this.#calls.filter((at) => started - at < 60000);
    while (waitForRateLimit && (this.#calls.length >= 20 || this.#inFlight >= 2)) {
      await delay(this.#calls.length >= 20 ? Math.max(1, this.#calls[0] + 60000 - started) : 500);
      started = this.#now();
      this.#calls = this.#calls.filter((at) => started - at < 60000);
    }
    // 两种模型共用同一应用身份的窗口；不把 20 次/分钟理解为 20 并发。
    if (this.#calls.length >= 20 || this.#inFlight >= 2)
      throw failure("MODEL_RATE_LIMIT", "模型调用较多，请稍后再试。", 429);
    this.#calls.push(started);
    this.#inFlight++;
    const record = {
      id: randomUUID(),
      at: new Date(started).toISOString(),
      application: application.registryId,
      provider: config.id,
      purpose,
      requestedModel: config.model || null,
    };
    try {
      let response;
      try {
        response = await this.#fetch(config.endpoint, {
          method: "POST",
          redirect: "error",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${config.authorization}`,
          },
          body,
          signal: AbortSignal.timeout(config.timeoutMs),
        });
      } catch (error) {
        if (["TimeoutError", "AbortError"].includes(error?.name))
          throw failure("MODEL_TIMEOUT", "模型响应超时，请稍后重试。", 504);
        throw failure(
          "MODEL_NETWORK",
          "暂时无法连接部门模型服务，请检查网络或稍后重试。",
          502,
        );
      }
      if (!response.ok) {
        await response.body?.cancel();
        if ([401, 403].includes(response.status))
          throw failure(
            "MODEL_AUTH",
            "模型服务未允许本次调用，请核对应用 ID 和接口订阅。",
            502,
          );
        if (response.status === 429)
          throw failure(
            "MODEL_RATE_LIMIT",
            "模型服务繁忙或额度暂不可用，请稍后再试。",
            429,
          );
        throw failure(
          "MODEL_UPSTREAM",
          "部门模型服务暂时没有完成请求，请稍后重试。",
          502,
        );
      }
      const data = onContent && response.headers.get("content-type")?.includes("text/event-stream")
        ? await this.#readStream(response, onContent)
        : await this.#readResponse(response);
      const content = data?.choices?.[0]?.message?.content;
      if (data?.error || typeof content !== "string" || !content.trim())
        throw failure(
          "MODEL_RESPONSE_INVALID",
          "模型没有返回可读取的文字，请检查接口响应格式或应用订阅。",
          502,
        );
      const usage = {};
      for (const key of ["prompt_tokens", "completion_tokens", "total_tokens"])
        if (Number.isSafeInteger(data.usage?.[key]) && data.usage[key] >= 0)
          usage[key] = data.usage[key];
      const model =
        typeof data.model === "string" ? data.model.slice(0, 200) : null;
      Object.assign(record, { outcome: "success", model, usage });
      // 不传播 reasoning_content 或未经筛选的供应商响应。
      return { provider: config.id, model, content, usage, callId: record.id };
    } catch (error) {
      record.outcome = error.code || "MODEL_UPSTREAM";
      throw error;
    } finally {
      this.#inFlight--;
      record.durationMs = this.#now() - started;
      try {
        await this.#audit(record);
      } catch {
        // 调用成功不能因为日志写入失败被误报成模型失败并造成重复计费。
        console.error("模型调用记录未能保存。");
      }
    }
  }

  async #readStream(response, onContent) {
    let content = "", model, usage, finished = false, bytes = 0;
    const invalid = () => failure("MODEL_RESPONSE_INVALID", "回答流中断，请重试。", 502);
    const parser = createParser({ onEvent: ({ data }) => {
      if (data === "[DONE]") { finished = true; return; }
      const frame = JSON.parse(data);
      if (frame.error) throw invalid();
      model = frame.model ?? model;
      usage = frame.usage ?? usage;
      const choice = frame.choices?.[0];
      if (choice?.finish_reason === "stop") finished = true;
      if (typeof choice?.delta?.content === "string" && choice.delta.content) {
        content += choice.delta.content;
        onContent(content);
      }
    }});
    const decoder = new TextDecoder();
    try {
      for await (const chunk of response.body) {
        bytes += chunk.byteLength;
        if (bytes > 2 * 1024 * 1024) throw invalid();
        parser.feed(decoder.decode(chunk, { stream: true }));
      }
      parser.feed(decoder.decode());
      if (!finished) throw invalid();
    } catch { throw invalid(); }
    return { model, usage, choices: [{ message: { content } }] };
  }

  async #readResponse(response) {
    try {
      const chunks = [];
      let length = 0;
      for await (const chunk of response.body) {
        length += chunk.length;
        if (length > 2 * 1024 * 1024)
          throw failure(
            "MODEL_RESPONSE_INVALID",
            "模型返回内容过大，请缩小任务后再试。",
            502,
          );
        chunks.push(chunk);
      }
      return JSON.parse(Buffer.concat(chunks).toString("utf8"));
    } catch (error) {
      if (error.code === "MODEL_RESPONSE_INVALID") throw error;
      if (["TimeoutError", "AbortError"].includes(error?.name))
        throw failure("MODEL_TIMEOUT", "模型响应超时，请稍后重试。", 504);
      throw failure(
        "MODEL_RESPONSE_INVALID",
        "模型没有返回可读取的结果，请检查接口响应格式。",
        502,
      );
    }
  }
}
