"use client";
import { EditorMessage, useEditorTranslator } from "./i18n.js";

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
  const uiT = useEditorTranslator();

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
        aria-label={uiT("Share editor project")}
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
          <h2><EditorMessage text={"Share project"} /></h2>
          <button aria-label={uiT("Close sharing")} disabled={busy} onClick={onClose}>
            <Icon name="close" />
          </button>
        </div>
        <div className={s.dialogBody}>
          <p className={s.mutedHint}><EditorMessage text={"Invite an existing V4V user by email. Access includes the media used in this project."} /></p>
          {error ? <p role="alert">{<EditorMessage text={error} />}</p> : null}
          {notice ? <p role="status">{<EditorMessage text={notice} />}</p> : null}
          <form
            className={s.sharingForm}
            onSubmit={(e) => {
              e.preventDefault();
              void change({ action: "share", email, access });
            }}
          >
            <label className={s.field}>
              <span><EditorMessage text={"V4V user email"} /></span>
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
              <span><EditorMessage text={"Access level"} /></span>
              <select
                value={access}
                disabled={busy}
                onChange={(e) => setAccess(e.target.value as "read" | "write")}
              >
                <option value="read">{uiT("Read — view only")}</option>
                <option value="write">{uiT("Write — make changes")}</option>
              </select>
            </label>
            <label className={s.notifyCheckbox}>
              <input
                type="checkbox"
                checked={notifyByEmail}
                disabled={busy}
                onChange={(e) => setNotifyByEmail(e.target.checked)}
              /><EditorMessage text={"Notify user by email"} /></label>
            <button
              className={s.primaryButton}
              disabled={busy || !email.trim()}
            ><EditorMessage text={"Share project"} /></button>
          </form>
          <div className={s.fieldDivider}><EditorMessage text={"Project link"} /></div>
          <p className={s.mutedHint}><EditorMessage text={"Send this link to the people you shared with. Only invited users can open it after signing in."} /></p>
          <label className={s.field}>
            <span><EditorMessage text={"Shared project link"} /></span>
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
            {copied ? uiT("Copied!") : uiT("Copy project link")}
          </button>
          <div className={s.fieldDivider}><EditorMessage text={"People with access"} /></div>
          {!busy && !collaborators.length ? (
            <p className={s.mutedHint}><EditorMessage text={"Only you have access."} /></p>
          ) : null}
          {collaborators.map((person) => (
            <div className={s.collaborator} key={person.userId}>
              <span>{person.email}</span>
              <select
                aria-label={uiT("Access for {p0}", {p0: String(person.email)})}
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
                <option value="read">{uiT("Read")}</option>
                <option value="write">{uiT("Write")}</option>
              </select>
              <button
                className={s.textButton}
                disabled={busy}
                onClick={() =>
                  void change({ action: "remove", userId: person.userId })
                }
              ><EditorMessage text={"Remove"} /></button>
            </div>
          ))}
          <div className={s.fieldDivider}><EditorMessage text={"Transfer ownership"} /></div>
          <p className={s.mutedHint}><EditorMessage text={"Move this project to another V4V user. Other collaborators keep their access. You will lose access; the new owner can invite you again. Source files remain in their original Libraries."} /></p>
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
              <span><EditorMessage text={"New owner email"} /></span>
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
              <p role="alert"><EditorMessage text={"Transfer ownership to"} />{transferEmail}<EditorMessage text={"? This removes your access."} /></p>
            ) : null}
            <button
              className={s.secondaryButton}
              disabled={busy || !transferEmail.trim()}
            >
              {confirmTransfer
                ? uiT("Confirm ownership transfer")
                : uiT("Transfer ownership")}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
