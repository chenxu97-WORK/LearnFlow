import React from "react";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { Alert, LearningConfigProvider } from "./antd.jsx";

const roots = new Map();
let revision = 0;

export function renderComponent(target, element) {
  for (const [child, root] of roots) {
    if (!child.isConnected || (child !== target && target.contains(child))) {
      flushSync(() => root.unmount());
      roots.delete(child);
    }
  }
  let root = roots.get(target);
  if (!root) {
    target.replaceChildren();
    root = createRoot(target);
    roots.set(target, root);
  }
  flushSync(() =>
    root.render(<LearningConfigProvider>{element}</LearningConfigProvider>),
  );
}

export function renderNotice(target, message, variant = "success") {
  renderComponent(
    target,
    <Alert variant={variant} role={variant === "danger" ? "alert" : "status"}>
      {message}
    </Alert>,
  );
}

export function renderPage(target, element) {
  if (target)
    renderComponent(
      target,
      <React.Fragment key={++revision}>{element}</React.Fragment>,
    );
}
