import { useState } from "react";

function Home({ onJoin }) {
  const [meetingId, setMeetingId] = useState("");

  const createMeeting = () => {
    const id = Math.random().toString(36).substring(2, 9);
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