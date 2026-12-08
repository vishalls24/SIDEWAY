import { useCallback, useEffect, useRef, useState } from "react";
import { socket } from "./lib/socket";
import "./App.css";

const API = `${import.meta.env.VITE_API_URL || "http://localhost:5000"}/api`;
const CONVERSATION_ID = "conversation";

async function apiRequest(path, options = {}) {
  const response = await fetch(`${API}${path}`, {
    credentials: "include",
    ...options,
    headers: {
      ...(options.body ? { "Content-Type": "application/json" } : {}),
      ...options.headers,
    },
  });

  const data = await response.json();

  if (!response.ok) {
    throw new Error(data.message || "Something went wrong.");
  }

  return data;
}

function App() {
  const [user, setUser] = useState(null);
  const [authMode, setAuthMode] = useState("login");
  const [authForm, setAuthForm] = useState({
    username: "",
    email: "",
    password: "",
  });
  const [authLoading, setAuthLoading] = useState(false);
  const [error, setError] = useState("");

  const [conversations, setConversations] = useState([]);
  const [activeConversation, setActiveConversation] = useState(null);
  const [messages, setMessages] = useState([]);
  const [messageText, setMessageText] = useState("");
  const [loadingMessages, setLoadingMessages] = useState(false);

  const [newUserId, setNewUserId] = useState("");
  const [showNewChat, setShowNewChat] = useState(false);
  const [chatError, setChatError] = useState("");
  const [chatLoading, setChatLoading] = useState(false);

  const [socketConnected, setSocketConnected] = useState(false);
  const [typingUser, setTypingUser] = useState("");
  const [onlineUsers, setOnlineUsers] = useState({});
  const [mobileChatOpen, setMobileChatOpen] = useState(false);

  const messagesEndRef = useRef(null);
  const typingTimeoutRef = useRef(null);
  const activeConversationRef = useRef(null);

  useEffect(() => {
    activeConversationRef.current = activeConversation;
  }, [activeConversation]);

  const loadConversations = useCallback(async () => {
    try {
      const data = await apiRequest("/conversations");
      setConversations(data.conversations || []);
    } catch (err) {
      setError(err.message);
    }
  }, []);

  const loadCurrentUser = useCallback(async () => {
    try {
      const data = await apiRequest("/auth/me");
      setUser(data.user);
    } catch {
      setUser(null);
    }
  }, []);

  useEffect(() => {
    loadCurrentUser();
  }, [loadCurrentUser]);

  useEffect(() => {
    if (user) loadConversations();
  }, [user, loadConversations]);

  // Socket connection and authenticated real-time events.
  useEffect(() => {
    if (!user) return;

    const handleConnect = () => {
      setSocketConnected(true);

      const current = activeConversationRef.current;
      if (current) {
        socket.emit("conversation:join", {
          conversationId: current._id,
        });
      }
    };

    const handleDisconnect = () => setSocketConnected(false);

    const handleNewMessage = (message) => {
      const current = activeConversationRef.current;

      if (current && String(message.conversation) === String(current._id)) {
        setMessages((previous) => {
          if (previous.some((item) => item._id === message._id)) {
            return previous;
          }

          return [...previous, message];
        });

        // Automatically mark incoming messages as read.
        if (message.sender?.userId !== user.userId) {
          socket.emit("messages:read", {
            conversationId: current._id,
          });
        }
      }

      loadConversations();
    };

    const handleMessageStatus = (data) => {
      setMessages((previous) =>
        previous.map((message) =>
          message._id === data.messageId
            ? {
                ...message,
                status: data.status,
                readAt: data.readAt || message.readAt,
              }
            : message,
        ),
      );
    };

    const handleUnreadUpdate = () => {
      loadConversations();
    };

    const handleTyping = (data) => {
      if (data.isTyping) {
        setTypingUser(data.userId);
      } else {
        setTypingUser("");
      }
    };

    const handlePresence = (data) => {
      setOnlineUsers((previous) => ({
        ...previous,
        [data.userId]: data.online,
      }));
    };

    socket.on("connect", handleConnect);
    socket.on("disconnect", handleDisconnect);
    socket.on("message:new", handleNewMessage);
    socket.on("message:status", handleMessageStatus);
    socket.on("conversation:unread", handleUnreadUpdate);
    socket.on("typing:update", handleTyping);
    socket.on("presence:update", handlePresence);
    socket.on("presence:state", handlePresence);

    socket.connect();

    if (socket.connected) handleConnect();

    return () => {
      socket.off("connect", handleConnect);
      socket.off("disconnect", handleDisconnect);
      //socket.off("message:new", handleNewMessage);
      //socket.off("message:status", handleMessageStatus);
      socket.off("conversation:unread", handleUnreadUpdate);
      socket.off("typing:update", handleTyping);
      socket.off("presence:update", handlePresence);
      socket.off("presence:state", handlePresence);
      socket.disconnect();
    };
  }, [user, loadConversations]);

  // Load message history and join the selected conversation.
  useEffect(() => {
    if (!user || !activeConversation) return;

    let cancelled = false;

    setMessages([]);
    setTypingUser("");
    setLoadingMessages(true);

    const joinConversation = () => {
      socket.emit(
        "conversation:join",
        {
          conversationId: activeConversation._id,
        },
        (result) => {
          if (!result?.success) {
            setError(result?.message || "Unable to join conversation.");
          } else {
            socket.emit("messages:read", {
              conversationId: activeConversation._id,
            });
          }
        },
      );
    };

    if (socket.connected) joinConversation();
    socket.on("connect", joinConversation);

    apiRequest(`/messages/${activeConversation._id}`)
      .then((data) => {
        if (!cancelled) setMessages(data.messages || []);
      })
      .catch((err) => {
        if (!cancelled) setError(err.message);
      })
      .finally(() => {
        if (!cancelled) setLoadingMessages(false);
      });

    return () => {
      cancelled = true;
      socket.off("connect", joinConversation);

      if (socket.connected) {
        socket.emit("conversation:leave", {
          conversationId: activeConversation._id,
        });
      }
    };
  }, [user, activeConversation]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({
      behavior: "smooth",
      block: "end",
    });
  }, [messages, typingUser]);

  const handleAuthChange = (event) => {
    setAuthForm((previous) => ({
      ...previous,
      [event.target.name]: event.target.value,
    }));
  };

  const handleAuth = async (event) => {
    event.preventDefault();
    setError("");
    setAuthLoading(true);

    try {
      const endpoint = authMode === "login" ? "/auth/login" : "/auth/register";

      const payload =
        authMode === "login"
          ? {
              email: authForm.email,
              password: authForm.password,
            }
          : authForm;

      const data = await apiRequest(endpoint, {
        method: "POST",
        body: JSON.stringify(payload),
      });

      setUser(data.user);
      setAuthForm({ username: "", email: "", password: "" });
    } catch (err) {
      setError(err.message);
    } finally {
      setAuthLoading(false);
    }
  };

  const handleLogout = async () => {
    try {
      await apiRequest("/auth/logout", { method: "POST" });
    } catch {
      // Clear the local UI even if the network request fails.
    }

    socket.disconnect();
    setUser(null);
    setConversations([]);
    setActiveConversation(null);
    setMessages([]);
    setSocketConnected(false);
  };

  const handleCreateConversation = async (event) => {
    event.preventDefault();
    setChatError("");
    setChatLoading(true);

    try {
      const data = await apiRequest("/conversations", {
        method: "POST",
        body: JSON.stringify({ userId: newUserId.trim().toUpperCase() }),
      });

      await loadConversations();

      setActiveConversation(data.conversation);
      setNewUserId("");
      setShowNewChat(false);
      setMobileChatOpen(true);
    } catch (err) {
      setChatError(err.message);
    } finally {
      setChatLoading(false);
    }
  };

  const handleSendMessage = (event) => {
    event.preventDefault();

    const content = messageText.trim();
    if (!content || !activeConversation || !socket.connected) return;

    setMessageText("");
    socket.emit("typing:stop", {
      conversationId: activeConversation._id,
    });

    socket.emit(
      "message:send",
      {
        conversationId: activeConversation._id,
        content,
      },
      (result) => {
        if (!result?.success) {
          setError(result?.message || "Unable to send message.");
          setMessageText(content);
        }
      },
    );
    loadConversations();
  };

  const handleTyping = (event) => {
    setMessageText(event.target.value);

    if (!activeConversation || !socket.connected) return;

    socket.emit("typing:start", {
      conversationId: activeConversation._id,
    });

    clearTimeout(typingTimeoutRef.current);

    typingTimeoutRef.current = setTimeout(() => {
      socket.emit("typing:stop", {
        conversationId: activeConversation._id,
      });
    }, 1200);
  };

  const getOtherParticipant = (conversation) => {
    return conversation?.participants?.find(
      (participant) => participant.userId !== user?.userId,
    );
  };

  const selectConversation = (conversation) => {
    setActiveConversation(conversation);
    setMobileChatOpen(true);
    setError("");
  };

  if (!user) {
    return (
      <main className="auth-page">
        <div className="auth-decoration decoration-one" />
        <div className="auth-decoration decoration-two" />

        <section className="auth-card">
          <div className="brand brand-centered">
            <div className="brand-symbol">s.</div>
            <span>sideway</span>
          </div>

          <div className="auth-heading">
            <p className="eyebrow">A LITTLE CLOSER</p>
            <h1>
              {authMode === "login" ? "Welcome back." : "Find your people."}
            </h1>
            <p>
              {authMode === "login"
                ? "Your conversations are waiting for you."
                : "Create your space and start connecting."}
            </p>
          </div>

          <form className="auth-form" onSubmit={handleAuth}>
            {authMode === "register" && (
              <label>
                Your name
                <input
                  name="username"
                  value={authForm.username}
                  onChange={handleAuthChange}
                  placeholder="What should we call you?"
                  minLength={3}
                  maxLength={30}
                  required
                />
              </label>
            )}

            <label>
              Email address
              <input
                type="email"
                name="email"
                value={authForm.email}
                onChange={handleAuthChange}
                placeholder="you@example.com"
                required
              />
            </label>

            <label>
              Password
              <input
                type="password"
                name="password"
                value={authForm.password}
                onChange={handleAuthChange}
                placeholder="Enter your password"
                minLength={authMode === "register" ? 8 : 1}
                maxLength={128}
                required
              />
            </label>

            {error && <div className="error-message">{error}</div>}

            <button
              className="primary-button auth-submit"
              disabled={authLoading}
            >
              {authLoading
                ? "Please wait..."
                : authMode === "login"
                  ? "Log in"
                  : "Create account"}
              <span>→</span>
            </button>
          </form>

          <p className="auth-switch">
            {authMode === "login"
              ? "Don't have an account?"
              : "Already have an account?"}
            <button
              onClick={() => {
                setAuthMode(authMode === "login" ? "register" : "login");
                setError("");
              }}
            >
              {authMode === "login" ? "Sign up" : "Log in"}
            </button>
          </p>

          <p className="auth-footer">A quieter corner of the internet.</p>
        </section>
      </main>
    );
  }

  const otherParticipant = getOtherParticipant(activeConversation);
  const otherIsOnline = otherParticipant
    ? onlineUsers[otherParticipant.userId] === true
    : false;

  return (
    <main className="app-shell">
      <aside className={`sidebar ${mobileChatOpen ? "sidebar-hidden" : ""}`}>
        <div className="sidebar-top">
          <div className="brand">
            <div className="brand-symbol">s.</div>
            <span>sideway</span>
          </div>

          <button
            className="icon-button new-chat-button"
            title="Start a conversation"
            onClick={() => {
              setShowNewChat(!showNewChat);
              setChatError("");
            }}
          >
            +
          </button>
        </div>

        <div className="profile-card">
          <div className="avatar avatar-large">
            {user.username?.charAt(0)?.toUpperCase()}
          </div>
          <div className="profile-info">
            <strong>{user.username}</strong>
            <span>Your SIDEWAY ID</span>
            <button
              className="user-id"
              onClick={() => navigator.clipboard?.writeText(user.userId)}
              title="Copy your SIDEWAY ID"
            >
              {user.userId} <span>⧉</span>
            </button>
          </div>
          <span
            className={`connection-dot ${socketConnected ? "online" : ""}`}
            title={socketConnected ? "Connected" : "Disconnected"}
          />
        </div>

        {showNewChat && (
          <form className="new-chat-form" onSubmit={handleCreateConversation}>
            <h3>Start a conversation</h3>
            <p>Enter the exact SIDEWAY ID someone shared with you.</p>
            <input
              value={newUserId}
              onChange={(event) => setNewUserId(event.target.value)}
              placeholder="SW-XXXXXX"
              maxLength={9}
              required
            />
            {chatError && <div className="error-message">{chatError}</div>}
            <div className="form-actions">
              <button
                type="button"
                className="text-button"
                onClick={() => setShowNewChat(false)}
              >
                Cancel
              </button>
              <button
                className="primary-button small-button"
                disabled={chatLoading}
              >
                {chatLoading ? "Opening..." : "Continue"}
              </button>
            </div>
          </form>
        )}

        <div className="conversation-heading">
          <span>MESSAGES</span>
          <span>{conversations.length}</span>
        </div>

        <div className="conversation-list">
          {conversations.map((conversation) => {
            const participant = getOtherParticipant(conversation);
            const selected = activeConversation?._id === conversation._id;

            return (
              <button
                key={conversation._id}
                className={`conversation-item ${selected ? "selected" : ""}`}
                onClick={() => selectConversation(conversation)}
              >
                <div className="avatar">
                  {participant?.username?.charAt(0)?.toUpperCase() || "?"}
                  {onlineUsers[participant?.userId] && (
                    <i className="avatar-online" />
                  )}
                </div>
                <div className="conversation-details">
                  <strong>{participant?.username || "SIDEWAY user"}</strong>

                  <span className="last-message-preview">
                    {conversation.lastMessage
                      ? `${conversation.lastMessage.isOwn ? "You: " : ""}${conversation.lastMessage.content}`
                      : participant?.userId}
                  </span>
                </div>

                <div className="conversation-meta">
                  {conversation.lastMessage?.createdAt && (
                    <span className="last-message-time">
                      {new Date(
                        conversation.lastMessage.createdAt,
                      ).toLocaleTimeString([], {
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </span>
                  )}
                  {conversation.unreadCount > 0 && (
                    <span className="unread-badge">
                      {conversation.unreadCount > 99
                        ? "99+"
                        : conversation.unreadCount}
                    </span>
                  )}
                  <span className="conversation-arrow">›</span>
                </div>
              </button>
            );
          })}

          {conversations.length === 0 && (
            <div className="empty-conversations">
              <div className="empty-icon">✳</div>
              <strong>No conversations yet</strong>
              <p>Start with someone using their SIDEWAY ID.</p>
              <button
                className="text-button"
                onClick={() => setShowNewChat(true)}
              >
                Start a conversation →
              </button>
            </div>
          )}
        </div>

        <div className="sidebar-bottom">
          <div className="sidebar-user">
            <div className="avatar avatar-small">
              {user.username?.charAt(0)?.toUpperCase()}
            </div>
            <div>
              <strong>{user.username}</strong>
              <span>{user.email}</span>
            </div>
          </div>
          <button
            className="logout-button"
            onClick={handleLogout}
            title="Log out"
          >
            ↗
          </button>
        </div>
      </aside>

      <section
        className={`chat-panel ${mobileChatOpen ? "chat-panel-mobile" : ""}`}
      >
        {activeConversation && otherParticipant ? (
          <>
            <header className="chat-header">
              <button
                className="back-button"
                onClick={() => setMobileChatOpen(false)}
              >
                ←
              </button>
              <div className="avatar">
                {otherParticipant.username?.charAt(0)?.toUpperCase()}
              </div>
              <div className="chat-header-info">
                <strong>{otherParticipant.username}</strong>
                <span>
                  {otherIsOnline
                    ? "Online now"
                    : "SIDEWAY ID: " + otherParticipant.userId}
                </span>
              </div>
              <div className={`header-status ${otherIsOnline ? "active" : ""}`}>
                <i /> {otherIsOnline ? "Online" : "Offline"}
              </div>
            </header>

            <div className="messages-area">
              <div className="chat-intro">
                <div className="intro-avatar">
                  {otherParticipant.username?.charAt(0)?.toUpperCase()}
                </div>
                <h2>{otherParticipant.username}</h2>
                <p>
                  You and {otherParticipant.username} are connected on SIDEWAY.
                </p>
                <span className="intro-date">
                  YOUR CONVERSATION STARTS HERE
                </span>
              </div>

              {loadingMessages ? (
                <div className="loading-state">Loading messages...</div>
              ) : (
                messages.map((message) => {
                  const ownMessage = message.sender?.userId === user.userId;

                  return (
                    <div
                      key={message._id}
                      className={`message-row ${ownMessage ? "message-own" : "message-other"}`}
                    >
                      {!ownMessage && (
                        <div className="avatar avatar-tiny">
                          {message.sender?.username?.charAt(0)?.toUpperCase()}
                        </div>
                      )}
                      <div className="message-content">
                        {!ownMessage && (
                          <span className="message-sender">
                            {message.sender?.username}
                          </span>
                        )}
                        <div className="message-bubble">{message.content}</div>
                        <span className="message-time">
                          {new Date(message.createdAt).toLocaleTimeString([], {
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                          {ownMessage && (
                            <span
                              className={`message-status ${
                                message.status === "read" ? "read" : ""
                              }`}
                              title={
                                message.status === "read"
                                  ? "Read"
                                  : message.status === "delivered"
                                    ? "Delivered"
                                    : "Sent"
                              }
                            >
                              {message.status === "read" ||
                              message.status === "delivered"
                                ? "✓✓"
                                : "✓"}
                            </span>
                          )}
                        </span>
                      </div>
                    </div>
                  );
                })
              )}

              {typingUser && typingUser !== user.userId && (
                <div className="typing-indicator">
                  <span />
                  <span />
                  <span />
                  <small>{otherParticipant.username} is typing</small>
                </div>
              )}

              <div ref={messagesEndRef} />
            </div>

            {error && (
              <div className="chat-error">
                {error}
                <button onClick={() => setError("")}>×</button>
              </div>
            )}

            <form className="message-composer" onSubmit={handleSendMessage}>
              <input
                value={messageText}
                onChange={handleTyping}
                placeholder="Write something nice..."
                maxLength={5000}
                autoComplete="off"
              />
              <span className="composer-hint">Press Enter to send</span>
              <button
                className="send-button"
                type="submit"
                disabled={!messageText.trim() || !socketConnected}
                title="Send message"
              >
                ↑
              </button>
            </form>
          </>
        ) : (
          <div className="welcome-panel">
            <div className="welcome-art">
              <div className="welcome-orbit orbit-one" />
              <div className="welcome-orbit orbit-two" />
              <div className="welcome-symbol">s.</div>
              <span className="welcome-star star-one">✳</span>
              <span className="welcome-star star-two">✦</span>
            </div>
            <p className="eyebrow">YOUR SPACE, YOUR PEOPLE</p>
            <h1>
              Good conversations
              <br />
              start somewhere.
            </h1>
            <p className="welcome-copy">
              Choose a conversation or connect with someone using their unique
              SIDEWAY ID.
            </p>
            <button
              className="primary-button"
              onClick={() => setShowNewChat(true)}
            >
              Start a conversation <span>→</span>
            </button>
            <span className="welcome-footnote">
              One person. One conversation. No noise.
            </span>
          </div>
        )}
      </section>
    </main>
  );
}

export default App;
