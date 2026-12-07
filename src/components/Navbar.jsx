function Navbar({ username }) {
  return (
    <nav className="navbar">
      <h2>🎥 VideoMeet</h2>

      <div className="nav-right">
        <span>Welcome, {username}</span>
      </div>
    </nav>
  );
}

export default Navbar;