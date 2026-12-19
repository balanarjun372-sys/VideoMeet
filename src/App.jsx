import React, { useState, useCallback, useEffect } from "react";
import Meeting from "./components/Meeting.jsx";

function App() {
const [showJoin, setShowJoin] = useState(false);
const [meetingId, setMeetingId] = useState("");
const [username, setUsername] = useState("");
const [activeUsername, setActiveUsername] = useState("");
const [createdId, setCreatedId] = useState("");
const [copied, setCopied] = useState(false);

const [inMeeting, setInMeeting] = useState(false);
const [activeMeetingId, setActiveMeetingId] = useState("");

// Read Meeting ID from shared link
useEffect(() => {
const params = new URLSearchParams(window.location.search);
const sharedMeetingId = params.get("meeting");

if (sharedMeetingId) {
  setMeetingId(sharedMeetingId.toUpperCase());
  setShowJoin(true);
}

}, []);

// Create Meeting
const createMeeting = () => {
const id = Math.random()
.toString(36)
.substring(2, 9)
.toUpperCase();

setCreatedId(id);
setCopied(false);
setUsername("");
setShowJoin(false);

};

// Start Meeting
const startMeeting = (id) => {
if (!username.trim()) {
alert("Please enter your name");
return;
}

const cleanId = id.trim().toUpperCase();

setActiveUsername(username.trim());
setActiveMeetingId(cleanId);
setCreatedId("");
setShowJoin(false);
setInMeeting(true);

window.history.replaceState(
  {},
  "",
  `${window.location.pathname}?meeting=${cleanId}`
);

};

// Join Meeting
const joinMeeting = () => {
if (!username.trim()) {
alert("Please enter your name");
return;
}

if (!meetingId.trim()) {
  alert("Please enter a Meeting ID");
  return;
}

startMeeting(meetingId);

};

// Copy Meeting Link
const copyMeetingLink = async () => {
  const link = `${window.location.origin}${window.location.pathname}?meeting=${createdId}`;

  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(link);
    } else {
      const field = document.createElement("textarea");
      field.value = link;
      field.setAttribute("readonly", "");
      field.style.position = "fixed";
      field.style.opacity = "0";
      document.body.appendChild(field);
      field.select();
      const ok = document.execCommand("copy");
      document.body.removeChild(field);
      if (!ok) {
        window.prompt("Copy this meeting link:", link);
        return;
      }
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2500);
  } catch {
    window.prompt("Copy this meeting link:", link);
  }
};

// Leave Meeting
const leaveMeeting = useCallback(() => {
setInMeeting(false);
setActiveMeetingId("");
setActiveUsername("");
setUsername("");

window.history.replaceState(
  {},
  "",
  window.location.pathname
);

}, []);

// Meeting Page
if (inMeeting) {
return (
<Meeting
username={activeUsername}
meetingId={activeMeetingId}
onLeave={leaveMeeting}
/>
);
}

return (
<div className="app">

  {/* Navbar */}
  <nav className="navbar">
    <div className="logo">
      <span className="logo-icon">▶</span>
      Video<span>Meet</span>
    </div>

    <div className="nav-links">
      <a href="#home">Home</a>
      <a href="#features">Features</a>
      <a href="#about">About</a>
    </div>

    <button
      className="nav-btn"
      onClick={() => {
        setUsername("");
        setShowJoin(true);
      }}
    >
      Join Meeting
    </button>
  </nav>

  {/* Hero Section */}
  <section className="hero" id="home">
    <div className="hero-content">
      <div className="badge">
        ✨ SIMPLE. SMART. CONNECTED.
      </div>

      <h1>
        Connect Beyond
        <br />
        <span>Boundaries.</span>
      </h1>

      <p>
        Bring people together from anywhere.
        Experience seamless video meetings,
        instant collaboration and meaningful conversations
        with VideoMeet.
      </p>

      <div className="hero-buttons">
        <button className="primary-btn" onClick={createMeeting}>
          + Create Meeting
        </button>

        <button
          className="secondary-btn"
          onClick={() => {
            setUsername("");
            setShowJoin(true);
          }}
        >
          Join Meeting →
        </button>
      </div>

      <div className="hero-info">
        <span>✓ Easy to use</span>
        <span>✓ Fast connection</span>
        <span>✓ Anywhere access</span>
      </div>
    </div>

    {/* Meeting Preview */}
    <div className="preview-area">
      <div className="glow"></div>

      <div className="meeting-card">
        <div className="meeting-header">
          <span>● Live Preview</span>
          <span className="dots">•••</span>
        </div>

        <div className="video-grid">
          <div className="video-box person-one">
            <div className="avatar">👨🏻‍💻</div>
            <span>Alex Morgan</span>
          </div>

          <div className="video-box person-two">
            <div className="avatar">👩🏻‍💼</div>
            <span>Sarah Wilson</span>
          </div>

          <div className="video-box person-three">
            <div className="avatar">👨🏻‍🎓</div>
            <span>David Lee</span>
          </div>

          <div className="video-box person-four">
            <div className="avatar">👩🏻‍🎓</div>
            <span>Emma Rose</span>
          </div>
        </div>

        <div className="meeting-controls">
          <button>🎙️</button>
          <button>📹</button>
          <button>💬</button>
          <button className="end-call">☎</button>
        </div>
      </div>

      <div className="floating-card">
        <span>🟢</span>
        Connected
      </div>
    </div>
  </section>

  {/* Features */}
  <section className="features" id="features">
    <div className="section-heading">
      <span>OUR FEATURES</span>
      <h2>Everything you need to connect</h2>
      <p>Simple tools for better communication and teamwork.</p>
    </div>

    <div className="feature-grid">
      <div className="feature-card">
        <div className="feature-icon">🎥</div>
        <h3>Video Meetings</h3>
        <p>Enjoy smooth face-to-face video communication.</p>
      </div>

      <div className="feature-card">
        <div className="feature-icon">🎙️</div>
        <h3>Clear Audio</h3>
        <p>Communicate clearly with microphone controls.</p>
      </div>

      <div className="feature-card">
        <div className="feature-icon">💬</div>
        <h3>Live Chat</h3>
        <p>Share messages while attending your meetings.</p>
      </div>

      <div className="feature-card">
        <div className="feature-icon">🔗</div>
        <h3>Easy Joining</h3>
        <p>Join meetings using a simple meeting ID.</p>
      </div>
    </div>
  </section>

  {/* About */}
  <section className="about" id="about">
    <h2>
      Meet better with <span>VideoMeet.</span>
    </h2>
    <p>
      A simple video conferencing platform designed
      to bring people closer through technology.
    </p>
  </section>

  {/* Footer */}
  <footer>
    <div className="logo">
      ▶ Video<span>Meet</span>
    </div>
    <p>© 2026 VideoMeet. All rights reserved.</p>
  </footer>

  {/* Join Meeting Popup */}
  {showJoin && (
    <div className="modal-overlay">
      <div className="modal">
        <button
          className="close-btn"
          onClick={() => setShowJoin(false)}
        >
          ×
        </button>

        <h2>Join a Meeting</h2>
        <p>Enter your name and meeting ID to continue.</p>

        <input
          type="text"
          placeholder="Enter Your Name"
          value={username}
          onChange={(e) => setUsername(e.target.value)}
          maxLength={30}
        />

        <input
          type="text"
          placeholder="Enter Meeting ID"
          value={meetingId}
          onChange={(e) => setMeetingId(e.target.value)}
        />

        <button
          className="primary-btn full-btn"
          onClick={joinMeeting}
        >
          Join Now →
        </button>
      </div>
    </div>
  )}

  {/* Created Meeting Popup */}
  {createdId && (
    <div className="modal-overlay">
      <div className="modal">
        <button
          className="close-btn"
          onClick={() => setCreatedId("")}
        >
          ×
        </button>

        <div className="success-icon">✓</div>

        <h2>Meeting Created!</h2>
        <p>Enter your name before starting the meeting.</p>

        <input
          type="text"
          placeholder="Enter Your Name"
          value={username}
          onChange={(e) => setUsername(e.target.value)}
          maxLength={30}
        />

        <div className="meeting-id">
          {createdId}
        </div>

        <button
          className="primary-btn full-btn"
          onClick={copyMeetingLink}
        >
          {copied ? "✓ Link Copied!" : "🔗 Copy Meeting Link"}
        </button>

        <button
          className="secondary-btn full-btn"
          onClick={() => startMeeting(createdId)}
        >
          Start Meeting →
        </button>
      </div>
    </div>
  )}

</div>

);
}

export default App;