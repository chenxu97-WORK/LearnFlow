import React from "react";
import { Spin } from "antd";

export function PageLoading({ children, className = "", ...props }) {
  return (
    <div className={`page-loading ${className}`} role="status" {...props}>
      <Spin size="large" aria-hidden="true" />
      <span>{children}</span>
    </div>
  );
}
