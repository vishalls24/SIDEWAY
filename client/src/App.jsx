import { useCallback, useEffect, useRef, useState } from "react";
import { socket } from "./lib/socket";
import "./App.css";

const API = `${import.meta.env.VITE_API_URL || "http://localhost:5000"}/api`;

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

function SidewayMark({ className = "" }) {
  return (
    <svg
      className={className}
      viewBox="0 0 40 40"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-label="SIDEWAY"
    >
      <path
        d="M8 9.5C8 7.57 9.57 6 11.5 6H29C30.93 6 32.5 7.57 32.5 9.5V22C32.5 23.93 30.93 25.5 29 25.5H19L11 32V25.5H11.5C9.57 25.5 8 23.93 8 22V9.5Z"
        fill="currentColor"
      />
      <path
        d="M14 15.5H26M14 20H22"
        stroke="#7666D2"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
    </svg>
  );
}

function CookiePopup() {
  const [accepted, setAccepted] = useState(
    () => localStorage.getItem("sideway_cookie_consent") === "accepted",
  );

  const allowCookies = () => {
    localStorage.setItem("sideway_cookie_consent", "accepted");
    setAccepted(true);
  };

  if (accepted) return null;

  return (
    <div className="cookie-overlay">
      <section
        className="cookie-popup"
        role="dialog"
        aria-modal="true"
        aria-labelledby="cookie-title"
      >
        <div className="cookie-icon">
          <i className="ri-shield-check-line" />
        </div>

        <div className="cookie-content">
          <p className="eyebrow">A QUICK NOTE</p>
          <h2 id="cookie-title">A little thing about cookies.</h2>
          <p>
            SIDEWAY uses essential cookies to keep you signed in, protect your
            account, and make conversations work properly. These cookies are
            necessary for the service.
          </p>
          <button
            className="primary-button cookie-accept"
            onClick={allowCookies}
          >
            Allow cookies <i className="ri-arrow-right-line" />
          </button>
          <span className="cookie-footnote">
            We don't use advertising or tracking cookies in this app.
          </span>
        </div>
      </section>
    </div>
  );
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

  // Voice calling state
  const [callStatus, setCallStatus] = useState("idle");
  const [incomingCall, setIncomingCall] = useState(null);
  const [callError, setCallError] = useState("");
  const [isMuted, setIsMuted] = useState(false);

  // Voice calling refs
  const callStatusRef = useRef("idle");
  const peerConnectionRef = useRef(null);
  const localStreamRef = useRef(null);
  const remoteAudioRef = useRef(null);
  const currentCallIdRef = useRef(null);
  const pendingCandidatesRef = useRef([]);
  const outgoingCandidatesRef = useRef([]);
  const callReadyRef = useRef(false);

  const messagesEndRef = useRef(null);
  const typingTimeoutRef = useRef(null);
  const activeConversationRef = useRef(null);

  useEffect(() => {
    activeConversationRef.current = activeConversation;
  }, [activeConversation]);

  useEffect(() => {
    callStatusRef.current = callStatus;
  }, [callStatus]);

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

  // Load current user
  useEffect(() => {
    loadCurrentUser();
  }, [loadCurrentUser]);

  // Load conversations
  useEffect(() => {
    if (user) loadConversations();
  }, [user, loadConversations]);

  // Clean up voice call resources
  const cleanupCall = () => {
    if (peerConnectionRef.current) {
      peerConnectionRef.current.ontrack = null;
      peerConnectionRef.current.onicecandidate = null;
      peerConnectionRef.current.onconnectionstatechange = null;
      peerConnectionRef.current.close();
      peerConnectionRef.current = null;
    }

    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((track) => track.stop());
      localStreamRef.current = null;
    }

    if (remoteAudioRef.current) {
      remoteAudioRef.current.pause();
      remoteAudioRef.current.srcObject = null;
    }

    currentCallIdRef.current = null;
    pendingCandidatesRef.current = [];
    outgoingCandidatesRef.current = [];
    callReadyRef.current = false;

    setCallStatus("idle");
    setIncomingCall(null);
    setIsMuted(false);
  };

  // Create WebRTC connection
  const createPeerConnection = (initialCallId) => {
    const peer = new RTCPeerConnection({
      iceServers: [
        {
          urls: "stun:stun.l.google.com:19302",
        },
      ],
    });

    peerConnectionRef.current = peer;

    peer.onicecandidate = (event) => {
      if (!event.candidate) return;

      const candidate = event.candidate.toJSON();
      const callId = currentCallIdRef.current || initialCallId;

      // Queue candidates until the server has registered the call.
      if (!callReadyRef.current || !callId) {
        outgoingCandidatesRef.current.push(candidate);
        return;
      }

      socket.emit("call:ice-candidate", {
        callId,
        candidate,
      });
    };

    peer.ontrack = (event) => {
      if (remoteAudioRef.current) {
        remoteAudioRef.current.srcObject = event.streams[0];

        remoteAudioRef.current.play().catch(() => {
          setCallError("Tap the call screen to enable audio playback.");
        });
      }

      setCallStatus("connected");
    };

    peer.onconnectionstatechange = () => {
      if (peer.connectionState === "failed") {
        setCallError("Connection failed. Please try calling again.");

        const callId = currentCallIdRef.current;
        if (callId) {
          socket.emit("call:end", { callId });
        }

        cleanupCall();
      }
    };

    return peer;
  };

  // Send queued ICE candidates
  const flushOutgoingCandidates = (callId) => {
    callReadyRef.current = true;

    for (const candidate of outgoingCandidatesRef.current) {
      socket.emit("call:ice-candidate", {
        callId,
        candidate,
      });
    }

    outgoingCandidatesRef.current = [];
  };

  // Apply received ICE candidates
  const flushPendingCandidates = async (peer) => {
    const candidates = pendingCandidatesRef.current;
    pendingCandidatesRef.current = [];

    for (const candidate of candidates) {
      try {
        await peer.addIceCandidate(new RTCIceCandidate(candidate));
      } catch (err) {
        console.error("ICE candidate error:", err);
      }
    }
  };

  const getOtherParticipant = (conversation) =>
    conversation?.participants?.find(
      (participant) => participant.userId !== user?.userId,
    );

  const otherParticipant = getOtherParticipant(activeConversation);
  const otherIsOnline = otherParticipant
    ? onlineUsers[otherParticipant.userId] === true
    : false;

  // Start an outgoing voice call
  const startVoiceCall = async () => {
    if (!activeConversation || !socket.connected) {
      setCallError("Please reconnect to SIDEWAY before calling.");
      return;
    }

    if (!otherIsOnline) {
      setCallError("This person is currently offline.");
      return;
    }

    try {
      setCallError("");
      setCallStatus("calling");

      const stream = await navigator.mediaDevices.getUserMedia({
        audio: true,
        video: false,
      });

      localStreamRef.current = stream;

      const peer = createPeerConnection(null);

      stream.getTracks().forEach((track) => {
        peer.addTrack(track, stream);
      });

      const offer = await peer.createOffer();
      await peer.setLocalDescription(offer);

      socket.emit(
        "call:start",
        {
          conversationId: activeConversation._id,
          offer: peer.localDescription,
        },
        (result) => {
          if (!result?.success) {
            setCallError(result?.message || "Unable to start call.");
            cleanupCall();
            return;
          }

          currentCallIdRef.current = result.callId;
          flushOutgoingCandidates(result.callId);
        },
      );
    } catch (err) {
      console.error("Start call error:", err);

      setCallError(
        err.name === "NotAllowedError"
          ? "Microphone permission was denied."
          : "Unable to access your microphone or start the call.",
      );

      cleanupCall();
    }
  };

  // Accept an incoming voice call
  const acceptVoiceCall = async () => {
    if (!incomingCall) return;

    const call = incomingCall;

    try {
      setCallError("");
      setCallStatus("connecting");

      const stream = await navigator.mediaDevices.getUserMedia({
        audio: true,
        video: false,
      });

      localStreamRef.current = stream;
      currentCallIdRef.current = call.callId;

      const peer = createPeerConnection(call.callId);

      stream.getTracks().forEach((track) => {
        peer.addTrack(track, stream);
      });

      await peer.setRemoteDescription(new RTCSessionDescription(call.offer));

      await flushPendingCandidates(peer);

      const answer = await peer.createAnswer();
      await peer.setLocalDescription(answer);

      socket.emit(
        "call:accept",
        {
          callId: call.callId,
          answer: peer.localDescription,
        },
        (result) => {
          if (!result?.success) {
            setCallError(result?.message || "Unable to accept call.");
            socket.emit("call:end", { callId: call.callId });
            cleanupCall();
            return;
          }

          setIncomingCall(null);
          flushOutgoingCandidates(call.callId);
        },
      );
    } catch (err) {
      console.error("Accept call error:", err);

      setCallError(
        err.name === "NotAllowedError"
          ? "Microphone permission was denied."
          : "Unable to connect the call.",
      );

      socket.emit("call:reject", { callId: call.callId });
      cleanupCall();
    }
  };

  const rejectVoiceCall = () => {
    if (incomingCall) {
      socket.emit("call:reject", {
        callId: incomingCall.callId,
      });
    }

    cleanupCall();
  };

  const endVoiceCall = () => {
    if (currentCallIdRef.current) {
      socket.emit("call:end", {
        callId: currentCallIdRef.current,
      });
    }

    cleanupCall();
  };

  const toggleMute = () => {
    const stream = localStreamRef.current;
    if (!stream) return;

    const audioTrack = stream.getAudioTracks()[0];
    if (!audioTrack) return;

    audioTrack.enabled = !audioTrack.enabled;
    setIsMuted(!audioTrack.enabled);
  };

  // Socket connection and real-time events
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

    const handleDisconnect = () => {
      setSocketConnected(false);
      cleanupCall();
    };

    const handleNewMessage = (message) => {
      const current = activeConversationRef.current;

      if (current && String(message.conversation) === String(current._id)) {
        setMessages((previous) => {
          if (previous.some((item) => item._id === message._id)) {
            return previous;
          }

          return [...previous, message];
        });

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

    const handleUnreadUpdate = () => loadConversations();

    const handleTypingUpdate = (data) => {
      setTypingUser(data.isTyping ? data.userId : "");
    };

    const handlePresence = (data) => {
      setOnlineUsers((previous) => ({
        ...previous,
        [data.userId]: data.online,
      }));
    };

    // Incoming call
    const handleIncomingCall = (data) => {
      if (callStatusRef.current !== "idle") {
        socket.emit("call:reject", { callId: data.callId });
        return;
      }

      currentCallIdRef.current = data.callId;
      setIncomingCall(data);
      setCallStatus("incoming");
      setCallError("");
    };

    // Other person accepted our call
    const handleCallAccepted = async (data) => {
      const peer = peerConnectionRef.current;

      if (!peer || data.callId !== currentCallIdRef.current) {
        return;
      }

      try {
        await peer.setRemoteDescription(new RTCSessionDescription(data.answer));

        await flushPendingCandidates(peer);
        setCallStatus("connecting");
      } catch (err) {
        console.error("Call answer error:", err);
        setCallError("Unable to establish the call.");
        endVoiceCall();
      }
    };

    // Call ended or rejected
    const handleCallEnded = (data) => {
      cleanupCall();

      if (data.reason === "rejected") {
        setCallError("The other person declined your call.");
      } else if (data.reason === "disconnected") {
        setCallError("The other person disconnected.");
      }
    };

    // Receive ICE candidates
    const handleCallCandidate = async (data) => {
      if (data.callId !== currentCallIdRef.current) return;

      const peer = peerConnectionRef.current;

      if (!peer || !peer.remoteDescription) {
        pendingCandidatesRef.current.push(data.candidate);
        return;
      }

      try {
        await peer.addIceCandidate(new RTCIceCandidate(data.candidate));
      } catch (err) {
        console.error("Received ICE candidate error:", err);
      }
    };

    // Register normal socket events
    socket.on("connect", handleConnect);
    socket.on("disconnect", handleDisconnect);
    socket.on("message:new", handleNewMessage);
    socket.on("message:status", handleMessageStatus);
    socket.on("conversation:unread", handleUnreadUpdate);
    socket.on("typing:update", handleTypingUpdate);
    socket.on("presence:update", handlePresence);
    socket.on("presence:state", handlePresence);

    // Register voice call events
    socket.on("call:incoming", handleIncomingCall);
    socket.on("call:accepted", handleCallAccepted);
    socket.on("call:ended", handleCallEnded);
    socket.on("call:ice-candidate", handleCallCandidate);

    socket.connect();

    if (socket.connected) {
      handleConnect();
    }

    return () => {
      socket.off("connect", handleConnect);
      socket.off("disconnect", handleDisconnect);
      socket.off("message:new", handleNewMessage);
      socket.off("message:status", handleMessageStatus);
      socket.off("conversation:unread", handleUnreadUpdate);
      socket.off("typing:update", handleTypingUpdate);
      socket.off("presence:update", handlePresence);
      socket.off("presence:state", handlePresence);

      socket.off("call:incoming", handleIncomingCall);
      socket.off("call:accepted", handleCallAccepted);
      socket.off("call:ended", handleCallEnded);
      socket.off("call:ice-candidate", handleCallCandidate);

      cleanupCall();
      socket.disconnect();
    };
  }, [user, loadConversations]);

  // Load message history and join selected conversation
  useEffect(() => {
    if (!user || !activeConversation) return;

    let cancelled = false;

    setMessages([]);
    setTypingUser("");
    setLoadingMessages(true);

    const joinConversation = () => {
      socket.emit(
        "conversation:join",
        { conversationId: activeConversation._id },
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

    if (socket.connected) {
      joinConversation();
    }

    socket.on("connect", joinConversation);

    apiRequest(`/messages/${activeConversation._id}`)
      .then((data) => {
        if (!cancelled) {
          setMessages(data.messages || []);
        }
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

  // Auto-scroll messages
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
      setAuthForm({
        username: "",
        email: "",
        password: "",
      });
    } catch (err) {
      setError(err.message);
    } finally {
      setAuthLoading(false);
    }
  };

  const handleLogout = async () => {
    endVoiceCall();

    try {
      await apiRequest("/auth/logout", {
        method: "POST",
      });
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
        body: JSON.stringify({
          userId: newUserId.trim().toUpperCase(),
        }),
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

    if (!content || !activeConversation || !socket.connected) {
      return;
    }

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

  const selectConversation = (conversation) => {
    setActiveConversation(conversation);
    setMobileChatOpen(true);
    setError("");
  };

  const copyUserId = async () => {
    try {
      await navigator.clipboard.writeText(user.userId);
    } catch {
      setError("Unable to copy your SIDEWAY ID.");
    }
  };

  if (!user) {
    return (
      <main className="auth-page">
        <div className="auth-decoration decoration-one" />
        <div className="auth-decoration decoration-two" />

        <section className="auth-card">
          <div className="brand brand-centered">
            <div className="brand-symbol">
              <SidewayMark />
            </div>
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
              <i className="ri-arrow-right-line" />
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

        <CookiePopup />
      </main>
    );
  }

  return (
    <main className="app-shell">
      <aside className={`sidebar ${mobileChatOpen ? "sidebar-hidden" : ""}`}>
        <div className="sidebar-top">
          <div className="brand">
            <div className="brand-symbol">
              <SidewayMark />
            </div>
            <span>sideway</span>
          </div>

          <button
            className="icon-button new-chat-button"
            title="Start a conversation"
            aria-label="Start a conversation"
            onClick={() => {
              setShowNewChat(!showNewChat);
              setChatError("");
            }}
          >
            <i className="ri-add-circle-line" />
          </button>
        </div>

        <div className="profile-card">
          <div className="avatar avatar-large">
            {user.username?.charAt(0)?.toUpperCase()}
          </div>

          <div className="profile-info">
            <strong>{user.username}</strong>
            <span>Your SIDEWAY ID</span>
            <button className="user-id" onClick={copyUserId}>
              {user.userId} <i className="ri-file-copy-line" />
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

                  <i className="ri-arrow-right-s-line conversation-arrow" />
                </div>
              </button>
            );
          })}

          {conversations.length === 0 && (
            <div className="empty-conversations">
              <div className="empty-icon">
                <i className="ri-chat-3-line" />
              </div>

              <strong>No conversations yet</strong>
              <p>Start with someone using their SIDEWAY ID.</p>

              <button
                className="text-button"
                onClick={() => setShowNewChat(true)}
              >
                Start a conversation <i className="ri-arrow-right-line" />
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
            aria-label="Log out"
          >
            <i className="ri-logout-box-r-line" />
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
                aria-label="Back to conversations"
              >
                <i className="ri-arrow-left-line" />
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

              <button
                type="button"
                className="voice-call-button"
                onClick={startVoiceCall}
                disabled={
                  !otherIsOnline || !socketConnected || callStatus !== "idle"
                }
                title={otherIsOnline ? "Start voice call" : "User is offline"}
                aria-label="Start voice call"
              >
                <i className="ri-phone-line" />
              </button>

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
                              className={`message-status ${message.status === "read" ? "read" : ""}`}
                              title={
                                message.status === "read"
                                  ? "Read"
                                  : message.status === "delivered"
                                    ? "Delivered"
                                    : "Sent"
                              }
                            >
                              {message.status === "read" ||
                              message.status === "delivered" ? (
                                <i className="ri-check-double-line" />
                              ) : (
                                <i className="ri-check-line" />
                              )}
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
                <button onClick={() => setError("")} aria-label="Dismiss error">
                  <i className="ri-close-line" />
                </button>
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
                aria-label="Send message"
              >
                <i className="ri-send-plane-2-fill" />
              </button>
            </form>
          </>
        ) : (
          <div className="welcome-panel">
            <div className="welcome-art">
              <div className="welcome-orbit orbit-one" />
              <div className="welcome-orbit orbit-two" />

              <div className="welcome-symbol">
                <SidewayMark />
              </div>

              <span className="welcome-star star-one">
                <i className="ri-sparkling-2-line" />
              </span>

              <span className="welcome-star star-two">
                <i className="ri-sparkling-line" />
              </span>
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
              Start a conversation <i className="ri-arrow-right-line" />
            </button>

            <span className="welcome-footnote">
              One person. One conversation. No noise.
            </span>
          </div>
        )}
      </section>

      {/* Remote audio stream */}
      <audio ref={remoteAudioRef} autoPlay playsInline />

      {/* Voice call popup */}
      {(callStatus !== "idle" || callError) && (
        <div className="call-overlay">
          <section className="call-card">
            <div className="call-avatar">
              <i className="ri-phone-fill" />
            </div>

            {incomingCall ? (
              <>
                <p className="eyebrow">INCOMING VOICE CALL</p>
                <h2>{incomingCall.caller.username}</h2>

                <p className="call-description">
                  {incomingCall.caller.userId} is calling you.
                </p>

                <div className="call-actions">
                  <button
                    className="call-action reject"
                    onClick={rejectVoiceCall}
                    aria-label="Reject call"
                  >
                    <i className="ri-phone-line" />
                    <span>Decline</span>
                  </button>

                  <button
                    className="call-action accept"
                    onClick={acceptVoiceCall}
                    aria-label="Accept call"
                  >
                    <i className="ri-phone-fill" />
                    <span>Accept</span>
                  </button>
                </div>
              </>
            ) : callStatus !== "idle" ? (
              <>
                <p className="eyebrow">SIDEWAY VOICE CALL</p>
                <h2>{otherParticipant?.username || "SIDEWAY user"}</h2>

                <p className="call-description">
                  {callStatus === "calling"
                    ? "Calling..."
                    : callStatus === "connecting"
                      ? "Connecting your call..."
                      : "You're connected."}
                </p>

                <div className="call-actions">
                  {callStatus === "connected" && (
                    <button
                      className={`call-action mute ${isMuted ? "muted" : ""}`}
                      onClick={toggleMute}
                    >
                      <i
                        className={isMuted ? "ri-mic-off-line" : "ri-mic-line"}
                      />
                      <span>{isMuted ? "Unmute" : "Mute"}</span>
                    </button>
                  )}

                  <button className="call-action reject" onClick={endVoiceCall}>
                    <i className="ri-phone-line" />
                    <span>End call</span>
                  </button>
                </div>
              </>
            ) : null}

            {callError && (
              <div className="call-error">
                {callError}

                <button onClick={() => setCallError("")} aria-label="Dismiss">
                  <i className="ri-close-line" />
                </button>
              </div>
            )}
          </section>
        </div>
      )}

      <CookiePopup />
    </main>
  );
}

export default App;
