import React, { useEffect, useRef, useState } from "react";
import { io } from "socket.io-client";
import {
  Room,
  RoomEvent,
  Track,
  ParticipantEvent,
} from "livekit-client";

const SOCKET_URL =
  import.meta.env.VITE_API_URL || "http://localhost:5000";

// VIDEO TILE
function VideoTile({ participant, isLocal, sharing }) {
  const videoRef = useRef(null);
  const audioRef = useRef(null);
  const [trackVersion, setTrackVersion] = useState(0);

  useEffect(() => {
    if (!participant) return;

    const refresh = () => {
      setTrackVersion((v) => v + 1);
    };

    participant.on(ParticipantEvent.TrackSubscribed, refresh);
    participant.on(ParticipantEvent.TrackUnsubscribed, refresh);
    participant.on(ParticipantEvent.LocalTrackPublished, refresh);
    participant.on(ParticipantEvent.LocalTrackUnpublished, refresh);

    return () => {
      participant.off(ParticipantEvent.TrackSubscribed, refresh);
      participant.off(ParticipantEvent.TrackUnsubscribed, refresh);
      participant.off(ParticipantEvent.LocalTrackPublished, refresh);
      participant.off(ParticipantEvent.LocalTrackUnpublished, refresh);
    };
  }, [participant]);

  useEffect(() => {
    if (!participant) return;

    const screenPublication = participant.getTrackPublication(
      Track.Source.ScreenShare
    );

    const cameraPublication = participant.getTrackPublication(
      Track.Source.Camera
    );

    const videoTrack =
      screenPublication?.track || cameraPublication?.track;

    const audioTrack = participant.getTrackPublication(
      Track.Source.Microphone
    )?.track;

    if (videoTrack && videoRef.current) {
      videoTrack.attach(videoRef.current);
    }

    if (!isLocal && audioTrack && audioRef.current) {
      audioTrack.attach(audioRef.current);
    }

    return () => {
      videoTrack?.detach();
      audioTrack?.detach();
    };
  }, [participant, isLocal, sharing, trackVersion]);

  const videoTrack =
    participant?.getTrackPublication(Track.Source.ScreenShare)?.track ||
    participant?.getTrackPublication(Track.Source.Camera)?.track;

  return (
    <div className="vm-video-box">
      {videoTrack ? (
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted
        />
      ) : (
        <div className="vm-placeholder">
          Camera is off
        </div>
      )}

      {!isLocal && <audio ref={audioRef} autoPlay />}

      <span className="vm-name">
        {participant?.name || participant?.identity}
        {isLocal ? " (You)" : ""}
      </span>
    </div>
  );
}

// MAIN MEETING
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

  useEffect(() => {
    onLeaveRef.current = onLeave;
  }, [onLeave]);

  // PARTICIPANTS
  const updateParticipants = (room) => {
    if (!room) return;

    const local = room.localParticipant;
    const remote = Array.from(room.remoteParticipants.values());

    setParticipants([local, ...remote].slice(0, 5));
  };

  // COPY MEETING ID
  const copyMeetingId = async () => {
    try {
      if (!meetingId) {
        alert("Meeting ID not found!");
        return;
      }

      await navigator.clipboard.writeText(String(meetingId));

      setCopied(true);

      setTimeout(() => {
        setCopied(false);
      }, 2000);
    } catch (error) {
      alert("Copy failed. Please copy the Meeting ID manually.");
    }
  };

  // CONNECT LIVEKIT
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

        if (!data.serverUrl || !data.participantToken) {
          throw new Error("Invalid meeting token response");
        }

        if (!mounted) return;

        const room = new Room({
          adaptiveStream: true,
          dynacast: true,
        });

        roomRef.current = room;

        const refreshParticipants = () => {
          updateParticipants(room);
        };

        room.on(RoomEvent.ParticipantConnected, refreshParticipants);
        room.on(RoomEvent.ParticipantDisconnected, refreshParticipants);
        room.on(RoomEvent.TrackSubscribed, refreshParticipants);
        room.on(RoomEvent.TrackUnsubscribed, refreshParticipants);
        room.on(RoomEvent.LocalTrackPublished, refreshParticipants);
        room.on(RoomEvent.LocalTrackUnpublished, refreshParticipants);

        room.on(RoomEvent.Disconnected, () => {
          if (mounted) {
            setStatus("Disconnected");
          }
        });

        room.on(RoomEvent.LocalTrackPublished, (publication) => {
          if (publication.source === Track.Source.ScreenShare) {
            setSharing(true);
          }
        });

        room.on(RoomEvent.LocalTrackUnpublished, (publication) => {
          if (publication.source === Track.Source.ScreenShare) {
            setSharing(false);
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

        // SOCKET CHAT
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

          setMessages((previous) => {
            if (
              message.id &&
              previous.some((item) => item.id === message.id)
            ) {
              return previous;
            }

            return [
              ...previous,
              {
                ...message,
                id: message.id || Date.now() + Math.random(),
                own: false,
              },
            ];
          });
        });

      } catch (error) {
        console.error("Meeting error:", error);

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

      if (roomRef.current) {
        roomRef.current.disconnect();
        roomRef.current = null;
      }
    };
  }, [meetingId, username]);

  // TIMER
  useEffect(() => {
    if (status !== "Connected") return;

    const timer = setInterval(() => {
      setDuration((previous) => previous + 1);
    }, 1000);

    return () => clearInterval(timer);
  }, [status]);

  const formatTime = (seconds) => {
    const hrs = Math.floor(seconds / 3600);
    const mins = Math.floor((seconds % 3600) / 60);
    const secs = seconds % 60;

    return [hrs, mins, secs]
      .map((value) => String(value).padStart(2, "0"))
      .join(":");
  };

  // MICROPHONE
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

  // CAMERA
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

  // SCREEN SHARE
  const toggleScreenShare = async () => {
    const room = roomRef.current;
    if (!room) return;

    try {
      await room.localParticipant.setScreenShareEnabled(!sharing);
    } catch (error) {
      console.error("Screen share error:", error);
      alert("Screen sharing is not available.");
    }
  };

  // CHAT
  const sendMessage = (event) => {
    event.preventDefault();

    const text = messageInput.trim();

    if (!text || !socketRef.current?.connected) return;

    const message = {
      id: `${Date.now()}-${Math.random()}`,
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
        own: true,
      },
    ]);

    setMessageInput("");
  };

  // SCROLL CHAT
  useEffect(() => {
    messageEndRef.current?.scrollIntoView({
      behavior: "smooth",
    });
  }, [messages]);

  // LEAVE
  const leaveMeeting = async () => {
    if (roomRef.current) {
      await roomRef.current.disconnect();
      roomRef.current = null;
    }

    if (socketRef.current) {
      socketRef.current.disconnect();
      socketRef.current = null;
    }

    setShowLeave(false);
    onLeave?.();
  };

  return (
    <div className="vm-room">

      {/* HEADER */}
      <header className="vm-header">
        <h2>🎥 VideoMeet</h2>

        <div className="vm-meeting-id">
          <span>Meeting ID: {meetingId}</span>

          <button type="button" onClick={copyMeetingId}>
            {copied ? "✓ Copied" : "📋 Copy"}
          </button>
        </div>

        <div className="vm-status">
          <span>{status}</span>
          <span>⏱ {formatTime(duration)}</span>
        </div>
      </header>

      {/* PARTICIPANTS */}
      <div className="vm-participant-info">
        Participants: {participants.length}/5
      </div>

      {participants.length >= 5 && (
        <p className="vm-limit-message">
          Maximum participant limit reached.
        </p>
      )}

      {/* VIDEOS */}
      <div className="vm-videos">
        {participants.map((participant) => (
          <VideoTile
            key={participant.identity}
            participant={participant}
            isLocal={
              participant.identity ===
              roomRef.current?.localParticipant?.identity
            }
            sharing={sharing}
          />
        ))}
      </div>

      {/* SCREEN SHARE STATUS */}
      <div className="vm-share-status">
        Screen Share: {sharing ? "ON" : "OFF"}
      </div>

      {/* CONTROLS */}
      <div className="vm-controls">

        <button onClick={toggleAudio}>
          {muted ? "🔇 Unmute" : "🎤 Mute"}
        </button>

        <button onClick={toggleVideo}>
          {cameraOff ? "📷 Camera On" : "📷 Camera Off"}
        </button>

        <button onClick={toggleScreenShare}>
          {sharing ? "Stop Sharing" : "🖥️ Share Screen"}
        </button>

        <button
          className="vm-leave"
          onClick={() => setShowLeave(true)}
        >
          📞 Leave Meeting
        </button>

      </div>

      {/* CHAT */}
      <div className="vm-chat">
        <h3>💬 Meeting Chat</h3>

        <div className="vm-chat-messages">
          {messages.map((message) => (
            <div
              key={message.id}
              className={`vm-chat-message ${
                message.own ? "own" : ""
              }`}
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

        <form
          className="vm-chat-form"
          onSubmit={sendMessage}
        >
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

      {/* LEAVE CONFIRMATION */}
      {showLeave && (
        <div className="vm-confirm">
          <div className="vm-confirm-box">

            <h3>Leave Meeting?</h3>

            <p>
              Are you sure you want to leave this meeting?
            </p>

            <button onClick={() => setShowLeave(false)}>
              Cancel
            </button>

            <button
              onClick={leaveMeeting}
              style={{
                background: "#dc2626",
                color: "white",
              }}
            >
              Leave
            </button>

          </div>
        </div>
      )}

    </div>
  );
}