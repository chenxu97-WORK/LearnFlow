import { ChoiceField, FilePicker } from "../components/antd.jsx";
import { Button, Alert, Card } from "../components/antd.jsx";
import { renderPage } from "../components/view.jsx";
export class FullBackupView {
  constructor({ api, modal, getToken, onRestore }) {
    Object.assign(this, { api, modal, getToken, onRestore });
  }

  download(course) {
    let scope = "current";
    this.modal(
      <div id="full-backup">
        <h2>把学习资料一起带走</h2>
        <p>
          备份包含原始资料、题库、草稿与答题记录、AI
          重点、补充讲解和个人笔记。模型调用凭据单独配置。
        </p>
        <label className="field">
          <span>备份哪些课程</span>
          <ChoiceField
            id="backup-scope"
            aria-label="备份哪些课程"
            onChange={(value) => {
              scope = value;
            }}
            options={[
              { value: "current", label: "当前课程" },
              { value: "all", label: "全部课程" },
            ]}
          />
        </label>
        <p className="note">
          备份含参考答案和个人笔记，请妥善保存。单份压缩备份最多 128
          MB，较大时请分别备份课程。
        </p>
        <Button
          onClick={async (event) => {
            const button = event.currentTarget,
              status = host.querySelector("#backup-status");
            button.disabled = true;
            status.textContent = "正在打包资料，请稍等…";
            try {
              const response = await fetch(
                `/api/backup/full?course=${encodeURIComponent(course)}&scope=${scope}`,
              );
              if (!response.ok) {
                const data = await response.json();
                throw new Error(data.error || "备份还没准备好，请重试。");
              }
              const blob = await response.blob();
              const url = URL.createObjectURL(blob),
                link = document.createElement("a");
              link.href = url;
              link.download = "training-full-backup.json.gz";
              link.click();
              setTimeout(() => URL.revokeObjectURL(url), 30000);
              status.textContent =
                "备份已准备好，请确认浏览器已经保存下载文件。";
            } catch (error) {
              status.textContent = error.message;
            } finally {
              button.disabled = false;
            }
          }}
          id="download-full-backup"
          type="button"
        >
          下载完整备份
        </Button>
        <p id="backup-status" role="status" />
      </div>,
    );
    const host = document.querySelector("#full-backup");
  }

  restore(course) {
    let selectedFile;
    this.modal(
      <div id="full-restore">
        <h2>恢复完整备份</h2>
        <p>先查看备份里有什么。确认后会新增课程，保留当前已有记录。</p>
        <fieldset id="backup-picker">
          <FilePicker
            aria-label="选择完整备份文件"
            id="full-backup-file"
            accept=".gz,application/gzip"
            onFiles={([file]) => {
              selectedFile = file;
              renderPage(preview, null);
              status.textContent = file.name;
            }}
          >
            <Button variant="secondary">选择完整备份文件</Button>
          </FilePicker>
        </fieldset>
        <Button id="preview-full-backup" type="button">
          查看备份内容
        </Button>
        <p id="restore-status" role="status" aria-live="polite" />
        <div id="restore-preview" />
      </div>,
    );
    const host = document.querySelector("#full-restore");
    const button = host.querySelector("#preview-full-backup"),
      status = host.querySelector("#restore-status"),
      preview = host.querySelector("#restore-preview"),
      picker = host.querySelector("#backup-picker");
    button.onclick = async () => {
      const file = selectedFile;
      if (!file) {
        status.textContent = "请先选择以前下载的完整备份。";
        return;
      }
      if (file.size > 128 * 1024 * 1024) {
        status.textContent = "这份备份超过 128 MB，请选择较小的课程备份。";
        return;
      }
      button.disabled = picker.disabled = true;
      renderPage(preview, "");
      status.textContent = "正在检查文件和学习记录…";
      try {
        const data = await this.api(
          `backup/preview?course=${encodeURIComponent(course)}`,
          {},
          {
            headers: {
              "X-Study-Token": this.getToken(),
              "Content-Type": "application/octet-stream",
            },
            body: file,
          },
        );
        if (!host.isConnected) return;
        renderPage(
          preview,
          <>
            <h3>将恢复 {data.courses.length} 门课程</h3>
            {data.courses.map((c, index) => (
              <Card key={index} className="panel">
                <h3>{c.name}</h3>
                <p>
                  {c.documents} 份资料 · {c.files} 份原文件 · {c.questions} 道题
                </p>
                <p>
                  {c.answers} 条作答 · {c.sessions} 次练习
                  {c.unfinished ? `（${c.unfinished} 次未完成）` : ""}
                </p>
                <p>
                  {c.aiResults} 份 AI 内容 · {c.notes} 份笔记与反馈
                </p>
                {c.missingFiles ? (
                  <Alert className="warning" variant="warning" role="status">
                    有 {c.missingFiles}{" "}
                    份资料原文件不在备份中，仍会恢复已保存文字和学习记录。
                  </Alert>
                ) : (
                  ""
                )}
              </Card>
            ))}
            <p className="note">
              所有课程将作为新课程恢复。未完成的读取或导入会暂停，确认后可主动重试；模型凭据需要在目标设备另行配置。
            </p>
            <Button
              onClick={async (event) => {
                const confirm = event.currentTarget;
                confirm.disabled = button.disabled = picker.disabled = true;
                status.textContent = "正在恢复资料和学习记录，请稍等…";
                try {
                  const restored = await this.api(
                    `backup/restore?course=${encodeURIComponent(course)}`,
                    { token: data.token },
                  );
                  if (host.isConnected) await this.onRestore(restored);
                } catch (error) {
                  if (host.isConnected) {
                    status.textContent = error.message;
                    confirm.disabled =
                      button.disabled =
                      picker.disabled =
                        false;
                  }
                }
              }}
              id="confirm-full-restore"
              type="button"
            >
              确认恢复为新课程
            </Button>
          </>,
        );
        status.textContent = "检查完成，尚未恢复任何课程。";
      } catch (error) {
        if (host.isConnected) status.textContent = error.message;
      } finally {
        if (host.isConnected) button.disabled = picker.disabled = false;
      }
    };
  }
}
