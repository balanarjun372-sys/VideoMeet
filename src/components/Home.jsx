import { useState, useEffect, useRef } from "react";

function Home({ onJoin }) {
const [meetingId, setMeetingId] = useState("");
const joinedFromLink = useRef(false);

// Open meeting when someone uses a shared link
useEffect(() => {
const params = new URLSearchParams(window.location.search);
const sharedMeetingId = params.get("meeting");

if (sharedMeetingId && !joinedFromLink.current) {
  joinedFromLink.current = true;
  onJoin(sharedMeetingId);
}

}, [onJoin]);

const createMeeting = async () => {
const id = Math.random().toString(36).substring(2, 9);

const meetingLink =
  `${window.location.origin}${window.location.pathname}?meeting=${id}`;

try {
  await navigator.clipboard.writeText(meetingLink);
  alert("Meeting link copied successfully!");
} catch (error) {
  window.prompt("Copy your meeting link:", meetingLink);
}

onJoin(id);

};

const joinMeeting = () => {
if (meetingId.trim()) {
onJoin(meetingId.trim());
} else {
alert("Please enter Meeting ID");
}
};

return (
<div className="home-page">
<div className="hero">
<h1>Video Calling Made Easy</h1>

    <p>
      Connect with friends, classmates and colleagues
      from anywhere.
    </p>

    <div className="meeting-box">
      <button onClick={createMeeting}>
        + Create Meeting
      </button>

      <div className="join-section">
        <input
          type="text"
          placeholder="Enter Meeting ID"
          value={meetingId}
          onChange={(e) => setMeetingId(e.target.value)}
        />

        <button onClick={joinMeeting}>
          Join Meeting
        </button>
      </div>
    </div>
  </div>
</div>

);
}

export default Home;