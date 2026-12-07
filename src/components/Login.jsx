import { useState } from "react";

function Login({ onLogin }) {
  const [name, setName] = useState("");

  return (
    <div className="login-page">
      <div className="login-box">
        <h1>🎥 VideoMeet</h1>

        <p>Connect with people through video calls.</p>

        <input
          type="text"
          placeholder="Enter your name"
          value={name}
          onChange={(e) => setName(e.target.value)}
        />

        <button
          onClick={() => name.trim() && onLogin(name.trim())}
        >
          Continue
        </button>
      </div>
    </div>
  );
}

export default Login;