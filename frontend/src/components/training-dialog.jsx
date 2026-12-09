import { createRef, useEffect, useImperativeHandle, useState } from "react";
import { flushSync } from "react-dom";
import { Modal } from "antd";

export const trainingDialog = createRef();

export function TrainingDialog() {
  const [title, setTitle] = useState(null);
  const close = () => {
    flushSync(() => setTitle(null));
    document.querySelector("#dialog")?.dispatchEvent(new Event("close"));
  };
  const requestClose = () => {
    const host = document.querySelector("#dialog");
    if (host.dispatchEvent(new Event("cancel", { cancelable: true }))) close();
  };
  useEffect(() => {
    if (title === null) return;
    const onKeyDown = (event) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      if (document.querySelector('#dialog [role="combobox"][aria-expanded="true"]')) return;
      event.preventDefault();
      requestClose();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [title]);
  useImperativeHandle(
    trainingDialog,
    () => ({
      open: title !== null,
      show: (label) => flushSync(() => setTitle(label)),
      close,
    }),
    [title],
  );
  return (
    <Modal
      open={title !== null}
      title={<h2 className="training-modal-title">{title}</h2>}
      footer={null}
      centered
      forceRender
      className="training-modal"
      width="min(var(--training-modal-width, 900px), calc(100vw - 2rem))"
      mask={{ closable: false }}
      keyboard={false}
      closable={{ "aria-label": "关闭弹窗" }}
      closeIcon={
        <span id="close-dialog" aria-label="关闭弹窗">
          ×
        </span>
      }
      onCancel={requestClose}
      styles={{ header: { margin: 0 }, body: { minWidth: 0 } }}
    >
      <div id="dialog" className="learning-dialog" hidden={title === null}>
        <div id="dialog-body" />
      </div>
    </Modal>
  );
}
