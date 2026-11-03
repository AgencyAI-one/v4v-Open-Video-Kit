"use client";
import { useEffect, useRef, useState } from "react";
import { useEditorHost } from "./host.js";

import { Icon } from "./EditorIcon.js";
import s from "./editor.module.css";
type Collaborator = { userId: string; email: string; access: "read" | "write" };
export function EditorSharing({
  projectId,
  onClose,
  onChanged,
  onTransferred,
}: {
  projectId: string;
  onClose: () => void;
  onChanged: () => Promise<void>;
  onTransferred: () => void;
}) {
  const { request: editorRequest, projectUrl: editorProjectPath } = useEditorHost();
  const [collaborators, setCollaborators] = useState<Collaborator[]>([]);
  const [email, setEmail] = useState("");
  const [access, setAccess] = useState<"read" | "write">("read");
  const [notifyByEmail, setNotifyByEmail] = useState(false);
  const [projectLink, setProjectLink] = useState("");
  const [copied, setCopied] = useState(false);
  const copyTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [transferEmail, setTransferEmail] = useState("");
  const [confirmTransfer, setConfirmTransfer] = useState(false);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const dialog = useRef<HTMLDivElement>(null);
  const endpoint = `/api/video-editor/${projectId}/sharing`;
  async function load() {
    const data = await editorRequest<{ collaborators: Collaborator[] }>(
      endpoint,
    );
    setCollaborators(data.collaborators);
  }
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    dialog.current?.focus();
    setProjectLink(
      new URL(editorProjectPath(projectId), window.location.origin).toString(),
    );
    void load()
      .catch((e) => setError(e.message))
      .finally(() => setBusy(false));
    return () => {
      previous?.focus();
      if (copyTimer.current) clearTimeout(copyTimer.current);
    };
  }, []);
  async function copyProjectLink() {
    setError("");
    try {
      await navigator.clipboard.writeText(projectLink);
      setCopied(true);
      if (copyTimer.current) clearTimeout(copyTimer.current);
      copyTimer.current = setTimeout(() => setCopied(false), 2500);
    } catch {
      setCopied(false);
      setError(
        "Could not copy the link. Select the project link below and copy it manually.",
      );
    }
  }
  async function change(input: Record<string, string>) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const result = await editorRequest<{
        emailNotification?: "sent" | "failed";
      }>(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...input,
          ...(input.action === "share" ? { notifyByEmail } : {}),
        }),
      });
      if (input.action === "transfer") {
        onTransferred();
        return;
      }
      await onChanged();
      await load();
      setEmail("");
      setNotice(
        input.action === "remove"
          ? "Access removed."
          : result.emailNotification === "sent"
            ? "Project access updated. Email notification sent."
            : result.emailNotification === "failed"
              ? "Project access updated, but the email could not be sent. Copy the project link to notify the user."
              : "Project access updated.",
      );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className={s.modalBackdrop}>
      <div
        className={s.dialog}
        ref={dialog}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label="Share editor project"
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            event.stopPropagation();
            if (!busy) onClose();
          }
          if (event.key === "Tab") {
            const controls = dialog.current?.querySelectorAll<HTMLElement>(
              "button:not(:disabled),input:not(:disabled),select:not(:disabled),a[href]",
            );
            const first = controls?.[0],
              last = controls?.[controls.length - 1];
            if (
              event.shiftKey &&
              (document.activeElement === first ||
                document.activeElement === dialog.current)
            ) {
              event.preventDefault();
              last?.focus();
            } else if (!event.shiftKey && document.activeElement === last) {
              event.preventDefault();
              first?.focus();
            }
          }
        }}
      >
        <div className={s.modalHeader}>
          <h2>Share project</h2>
          <button aria-label="Close sharing" disabled={busy} onClick={onClose}>
            <Icon name="close" />
          </button>
        </div>
        <div className={s.dialogBody}>
          <p className={s.mutedHint}>
            Invite an existing V4V user by email. Access includes the media used
            in this project.
          </p>
          {error ? <p role="alert">{error}</p> : null}
          {notice ? <p role="status">{notice}</p> : null}
          <form
            className={s.sharingForm}
            onSubmit={(e) => {
              e.preventDefault();
              void change({ action: "share", email, access });
            }}
          >
            <label className={s.field}>
              <span>V4V user email</span>
              <input
                type="email"
                required
                maxLength={320}
                value={email}
                disabled={busy}
                onChange={(e) => setEmail(e.target.value)}
              />
            </label>
            <label className={s.field}>
              <span>Access level</span>
              <select
                value={access}
                disabled={busy}
                onChange={(e) => setAccess(e.target.value as "read" | "write")}
              >
                <option value="read">Read — view only</option>
                <option value="write">Write — make changes</option>
              </select>
            </label>
            <label className={s.notifyCheckbox}>
              <input
                type="checkbox"
                checked={notifyByEmail}
                disabled={busy}
                onChange={(e) => setNotifyByEmail(e.target.checked)}
              />
              Notify user by email
            </label>
            <button
              className={s.primaryButton}
              disabled={busy || !email.trim()}
            >
              Share project
            </button>
          </form>
          <div className={s.fieldDivider}>Project link</div>
          <p className={s.mutedHint}>
            Send this link to the people you shared with. Only invited users can
            open it after signing in.
          </p>
          <label className={s.field}>
            <span>Shared project link</span>
            <input
              type="url"
              readOnly
              value={projectLink}
              onFocus={(e) => e.currentTarget.select()}
            />
          </label>
          <button
            className={s.secondaryButton}
            disabled={!projectLink}
            onClick={() => void copyProjectLink()}
          >
            <Icon name="copy" size={16} />
            {copied ? "Copied!" : "Copy project link"}
          </button>
          <div className={s.fieldDivider}>People with access</div>
          {!busy && !collaborators.length ? (
            <p className={s.mutedHint}>Only you have access.</p>
          ) : null}
          {collaborators.map((person) => (
            <div className={s.collaborator} key={person.userId}>
              <span>{person.email}</span>
              <select
                aria-label={`Access for ${person.email}`}
                value={person.access}
                disabled={busy}
                onChange={(e) =>
                  void change({
                    action: "share",
                    email: person.email,
                    access: e.target.value,
                  })
                }
              >
                <option value="read">Read</option>
                <option value="write">Write</option>
              </select>
              <button
                className={s.textButton}
                disabled={busy}
                onClick={() =>
                  void change({ action: "remove", userId: person.userId })
                }
              >
                Remove
              </button>
            </div>
          ))}
          <div className={s.fieldDivider}>Transfer ownership</div>
          <p className={s.mutedHint}>
            Move this project to another V4V user. Other collaborators keep
            their access. You will lose access; the new owner can invite you
            again. Source files remain in their original Libraries.
          </p>
          <form
            className={s.sharingForm}
            onSubmit={(e) => {
              e.preventDefault();
              if (confirmTransfer)
                void change({ action: "transfer", email: transferEmail });
              else setConfirmTransfer(true);
            }}
          >
            <label className={s.field}>
              <span>New owner email</span>
              <input
                type="email"
                required
                maxLength={320}
                value={transferEmail}
                disabled={busy}
                onChange={(e) => {
                  setTransferEmail(e.target.value);
                  setConfirmTransfer(false);
                }}
              />
            </label>
            {confirmTransfer ? (
              <p role="alert">
                Transfer ownership to {transferEmail}? This removes your access.
              </p>
            ) : null}
            <button
              className={s.secondaryButton}
              disabled={busy || !transferEmail.trim()}
            >
              {confirmTransfer
                ? "Confirm ownership transfer"
                : "Transfer ownership"}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
