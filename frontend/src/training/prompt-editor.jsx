import React, { useRef, useState } from "react";
import { Alert, Button, Card, Input, Segmented, Space, Typography } from "antd";

const modes = ["更清晰", "更精简", "分点表达"];

export function PromptEditor({ api, prompt, value, onChange, onRestore, saving }) {
  const [selection, select] = useState([0, 0]);
  const [scope, setScope] = useState(null);
  const [mode, setMode] = useState(modes[0]);
  const [suggestion, setSuggestion] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [undo, setUndo] = useState(null);
  const request = useRef(0);
  const selected = selection[1] > selection[0];

  function dismiss() {
    request.current++;
    setScope(null);
    setBusy(false);
    setError("");
    setSuggestion("");
  }

  async function generate(span, style) {
    const version = ++request.current;
    setScope(span);
    setMode(style);
    setBusy(true);
    setError("");
    setSuggestion("");
    try {
      const { text } = await api("platform/models/prompts/polish", {
        id: prompt.id, mode: style, text: span.original.slice(span.start, span.end),
      });
      if (version !== request.current) return;
      if (span.original.length - (span.end - span.start) + text.length > 12000)
        throw new Error("采用这条建议后将超过 12000 字，请选择较短的段落再试。");
      setSuggestion(text);
    } catch (e) {
      if (version === request.current) setError(e.message);
    } finally {
      if (version === request.current) setBusy(false);
    }
  }

  function start() {
    generate({ original: value, start: selected ? selection[0] : 0,
      end: selected ? selection[1] : value.length, selected }, mode);
  }

  function change(text) {
    dismiss();
    select([0, 0]);
    onChange(text);
  }

  return <div className="prompt-polish">
    <div className="prompt-polish-tools">
      <Typography.Text strong>提示词</Typography.Text>
      <Space>
        <Button type="link" disabled={saving || value === prompt.defaultPrompt} onClick={onRestore}>恢复默认</Button>
        <Button className="prompt-magic" disabled={saving || !value.trim() || busy || (!prompt.configured && prompt.model !== "local")}
          onMouseDown={e => e.preventDefault()} onClick={start}>✦ {selected ? "润色选区" : "AI 润色"}</Button>
      </Space>
    </div>
    <Input.TextArea aria-label="提示词" value={value} maxLength={12000} rows={8} disabled={saving}
      onSelect={e => select([e.target.selectionStart, e.target.selectionEnd])}
      onChange={e => { setUndo(null); change(e.target.value); }} />
    <div className="prompt-polish-tools"><Typography.Text type="secondary">
      {prompt.model === "local" ? "AI 润色使用 Qwen4-Max" : "可选中一句，单独润色"}
    </Typography.Text><Typography.Text type="secondary">{value.length} / 12000</Typography.Text></div>
    {scope && <Card size="small" className="prompt-suggestion" title={scope.selected ? "✦ 选区润色建议" : "✦ 全文润色建议"}>
      <Segmented options={modes} value={mode} onChange={style => generate(scope, style)} />
      <div aria-live="polite" className="prompt-suggestion-text">{busy ? "正在润色…" : suggestion}</div>
      {error && <Alert type="error" showIcon title={error} action={<Button onClick={() => generate(scope, mode)}>重试</Button>} />}
      <Space><Button onClick={dismiss}>放弃</Button><Button type="primary"
        disabled={saving || !suggestion || value !== scope.original || suggestion === value.slice(scope.start, scope.end)}
        onClick={() => {
          setUndo(value);
          change(value.slice(0, scope.start) + suggestion + value.slice(scope.end));
        }}>采用建议</Button></Space>
    </Card>}
    {undo !== null && <Button type="link" disabled={saving} onClick={() => { change(undo); setUndo(null); }}>撤销润色</Button>}
  </div>;
}
