import React, { useEffect, useRef, useState } from "react";
import { io } from "socket.io-client";
import { Room, RoomEvent, Track, ParticipantEvent } from "livekit-client";

const SOCKET_URL = import.meta.env.VITE_API_URL || "http://localhost:5000";

function VideoTile({ participant, isLocal }) {
  const videoRef = useRef(null);
  const audioRef = useRef(null);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    if (!participant) return;
    const refresh = () => setVersion((v) => v + 1);
    const events = [
      ParticipantEvent.TrackSubscribed,
      ParticipantEvent.TrackUnsubscribed,
      ParticipantEvent.LocalTrackPublished,
      ParticipantEvent.LocalTrackUnpublished,
    ];
    events.forEach((event) => participant.on(event, refresh));
    return () => events.forEach((event) => participant.off(event, refresh));
  }, [participant]);

  const screenTrack = participant?.getTrackPublication(Track.Source.ScreenShare)?.track;
  const cameraTrack = participant?.getTrackPublication(Track.Source.Camera)?.track;
  const videoTrack = screenTrack || cameraTrack;
  const audioTrack = participant?.getTrackPublication(Track.Source.Microphone)?.track;

  useEffect(() => {
    if (videoTrack && videoRef.current) videoTrack.attach(videoRef.current);
    if (!isLocal && audioTrack && audioRef.current) {
      audioTrack.attach(audioRef.current);
      const promise = audioRef.current.play();
      if (promise?.catch) promise.catch(() => {});
    }
    return () => {
      if (videoTrack && videoRef.current) videoTrack.detach(videoRef.current);
      if (audioTrack && audioRef.current) audioTrack.detach(audioRef.current);
    };
  }, [participant, isLocal, version, videoTrack, audioTrack]);

  const name = participant?.name || participant?.identity || "Participant";
  return (
    <div className={`vm-video-box ${screenTrack ? "vm-screen-tile" : ""}`}>
      {videoTrack ? (
        <video ref={videoRef} autoPlay playsInline muted className={screenTrack ? "vm-screen-video" : ""} />
      ) : (
        <div className="vm-placeholder">
          <div className="vm-avatar">{name.slice(0, 1).toUpperCase()}</div>
          <span>Camera is off</span>
        </div>
      )}
      {!isLocal && <audio ref={audioRef} autoPlay playsInline />}
      {screenTrack && <span className="vm-sharing-badge">Screen sharing</span>}
      <span className="vm-name">{name}{isLocal ? " (You)" : ""}</span>
    </div>
  );
}

export default function Meeting({ username, meetingId, onLeave }) {
  const roomRef = useRef(null);
  const socketRef = useRef(null);
  const messageEndRef = useRef(null);
  const onLeaveRef = useRef(onLeave);

  const [participants, setParticipants] = useState([]);
  const [muted, setMuted] = useState(false);
  const [cameraOff, setCameraOff] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [copied, setCopied] = useState(false);
  const [status, setStatus] = useState("Connecting...");
  const [duration, setDuration] = useState(0);
  const [messages, setMessages] = useState([]);
  const [messageInput, setMessageInput] = useState("");
  const [showLeave, setShowLeave] = useState(false);
  const [leaving, setLeaving] = useState(false);

  const canShareScreen = Boolean(navigator.mediaDevices?.getDisplayMedia);

  useEffect(() => { onLeaveRef.current = onLeave; }, [onLeave]);

  const updateParticipants = (room) => {
    if (!room) return;
    setParticipants([room.localParticipant, ...Array.from(room.remoteParticipants.values())].slice(0, 5));
  };

  const copyMeetingId = async () => {
    const value = String(meetingId || "");
    if (!value) return;
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(value);
      } else {
        const field = document.createElement("textarea");
        field.value = value;
        field.setAttribute("readonly", "");
        field.style.position = "fixed";
        field.style.opacity = "0";
        document.body.appendChild(field);
        field.select();
        const ok = document.execCommand("copy");
        document.body.removeChild(field);
        if (!ok) { window.prompt("Copy this Meeting ID:", value); return; }
      }
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      window.prompt("Copy this Meeting ID:", value);
    }
  };

  useEffect(() => {
    let active = true;
    const connect = async () => {
      try {
        setStatus("Getting meeting token...");
        const response = await fetch(`${SOCKET_URL}/api/livekit/token`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ roomName: meetingId, participantName: username }),
        });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "Unable to get meeting token");
        if (!data.serverUrl || !data.participantToken) throw new Error("Invalid meeting token response");
        if (!active) return;

        // Keep the existing LiveKit connection flow; enable common microphone processing.
        const room = new Room({
          adaptiveStream: true,
          dynacast: true,
          audioCaptureDefaults: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
        });
        roomRef.current = room;

        const refresh = () => updateParticipants(room);
        [
          RoomEvent.ParticipantConnected, RoomEvent.ParticipantDisconnected,
          RoomEvent.TrackSubscribed, RoomEvent.TrackUnsubscribed,
          RoomEvent.LocalTrackPublished, RoomEvent.LocalTrackUnpublished,
        ].forEach((event) => room.on(event, refresh));

        room.on(RoomEvent.LocalTrackPublished, (publication) => {
          if (publication.source === Track.Source.ScreenShare && active) setSharing(true);
        });
        room.on(RoomEvent.LocalTrackUnpublished, (publication) => {
          if (publication.source === Track.Source.ScreenShare && active) setSharing(false);
        });
        room.on(RoomEvent.Disconnected, () => {
          if (active) { setSharing(false); setParticipants([]); setStatus("Disconnected"); }
        });

        setStatus("Connecting to LiveKit...");
        await room.connect(data.serverUrl, data.participantToken);
        if (!active) { await room.disconnect(); return; }
        await room.localParticipant.enableCameraAndMicrophone();
        if (!active) { await room.disconnect(); return; }

        updateParticipants(room);
        setStatus("Connected");

        const socket = io(SOCKET_URL);
        socketRef.current = socket;
        socket.on("connect", () => socket.emit("join-room", { roomId: meetingId, username }));
        socket.on("chat-message", (message) => {
          if (!active) return;
          setMessages((old) => {
            if (message.id && old.some((item) => item.id === message.id)) return old;
            return [...old, {
              ...message,
              id: message.id || `${Date.now()}-${Math.random()}`,
              own: message.username === username,
            }];
          });
        });
      } catch (error) {
        console.error("Meeting error:", error);
        if (active) {
          setStatus("Connection failed");
          alert(error.message || "Could not connect to the meeting.");
          onLeaveRef.current?.();
        }
      }
    };

    connect();
    return () => {
      active = false;
      socketRef.current?.disconnect();
      socketRef.current = null;
      const room = roomRef.current;
      roomRef.current = null;
      if (room) room.disconnect();
    };
  }, [meetingId, username]);

  useEffect(() => {
    if (status !== "Connected") return;
    const timer = window.setInterval(() => setDuration((v) => v + 1), 1000);
    return () => window.clearInterval(timer);
  }, [status]);

  useEffect(() => { messageEndRef.current?.scrollIntoView({ behavior: "smooth" }); }, [messages]);

  const formatTime = (seconds) => {
    const h = Math.floor(seconds / 3600);
    const m = Math.floor((seconds % 3600) / 60);
    const s = seconds % 60;
    return [h, m, s].map((v) => String(v).padStart(2, "0")).join(":");
  };

  const toggleAudio = async () => {
    const room = roomRef.current;
    if (!room) return;
    try {
      const nextMuted = !muted;
      await room.localParticipant.setMicrophoneEnabled(!nextMuted, {
        echoCancellation: true, noiseSuppression: true, autoGainControl: true,
      });
      setMuted(nextMuted);
    } catch (error) {
      console.error("Microphone error:", error);
      alert("Microphone could not be changed. Check browser microphone permission.");
    }
  };

  const toggleVideo = async () => {
    const room = roomRef.current;
    if (!room) return;
    try {
      const nextOff = !cameraOff;
      await room.localParticipant.setCameraEnabled(!nextOff);
      setCameraOff(nextOff);
    } catch (error) {
      console.error("Camera error:", error);
      alert("Camera could not be changed. Check browser camera permission.");
    }
  };

  const toggleScreenShare = async () => {
    const room = roomRef.current;
    if (!room) return;
    if (!canShareScreen) {
      alert("This browser/device does not support screen sharing. Try a supported desktop browser.");
      return;
    }
    try {
      await room.localParticipant.setScreenShareEnabled(!sharing, { audio: false });
    } catch (error) {
      console.error("Screen share error:", error);
      alert("Screen sharing was cancelled, blocked, or is not supported by this browser/device.");
    }
  };

  const sendMessage = (event) => {
    event.preventDefault();
    const text = messageInput.trim();
    if (!text || !socketRef.current?.connected) return;
    socketRef.current.emit("chat-message", { text });
    setMessageInput("");
  };

  const leaveMeeting = async () => {
    if (leaving) return;
    setLeaving(true);
    try {
      socketRef.current?.disconnect();
      socketRef.current = null;
      const room = roomRef.current;
      roomRef.current = null;
      if (room) await room.disconnect();
      setParticipants([]);
      setSharing(false);
      setShowLeave(false);
      onLeaveRef.current?.();
    } finally {
      setLeaving(false);
    }
  };

  return (
    <div className="vm-room">
      <header className="vm-header">
        <h2>🎥 VideoMeet</h2>
        <div className="vm-meeting-id">
          <span>Meeting ID: {meetingId}</span>
          <button type="button" onClick={copyMeetingId}>{copied ? "✓ Copied" : "📋 Copy"}</button>
        </div>
        <div className="vm-status"><span>{status}</span><span>⏱ {formatTime(duration)}</span></div>
      </header>

      <div className="vm-participant-info">Participants: {participants.length}/5</div>

      <div className="vm-videos">
        {participants.map((participant) => (
          <VideoTile
            key={participant.identity}
            participant={participant}
            isLocal={participant.identity === roomRef.current?.localParticipant?.identity}
          />
        ))}
      </div>

      <div className="vm-share-status">Screen Share: {sharing ? "ON" : "OFF"}</div>

      <div className="vm-controls">
        <button type="button" onClick={toggleAudio} disabled={status !== "Connected"}>
          {muted ? "🔇 Unmute" : "🎤 Mute"}
        </button>
        <button type="button" onClick={toggleVideo} disabled={status !== "Connected"}>
          {cameraOff ? "📷 Camera On" : "📷 Camera Off"}
        </button>
        <button type="button" onClick={toggleScreenShare} disabled={status !== "Connected" || !canShareScreen}>
          {sharing ? "Stop Sharing" : "🖥️ Share Screen"}
        </button>
        <button type="button" className="vm-leave-button" onClick={() => setShowLeave(true)}>
          📞 Leave Meeting
        </button>
      </div>

      <div className="vm-chat">
        <h3>💬 Meeting Chat</h3>
        <div className="vm-chat-messages">
          {messages.map((message) => (
            <div key={message.id} className={`vm-chat-message ${message.own ? "own" : ""}`}>
              <strong>{message.own ? "You" : message.username}</strong>
              <p>{message.text}</p><small>{message.time}</small>
            </div>
          ))}
          <div ref={messageEndRef} />
        </div>
        <form className="vm-chat-form" onSubmit={sendMessage}>
          <input
            type="text" placeholder="Type your message..." value={messageInput}
            onChange={(event) => setMessageInput(event.target.value)} maxLength={1000}
          />
          <button type="submit" disabled={!socketRef.current?.connected}>Send</button>
        </form>
      </div>

      {showLeave && (
        <div className="vm-confirm-overlay" role="dialog" aria-modal="true">
          <div className="vm-confirm">
            <h3>Leave Meeting?</h3>
            <p>Are you sure you want to leave this meeting?</p>
            <div>
              <button type="button" onClick={() => setShowLeave(false)} disabled={leaving}>Cancel</button>
              <button type="button" className="vm-leave-button" onClick={leaveMeeting} disabled={leaving}>
                {leaving ? "Leaving..." : "Leave"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
