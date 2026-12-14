import React, { useEffect, useRef, useState } from "react";
import { io } from "socket.io-client";
import {
  Room,
  RoomEvent,
  Track,
} from "livekit-client";

const SOCKET_URL =
  import.meta.env.VITE_API_URL || "http://localhost:5000";

// VIDEO TILE
function VideoTile({ participant, isLocal }) {
  const videoRef = useRef(null);
  const [sharing, setSharing] = useState(false);

  useEffect(() => {
    if (!participant || !videoRef.current) return;

    const screenPublication =
      participant.getTrackPublication(Track.Source.ScreenShare);

    const cameraPublication =
      participant.getTrackPublication(Track.Source.Camera);

    const screenTrack = screenPublication?.track;
    const cameraTrack = cameraPublication?.track;

    const selectedTrack = screenTrack || cameraTrack;

    setSharing(Boolean(screenTrack));

    if (selectedTrack) {
      selectedTrack.attach(videoRef.current);
    }

    return () => {
      if (selectedTrack && videoRef.current) {
        selectedTrack.detach(videoRef.current);
      }
    };
  }, [participant]);

  useEffect(() => {
    if (!participant) return;

    const updateSharing = () => {
      const publication =
        participant.getTrackPublication(Track.Source.ScreenShare);

      setSharing(Boolean(publication?.track));
    };

    participant.on(
      "trackPublished",
      updateSharing
    );

    participant.on(
      "trackUnpublished",
      updateSharing
    );

    participant.on(
      "trackSubscribed",
      updateSharing
    );

    participant.on(
      "trackUnsubscribed",
      updateSharing
    );

    return () => {
      participant.off("trackPublished", updateSharing);
      participant.off("trackUnpublished", updateSharing);
      participant.off("trackSubscribed", updateSharing);
      participant.off("trackUnsubscribed", updateSharing);
    };
  }, [participant]);

  const screenPublication =
    participant?.getTrackPublication(Track.Source.ScreenShare);

  const cameraPublication =
    participant?.getTrackPublication(Track.Source.Camera);

  const hasVideo =
    Boolean(screenPublication?.track || cameraPublication?.track);

  return (
    <div className="vm-video-box">
      {hasVideo ? (
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted={isLocal}
          className={sharing ? "vm-screen-video" : ""}
        />
      ) : (
        <div className="vm-placeholder">
          <div className="vm-avatar">
            {participant?.name?.charAt(0)?.toUpperCase() || "U"}
          </div>
          <p>Camera is off</p>
        </div>
      )}

      <div className="vm-name">
        {participant?.name || participant?.identity || "Participant"}
        {isLocal ? " (You)" : ""}
      </div>

      {sharing && (
        <div className="vm-sharing-badge">
          🖥️ Sharing screen
        </div>
      )}
    </div>
  );
}

// MAIN MEETING COMPONENT
export default function Meeting({ username, meetingId, onLeave }) {
  const roomRef = useRef(null);
  const socketRef = useRef(null);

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

  // UPDATE PARTICIPANTS
  const updateParticipants = (room) => {
    if (!room) return;

    const local = room.localParticipant;
    const remote = Array.from(room.remoteParticipants.values());

    setParticipants([local, ...remote]);
  };

  // COPY MEETING ID
  const copyMeetingId = async () => {
    try {
      const value = String(meetingId);

      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(value);
      } else {
        const textarea = document.createElement("textarea");
        textarea.value = value;
        textarea.style.position = "fixed";
        textarea.style.opacity = "0";

        document.body.appendChild(textarea);
        textarea.select();

        const success = document.execCommand("copy");
        document.body.removeChild(textarea);

        if (!success) throw new Error("Copy failed");
      }

      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch (error) {
      console.error("Copy error:", error);
      alert("Copy failed. Please copy the Meeting ID manually.");
    }
  };

  // CONNECT TO LIVEKIT
  useEffect(() => {
    let active = true;

    const connectRoom = async () => {
      try {
        setStatus("Getting meeting token...");

        const response = await fetch(
          `${SOCKET_URL}/api/livekit/token`,
          {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              roomName: meetingId,
              participantName: username,
            }),
          }
        );

        if (!response.ok) {
          throw new Error("Unable to get meeting token");
        }

        const data = await response.json();

        if (!data.serverUrl || !data.participantToken) {
          throw new Error("Invalid meeting token response");
        }

        if (!active) return;

        setStatus("Connecting to meeting...");

        const room = new Room({
          adaptiveStream: true,
          dynacast: true,
        });

        roomRef.current = room;

        room.on(RoomEvent.ParticipantConnected, () => {
          updateParticipants(room);
        });

        room.on(RoomEvent.ParticipantDisconnected, () => {
          updateParticipants(room);
        });

        room.on(RoomEvent.TrackSubscribed, () => {
          updateParticipants(room);
        });

        room.on(RoomEvent.TrackUnsubscribed, () => {
          updateParticipants(room);
        });

        room.on(RoomEvent.TrackPublished, () => {
          updateParticipants(room);
        });

        room.on(RoomEvent.TrackUnpublished, () => {
          updateParticipants(room);
        });

        room.on(RoomEvent.Disconnected, () => {
          if (active) setStatus("Disconnected");
        });

        await room.connect(data.serverUrl, data.participantToken);

        if (!active) {
          await room.disconnect();
          return;
        }

        await room.localParticipant.enableCameraAndMicrophone();

        updateParticipants(room);
        setStatus("Connected");
      } catch (error) {
        console.error("LiveKit connection error:", error);
        if (active) setStatus("Connection failed");
      }
    };

    connectRoom();

    return () => {
      active = false;

      if (roomRef.current) {
        roomRef.current.disconnect();
        roomRef.current = null;
      }
    };
  }, [meetingId, username]);

  // SOCKET.IO CHAT
  useEffect(() => {
    const socket = io(SOCKET_URL);
    socketRef.current = socket;

    socket.on("connect", () => {
      socket.emit("join-room", {
        roomId: meetingId,
        username,
      });
    });

    socket.on("chat-message", (message) => {
      setMessages((previous) => [...previous, message]);
    });

    return () => {
      socket.disconnect();
      socketRef.current = null;
    };
  }, [meetingId, username]);

  // MEETING TIMER
  useEffect(() => {
    if (status !== "Connected") return;

    const timer = window.setInterval(() => {
      setDuration((previous) => previous + 1);
    }, 1000);

    return () => window.clearInterval(timer);
  }, [status]);

  const formatTime = (seconds) => {
    const hours = String(Math.floor(seconds / 3600)).padStart(2, "0");
    const minutes = String(Math.floor((seconds % 3600) / 60)).padStart(2, "0");
    const secs = String(seconds % 60).padStart(2, "0");

    return `${hours}:${minutes}:${secs}`;
  };

  // MICROPHONE
  const toggleMic = async () => {
    const room = roomRef.current;
    if (!room) return;

    try {
      await room.localParticipant.setMicrophoneEnabled(muted);
      setMuted(!muted);
    } catch (error) {
      console.error("Microphone error:", error);
    }
  };

  // CAMERA
  const toggleCamera = async () => {
    const room = roomRef.current;
    if (!room) return;

    try {
      await room.localParticipant.setCameraEnabled(cameraOff);
      setCameraOff(!cameraOff);
    } catch (error) {
      console.error("Camera error:", error);
    }
  };

  // SCREEN SHARE
  const toggleScreenShare = async () => {
    const room = roomRef.current;
    if (!room) return;

    try {
      await room.localParticipant.setScreenShareEnabled(!sharing);
      setSharing(!sharing);
      updateParticipants(room);
    } catch (error) {
      console.error("Screen sharing error:", error);
      alert("Screen sharing is not available in this browser.");
    }
  };

  // SEND CHAT MESSAGE
  const sendMessage = (event) => {
    event.preventDefault();

    if (!messageInput.trim()) return;

    const message = {
      username,
      text: messageInput.trim(),
      time: new Date().toLocaleTimeString(),
    };

    socketRef.current?.emit("chat-message", message);

    setMessageInput("");
  };

  // LEAVE MEETING
  const leaveMeeting = async () => {
    if (roomRef.current) {
      await roomRef.current.disconnect();
      roomRef.current = null;
    }

    if (socketRef.current) {
      socketRef.current.disconnect();
      socketRef.current = null;
    }

    onLeave?.();
  };

  return (
    <div className="vm-room">

      <header className="vm-header">
        <h2>🎥 VideoMeet</h2>

        <div className="vm-meeting-id">
          <span>Meeting ID: {meetingId}</span>

          <button onClick={copyMeetingId}>
            {copied ? "✓ Copied" : "📋 Copy"}
          </button>
        </div>

        <div className="vm-status">
          <span>{status}</span>
          <span>⏱ {formatTime(duration)}</span>
        </div>
      </header>

      <div className="vm-participant-info">
        Participants: {participants.length}/5
      </div>

      {participants.length >= 5 && (
        <p className="vm-limit-message">
          Maximum participant limit reached.
        </p>
      )}

      <div className="vm-videos">
        {participants.map((participant) => (
          <VideoTile
            key={participant.identity}
            participant={participant}
            isLocal={
              participant.identity ===
              roomRef.current?.localParticipant?.identity
            }
          />
        ))}
      </div>

      <div className="vm-share-status">
        <span className={sharing ? "vm-sharing-on" : "vm-sharing-off"}>
          Screen Share: {sharing ? "ON" : "OFF"}
        </span>
      </div>

      <div className="vm-controls">
        <button onClick={toggleMic}>
          {muted ? "🔇 Unmute" : "🎤 Mute"}
        </button>

        <button onClick={toggleCamera}>
          {cameraOff ? "📷 Camera On" : "📷 Camera Off"}
        </button>

        <button
          onClick={toggleScreenShare}
          className={sharing ? "vm-active-share" : ""}
        >
          🖥️ {sharing ? "Stop Sharing" : "Share Screen"}
        </button>

        <button
          className="vm-leave-button"
          onClick={() => setShowLeave(true)}
        >
          📞 Leave
        </button>
      </div>

      <div className="vm-chat">
        <h3>💬 Meeting Chat</h3>

        <div className="vm-chat-messages">
          {messages.map((message, index) => (
            <div className="vm-chat-message" key={index}>
              <strong>{message.username}</strong>
              <p>{message.text}</p>
              <small>{message.time}</small>
            </div>
          ))}
        </div>

        <form onSubmit={sendMessage} className="vm-chat-form">
          <input
            type="text"
            value={messageInput}
            onChange={(event) => setMessageInput(event.target.value)}
            placeholder="Type your message..."
          />

          <button type="submit">Send</button>
        </form>
      </div>

      {showLeave && (
        <div className="vm-confirm-overlay">
          <div className="vm-confirm">
            <h3>Leave Meeting?</h3>
            <p>Are you sure you want to leave this meeting?</p>

            <div>
              <button onClick={() => setShowLeave(false)}>
                Cancel
              </button>

              <button
                className="vm-leave-button"
                onClick={leaveMeeting}
              >
                Leave
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}

