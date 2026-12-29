import { ArrowUp, AtSign, ImageIcon, MessageSquare, Smile } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { safeLink, type ThreadMessage } from "../lib/board-model";

const emojis = ["😀", "👍", "❤️", "🎉", "👀", "✅"];

export function CommentThread({
  messages,
  author,
  shared,
  disabled,
  focusComposer,
  onPost,
}: {
  messages: ThreadMessage[];
  author: string;
  shared: boolean;
  disabled: boolean;
  focusComposer: boolean;
  onPost: (text: string) => void;
}) {
  const [draft, setDraft] = useState("");
  const [picker, setPicker] = useState<"emoji" | "image" | null>(null);
  const [imageUrl, setImageUrl] = useState("");
  const list = useRef<HTMLOListElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    if (focusComposer) input.current?.focus({ preventScroll: true });
  }, [focusComposer]);
  useEffect(() => {
    if (messages.length && list.current) list.current.scrollTop = list.current.scrollHeight;
  }, [messages.length]);
  const canCompose = Boolean(author.trim() && !disabled);
  const canPost = canCompose && Boolean(draft.trim());
  const imageLink = safeLink(imageUrl);
  function post() {
    if (canPost) {
      onPost(draft.trim());
      setDraft("");
      setPicker(null);
    }
  }
  function insert(text: string) {
    const field = input.current;
    if (!field) return;
    const start = field.selectionStart;
    const end = field.selectionEnd;
    if (draft.length - (end - start) + text.length > 4000) return;
    setDraft(`${draft.slice(0, start)}${text}${draft.slice(end)}`);
    setPicker(null);
    requestAnimationFrame(() => {
      field.focus({ preventScroll: true });
      field.setSelectionRange(start + text.length, start + text.length);
    });
  }
  return (
    <div className="comment-thread">
      <span className="comment-marker" aria-hidden="true" />
      {messages.length > 0 && (
        <h3 className="comment-thread-heading">
          <MessageSquare size={16} />
          <span
            title={
              shared
                ? "Posted replies stay in Workspace Messages when you undo a canvas edit."
                : undefined
            }
          >
            Conversation
          </span>
          <span className="thread-count">{messages.length}</span>
        </h3>
      )}
      {messages.length > 0 && (
        <ol
          className="comment-messages"
          aria-label="Comment conversation"
          data-canvas-scroll
          data-card-interactive
          ref={list}
        >
          {messages.map((message) => (
            <li key={message.id} className="thread-message">
              <span className="message-avatar" aria-hidden="true">
                {message.author.slice(0, 1).toUpperCase()}
              </span>
              <div className="message-content">
                <div className="message-meta">
                  <strong>{message.author}</strong>
                  <time dateTime={new Date(message.createdAt).toISOString()}>
                    {new Intl.DateTimeFormat("en-GB", {
                      hour: "2-digit",
                      minute: "2-digit",
                      timeZone: "Asia/Dhaka",
                    }).format(message.createdAt)}
                  </time>
                </div>
                <p>
                  {message.text.split(/(https?:\/\/[^\s<>]+)/gi).map((part, index) => {
                    const href = index % 2 === 1 ? safeLink(part) : null;
                    return href ? (
                      // biome-ignore lint/suspicious/noArrayIndexKey: Posted text is fixed and may repeat a link.
                      <a key={`${index}-${part}`} href={href} target="_blank" rel="noreferrer">
                        {part}
                      </a>
                    ) : (
                      part
                    );
                  })}
                </p>
                {message.attachments?.map((file) => (
                  <a key={file.id} href={file.url} download={file.name}>
                    {file.name}
                  </a>
                ))}
              </div>
            </li>
          ))}
        </ol>
      )}
      <form
        className="thread-composer"
        onSubmit={(event) => {
          event.preventDefault();
          post();
        }}
      >
        <textarea
          ref={input}
          aria-label="Comment reply"
          placeholder={
            author
              ? messages.length
                ? "Write a reply…"
                : "Write a comment…"
              : "Waiting for Workspace identity…"
          }
          maxLength={4000}
          value={draft}
          readOnly={!canCompose}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
              event.preventDefault();
              post();
            }
          }}
        />
        <div className="comment-tools">
          <button
            type="button"
            aria-label="Insert emoji"
            aria-expanded={picker === "emoji"}
            disabled={!canCompose}
            onClick={() => setPicker(picker === "emoji" ? null : "emoji")}
          >
            <Smile size={14} />
          </button>
          <button
            type="button"
            aria-label="Insert @"
            title="Insert @"
            disabled={!canCompose}
            onClick={() => insert("@")}
          >
            <AtSign size={14} />
          </button>
          <button
            type="button"
            aria-label="Insert image link"
            title="Insert image link"
            aria-expanded={picker === "image"}
            disabled={!canCompose}
            onClick={() => setPicker(picker === "image" ? null : "image")}
          >
            <ImageIcon size={14} />
          </button>
          <button
            type="submit"
            className="comment-send"
            aria-label="Post reply"
            title="Post reply (Ctrl+Enter)"
            disabled={!canPost}
          >
            <ArrowUp size={15} />
          </button>
        </div>
        {canCompose && picker === "emoji" && (
          <fieldset className="comment-picker" aria-label="Emoji choices">
            {emojis.map((emoji) => (
              <button type="button" key={emoji} onClick={() => insert(emoji)}>
                {emoji}
              </button>
            ))}
          </fieldset>
        )}
        {canCompose && picker === "image" && (
          <div className="comment-picker">
            <input
              type="text"
              inputMode="url"
              aria-label="Image URL"
              placeholder="https://…"
              value={imageUrl}
              onChange={(event) => setImageUrl(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  if (imageLink) {
                    insert(` ${imageLink} `);
                    setImageUrl("");
                  }
                }
              }}
            />
            <button
              type="button"
              disabled={!imageLink}
              onClick={() => {
                if (!imageLink) return;
                insert(` ${imageLink} `);
                setImageUrl("");
              }}
            >
              Insert
            </button>
          </div>
        )}
      </form>
    </div>
  );
}
