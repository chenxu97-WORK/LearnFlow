import React from "react";
import {
  Alert as AntAlert,
  Badge as AntBadge,
  Button as AntButton,
  Card as AntCard,
  ConfigProvider,
  Form as AntForm,
  Input,
  Progress,
  Select,
  Upload,
} from "antd";

export const learningTheme = {
  token: {
    colorPrimary: "#1677ff",
    colorInfo: "#1677ff",
    colorBgLayout: "#f5f5f5",
    colorText: "rgba(0, 0, 0, 0.88)",
    colorTextSecondary: "rgba(0, 0, 0, 0.45)",
    colorBorder: "#d9d9d9",
    colorSuccess: "#52c41a",
    colorWarning: "#faad14",
    colorError: "#ff4d4f",
    borderRadius: 6,
    fontSize: 14,
    lineHeight: 1.6,
    fontFamily:
      'Inter, "Segoe UI", "Microsoft YaHei UI", "Microsoft YaHei", sans-serif',
    controlHeight: 40,
  },
};

export function LearningConfigProvider({ children }) {
  return <ConfigProvider theme={learningTheme}>{children}</ConfigProvider>;
}

export function Button({
  variant = "primary",
  as,
  type,
  size,
  children,
  ...props
}) {
  const buttonType =
    {
      primary: "primary",
      danger: "primary",
      "outline-primary": "default",
      secondary: "default",
      tertiary: "text",
      link: "link",
    }[variant] || "default";
  return (
    <AntButton
      {...props}
      href={as === "a" ? props.href : undefined}
      type={buttonType}
      danger={variant === "danger"}
      size={size === "sm" ? "small" : size}
      htmlType={as === "a" ? undefined : type}
      autoInsertSpace={false}
    >
      {children}
    </AntButton>
  );
}

export function Card({ hasBody = true, as: _as, children, ...props }) {
  return (
    <AntCard {...props} styles={{ body: { padding: 0 } }}>
      {children}
    </AntCard>
  );
}

export function Form({ children, onSubmit, ...props }) {
  return (
    <AntForm {...props} onSubmitCapture={onSubmit}>
      {children}
    </AntForm>
  );
}

export function ChoiceField({
  options,
  defaultValue,
  name,
  onChange,
  ...props
}) {
  const [value, setValue] = React.useState(defaultValue ?? options[0]?.value);
  return (
    <>
      <Select
        {...props}
        value={value}
        options={options}
        onChange={(next) => {
          setValue(next);
          onChange?.(next);
        }}
      />
      {name && (
        <Input
          type="hidden"
          name={name}
          value={value ?? ""}
          readOnly
          disabled={props.disabled}
        />
      )}
    </>
  );
}

export function FilePicker({ onFiles, children, ...props }) {
  return (
    <Upload
      {...props}
      showUploadList={false}
      beforeUpload={(file, batch) => {
        if (file === batch[0]) onFiles(batch);
        return Upload.LIST_IGNORE;
      }}
    >
      {children}
    </Upload>
  );
}

Form.Group = function FormGroup({ controlId, children, ...props }) {
  return (
    <div {...props}>
      {React.Children.map(children, (child) =>
        React.isValidElement(child)
          ? React.cloneElement(
              child,
              child.type === Form.Label
                ? { htmlFor: controlId }
                : { id: controlId },
            )
          : child,
      )}
    </div>
  );
};
Form.Label = function FormLabel(props) {
  return <label {...props} />;
};
Form.Control = function FormControl({ as, children, defaultValue, ...props }) {
  if (as === "textarea")
    return <Input.TextArea defaultValue={defaultValue} {...props} />;
  return <Input defaultValue={defaultValue} {...props} />;
};

export function Alert({ variant = "info", children, ...props }) {
  const type =
    { danger: "error", warning: "warning", success: "success" }[variant] ||
    variant;
  return <AntAlert {...props} type={type} title={children} showIcon />;
}

export function Badge({ children, ...props }) {
  return <AntBadge color="blue" text={children} {...props} />;
}

export function ProgressBar({ now = 0, max = 100, ...props }) {
  return (
    <Progress
      {...props}
      percent={max ? (now / max) * 100 : 0}
      showInfo={false}
    />
  );
}
