import { FiEyeOff, FiMessageSquare, FiPlus, FiTrash2 } from "react-icons/fi";
import { deriveTitle } from "../services/chatHistory";
import "./ChatSidebar.css";

function ChatSidebar({
  chats,
  activeChatId,
  disabled,
  open,
  onSelect,
  onNew,
  onDelete,
  onClose,
  historyEnabled,
  onEnableHistory,
}) {
  const sorted = [...chats].sort(
    (a, b) => (b.updatedAt || 0) - (a.updatedAt || 0)
  );

  return (
    <>
      <div
        className={`sidebar-backdrop${open ? " show" : ""}`}
        onClick={onClose}
      />
      <aside className={`chat-sidebar${open ? " open" : ""}`}>
        <div className="sidebar-head">
          <button
            type="button"
            className="btn btn-ghost btn-block sidebar-new"
            onClick={onNew}
            disabled={disabled}
          >
            <FiPlus />
            Yeni söhbət
          </button>
        </div>

        <div className="sidebar-list">
          {!historyEnabled ? (
            <div className="history-off">
              <FiEyeOff />
              <p>Mesaj keçmişi bağlıdır.</p>
              <button
                type="button"
                className="btn btn-ghost btn-block"
                onClick={onEnableHistory}
                disabled={disabled}
              >
                Keçmişi aç
              </button>
            </div>
          ) : (
            <>
              {sorted.length === 0 && (
                <p className="sidebar-empty">Hələ söhbət yoxdur.</p>
              )}
              {sorted.map((chat) => (
            <div
              key={chat.id}
              className={`sidebar-item${chat.id === activeChatId ? " active" : ""}`}
            >
              <button
                type="button"
                className="sidebar-item-btn"
                onClick={() => onSelect(chat.id)}
                disabled={disabled}
                title={deriveTitle(chat.messages)}
              >
                <FiMessageSquare />
                <span>{deriveTitle(chat.messages)}</span>
              </button>
              <button
                type="button"
                className="sidebar-del"
                onClick={() => onDelete(chat.id)}
                disabled={disabled}
                title="Sil"
              >
                <FiTrash2 />
              </button>
            </div>
          ))}
            </>
          )}
        </div>
      </aside>
    </>
  );
}

export default ChatSidebar;
