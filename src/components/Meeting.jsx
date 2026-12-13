import React, { useEffect, useRef, useState } from "react";
import { io } from "socket.io-client";
import {
  Room,
  RoomEvent,
  Track,
  ParticipantEvent
} from "livekit-client";

const SOCKET_URL = 
import.meta.env.VITE_API_URL||
"http://localhost:5000";

function VideoTile({ participant, isLocal, sharing }) {
  const videoRef = useRef(null);
  const audioRef = useRef(null);

  const [trackVersion, setTrackVersion] = useState(0);

  useEffect(() => {
    if (!participant) return;

    const refreshTracks = () => {
      setTrackVersion((v) => v + 1);
    };

    participant.on(
      ParticipantEvent.TrackSubscribed,
      refreshTracks
    );

    participant.on(
      ParticipantEvent.TrackUnsubscribed,
      refreshTracks
    );

    participant.on(
      ParticipantEvent.LocalTrackPublished,
      refreshTracks
    );

    participant.on(
      ParticipantEvent.LocalTrackUnpublished,
      refreshTracks
    );

    return () => {
      participant.off(
        ParticipantEvent.TrackSubscribed,
        refreshTracks
      );

      participant.off(
        ParticipantEvent.TrackUnsubscribed,
        refreshTracks
      );

      participant.off(
        ParticipantEvent.LocalTrackPublished,
        refreshTracks
      );

      participant.off(
        ParticipantEvent.LocalTrackUnpublished,
        refreshTracks
      );
    };
  }, [participant]);

  useEffect(() => {
    if (!participant) return;

    const videoSource =
      isLocal && sharing
        ? Track.Source.ScreenShare
        : Track.Source.Camera;

    const videoPublication =
      participant.getTrackPublication(videoSource);

    const videoTrack = videoPublication?.track;

    if (videoTrack && videoRef.current) {
      videoTrack.attach(videoRef.current);
    }

    const audioPublication =
      participant.getTrackPublication(
        Track.Source.Microphone
      );

    const audioTrack = audioPublication?.track;

    if (!isLocal && audioTrack && audioRef.current) {
      audioTrack.attach(audioRef.current);
    }

    return () => {
      videoTrack?.detach();
      audioTrack?.detach();
    };
  }, [participant, isLocal, sharing, trackVersion]);

  const videoPublication =
    participant?.getTrackPublication(
      isLocal && sharing
        ? Track.Source.ScreenShare
        : Track.Source.Camera
    );

  const hasVideo = !!videoPublication?.track;

  return (
    <div className="vm-video-box">
      {hasVideo ? (
        <video
          ref={videoRef}
          autoPlay
          muted
          playsInline
        />
      ) : (
        <div className="vm-placeholder">
          Camera is off
        </div>
      )}

      {!isLocal && (
        <audio ref={audioRef} autoPlay />
      )}

      <span className="vm-name">
        {participant?.name || participant?.identity}
        {isLocal ? " (You)" : ""}
      </span>
    </div>
  );
}

function Meeting({ username, meetingId, onLeave }) {
  const roomRef = useRef(null);
  const socketRef = useRef(null);
  const onLeaveRef = useRef(onLeave);
  const messageEndRef = useRef(null);

  const [participants, setParticipants] = useState([]);
  const [muted, setMuted] = useState(false);
  const [cameraOff, setCameraOff] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [status, setStatus] = useState("Connecting...");
  const [duration, setDuration] = useState(0);
  const [messages, setMessages] = useState([]);
  const [messageInput, setMessageInput] = useState("");
  const [showLeave, setShowLeave] = useState(false);

  useEffect(() => {
    onLeaveRef.current = onLeave;
  }, [onLeave]);

  // Meeting timer
  useEffect(() => {
    const timer = setInterval(() => {
      setDuration((previous) => previous + 1);
    }, 1000);

    return () => clearInterval(timer);
  }, []);

  const formatTime = (seconds) => {
    const hrs = Math.floor(seconds / 3600);
    const mins = Math.floor((seconds % 3600) / 60);
    const secs = seconds % 60;

    return [hrs, mins, secs]
      .map((value) => String(value).padStart(2, "0"))
      .join(":");
  };

  // Update participant list
  const updateParticipants = (room) => {
    if (!room) return;

    const local = room.localParticipant;

    const remote = Array.from(
      room.remoteParticipants.values()
    );

    setParticipants([local, ...remote]);
  };

  // Connect to LiveKit
  useEffect(() => {
    let mounted = true;

    const startMeeting = async () => {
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

        const data = await response.json();

        if (!response.ok) {
          throw new Error(
            data.error || "Unable to get meeting token"
          );
        }

        if (!mounted) return;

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

        room.on(RoomEvent.LocalTrackPublished, () => {
          updateParticipants(room);
        });

        room.on(RoomEvent.TrackMuted, () => {
          updateParticipants(room);
        });

        room.on(RoomEvent.TrackUnmuted, () => {
          updateParticipants(room);
        });

        room.on(RoomEvent.Disconnected, () => {
          if (mounted) {
            setStatus("Disconnected");
          }
        });

        setStatus("Connecting to LiveKit...");

        await room.connect(
          data.serverUrl,
          data.participantToken
        );

        if (!mounted) {
          await room.disconnect();
          return;
        }

        await room.localParticipant.enableCameraAndMicrophone();

        if (!mounted) {
          await room.disconnect();
          return;
        }

        updateParticipants(room);
        setStatus("Connected");

        // Connect chat using Socket.IO
        const socket = io(SOCKET_URL);
        socketRef.current = socket;

        socket.on("connect", () => {
          socket.emit("join-room", {
            roomId: meetingId,
            username,
          });
        });

        socket.on("chat-message", (message) => {
          if (!mounted) return;

          setMessages((previous) => [
            ...previous,
            {
              ...message,
              id: Date.now() + Math.random(),
              own: false,
            },
          ]);
        });

      } catch (error) {
        console.error("Meeting connection error:", error);

        if (mounted) {
          setStatus("Connection failed");
          alert(error.message);
          onLeaveRef.current?.();
        }
      }
    };

    startMeeting();

    return () => {
      mounted = false;

      socketRef.current?.disconnect();
      socketRef.current = null;

      const room = roomRef.current;
      roomRef.current = null;

      if (room) {
        room.disconnect();
      }
    };
  }, [meetingId, username]);

  // Scroll chat
  useEffect(() => {
    messageEndRef.current?.scrollIntoView({
      behavior: "smooth",
    });
  }, [messages]);

  // Send chat
  const sendMessage = (event) => {
    event.preventDefault();

    const text = messageInput.trim();

    if (!text || !socketRef.current?.connected) return;

    const message = {
      username,
      text,
      time: new Date().toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit",
      }),
    };

    socketRef.current.emit("chat-message", message);

    setMessages((previous) => [
      ...previous,
      {
        ...message,
        id: Date.now() + Math.random(),
        own: true,
      },
    ]);

    setMessageInput("");
  };

  // Microphone
  const toggleAudio = async () => {
    const room = roomRef.current;

    if (!room) return;

    try {
      await room.localParticipant.setMicrophoneEnabled(muted);
      setMuted(!muted);
    } catch (error) {
      console.error("Microphone error:", error);
    }
  };

  // Camera
  const toggleVideo = async () => {
    const room = roomRef.current;

    if (!room) return;

    try {
      await room.localParticipant.setCameraEnabled(cameraOff);
      setCameraOff(!cameraOff);
    } catch (error) {
      console.error("Camera error:", error);
    }
  };

  // Screen sharing
  const toggleScreenShare = async () => {
    const room = roomRef.current;

    if (!room) return;

    try {
      await room.localParticipant.setScreenShareEnabled(!sharing);
      setSharing(!sharing);
      updateParticipants(room);
    } catch (error) {
      console.error("Screen sharing error:", error);
    }
  };

  // Leave meeting
  const leaveMeeting = async () => {
    try {
      socketRef.current?.disconnect();
      socketRef.current = null;

      if (roomRef.current) {
        await roomRef.current.disconnect();
        roomRef.current = null;
      }
    } catch (error) {
      console.error("Leave meeting error:", error);
    }

    onLeaveRef.current?.();
  };

  const localParticipant = participants.find(
    (participant) =>
      participant.identity ===
      roomRef.current?.localParticipant.identity
  );

  const remoteParticipants = participants.filter(
    (participant) => participant !== localParticipant
  );

  return (
    <div className="vm-room">
      <style>{`
        .vm-room {
          min-height: 100vh;
          background: #07111f;
          color: white;
          padding: 25px;
          font-family: Arial, sans-serif;
          box-sizing: border-box;
        }

        .vm-header {
          display: flex;
          justify-content: space-between;
          align-items: center;
          flex-wrap: wrap;
          gap: 15px;
          margin-bottom: 25px;
        }

        .vm-header h2 {
          color: #38bdf8;
          margin: 0;
        }

        .vm-info {
          display: flex;
          gap: 15px;
          flex-wrap: wrap;
          color: #cbd5e1;
        }

        .vm-status {
          background: #123047;
          padding: 8px 14px;
          border-radius: 20px;
          font-size: 13px;
        }

        .vm-participants {
          max-width: 1100px;
          margin: 20px auto;
          padding: 18px;
          background: #172438;
          border-radius: 12px;
          border: 1px solid #334155;
        }

        .vm-participants h3,
        .vm-chat h3 {
          color: #38bdf8;
          margin-top: 0;
        }

        .vm-participant {
          padding: 11px;
          margin-top: 8px;
          background: #0c192b;
          border-radius: 8px;
          display: flex;
          justify-content: space-between;
        }

        .vm-joined {
          color: #22c55e;
          font-size: 13px;
        }

        .vm-videos {
          display: grid;
          grid-template-columns: repeat(2, minmax(0, 1fr));
          gap: 20px;
          max-width: 1100px;
          margin: 35px auto;
        }

        .vm-video-box {
          position: relative;
          background: #172438;
          border-radius: 16px;
          overflow: hidden;
          min-height: 280px;
          border: 1px solid #334155;
        }

        .vm-video-box video {
          width: 100%;
          height: 100%;
          min-height: 280px;
          object-fit: cover;
          display: block;
        }

        .vm-name {
          position: absolute;
          bottom: 14px;
          left: 14px;
          background: rgba(0,0,0,0.65);
          padding: 8px 13px;
          border-radius: 8px;
          font-size: 14px;
        }

        .vm-placeholder {
          min-height: 280px;
          display: flex;
          justify-content: center;
          align-items: center;
          color: #94a3b8;
        }

        .vm-controls {
          display: flex;
          justify-content: center;
          flex-wrap: wrap;
          gap: 14px;
          margin-top: 30px;
        }

        .vm-controls button {
          border: none;
          border-radius: 10px;
          padding: 13px 20px;
          color: white;
          background: #26364d;
          cursor: pointer;
        }

        .vm-controls button:hover {
          background: #38516f;
        }

        .vm-controls .vm-leave {
          background: #dc2626;
        }

        .vm-chat {
          max-width: 850px;
          margin: 35px auto 10px;
          background: #172438;
          border: 1px solid #334155;
          border-radius: 15px;
          padding: 20px;
        }

        .vm-chat-messages {
          height: 230px;
          overflow-y: auto;
          background: #0c192b;
          border-radius: 10px;
          padding: 12px;
        }

        .vm-chat-message {
          margin-bottom: 12px;
          max-width: 85%;
          padding: 10px 13px;
          border-radius: 10px;
          background: #26364d;
          overflow-wrap: anywhere;
        }

        .vm-chat-message.own {
          margin-left: auto;
          background: #075985;
        }

        .vm-chat-message strong {
          display: block;
          font-size: 12px;
          margin-bottom: 5px;
          color: #7dd3fc;
        }

        .vm-chat-message p {
          margin: 0;
          font-size: 14px;
        }

        .vm-chat-message small {
          display: block;
          text-align: right;
          margin-top: 5px;
          font-size: 10px;
        }

        .vm-chat-form {
          display: flex;
          gap: 10px;
          margin-top: 15px;
        }

        .vm-chat-form input {
          flex: 1;
          min-width: 0;
          padding: 13px;
          border: 1px solid #475569;
          border-radius: 9px;
          background: #0c192b;
          color: white;
        }

        .vm-chat-form button {
          padding: 12px 20px;
          border: none;
          border-radius: 9px;
          background: #0284c7;
          color: white;
          cursor: pointer;
        }

        .vm-confirm {
          position: fixed;
          inset: 0;
          background: rgba(0,0,0,0.7);
          display: flex;
          justify-content: center;
          align-items: center;
          z-index: 10;
          padding: 20px;
        }

        .vm-confirm-box {
          background: #172438;
          padding: 25px;
          border-radius: 14px;
          text-align: center;
          max-width: 350px;
          width: 100%;
        }

        .vm-confirm-box button {
          border: none;
          border-radius: 8px;
          padding: 10px 16px;
          margin: 8px;
          cursor: pointer;
        }

        @media (max-width: 700px) {
          .vm-videos {
            grid-template-columns: 1fr;
          }

          .vm-room {
            padding: 15px;
          }
        }
      `}</style>

      <div className="vm-header">
        <h2>🎥 VideoMeet</h2>

        <div className="vm-info">
          <span>Meeting ID: {meetingId}</span>
          <span>{formatTime(duration)}</span>
          <span className="vm-status">{status}</span>
        </div>
      </div>

      <div className="vm-participants">
        <h3>👥 Participants ({participants.length}/5)</h3>

        {participants.map((person) => (
          <div className="vm-participant" key={person.identity}>
            <span>
              👤 {person.name || person.identity}
              {person === localParticipant ? " (You)" : ""}
            </span>
            <span className="vm-joined">● Joined</span>
          </div>
        ))}
      </div>

      <div className="vm-videos">
        {localParticipant && (
          <VideoTile
            key={localParticipant.identity}
            participant={localParticipant}
            isLocal
            sharing={sharing}
          />
        )}

        {remoteParticipants.map((person) => (
          <VideoTile
            key={person.identity}
            participant={person}
            isLocal={false}
            sharing={false}
          />
        ))}
      </div>

      <div className="vm-controls">
        <button onClick={toggleAudio}>
          {muted ? "🔇 Unmute" : "🎤 Mute"}
        </button>

        <button onClick={toggleVideo}>
          {cameraOff ? "📷 Start Camera" : "📷 Stop Camera"}
        </button>

        <button onClick={toggleScreenShare}>
          {sharing ? "Stop Sharing" : "🖥 Share Screen"}
        </button>

        <button
          className="vm-leave"
          onClick={() => setShowLeave(true)}
        >
          📞 Leave Meeting
        </button>
      </div>

      <div className="vm-chat">
        <h3>💬 Meeting Chat</h3>

        <div className="vm-chat-messages">
          {messages.length === 0 && (
            <p style={{ color: "#94a3b8", textAlign: "center" }}>
              No messages yet. Start the conversation!
            </p>
          )}

          {messages.map((message) => (
            <div
              key={message.id}
              className={`vm-chat-message ${message.own ? "own" : ""}`}
            >
              <strong>
                {message.own ? "You" : message.username}
              </strong>

              <p>{message.text}</p>
              <small>{message.time}</small>
            </div>
          ))}

          <div ref={messageEndRef} />
        </div>

        <form className="vm-chat-form" onSubmit={sendMessage}>
          <input
            type="text"
            placeholder="Type your message..."
            value={messageInput}
            onChange={(event) =>
              setMessageInput(event.target.value)
            }
            maxLength={1000}
          />

          <button type="submit">Send</button>
        </form>
      </div>

      {showLeave && (
        <div className="vm-confirm">
          <div className="vm-confirm-box">
            <h3>Leave Meeting?</h3>
            <p>Are you sure you want to leave this meeting?</p>

            <button onClick={() => setShowLeave(false)}>
              Cancel
            </button>

            <button
              onClick={leaveMeeting}
              style={{ background: "#dc2626", color: "white" }}
            >
              Leave
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export default Meeting;