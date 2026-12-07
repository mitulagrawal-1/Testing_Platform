export default function TesterDashboard({ user }) {
  return (
    <main className="dash">
      <h2>Welcome, {user.name}</h2>
      <p className="muted">Tester dashboard: your assigned tests and results.</p>

      <div className="stats">
        <div className="card stat"><b>0</b><span>Assigned</span></div>
        <div className="card stat"><b>0</b><span>Completed</span></div>
        <div className="card stat"><b>–</b><span>Average score</span></div>
      </div>

      <section className="card">
        <h3>My tests</h3>
        <p className="muted">No tests assigned yet. Your Testing Manager will assign tests to you.</p>
      </section>
    </main>
  )
}
