import React, { useState, useEffect } from 'react';
import { Dashboard } from './components/Dashboard';
import { EmailAnalyzer } from './components/EmailAnalyzer';
import { dashboardService } from './services/dashboard';

function App() {
  const [view, setView] = useState<'dashboard' | 'email-analyzer'>('dashboard');

  useEffect(() => {
    // Connect to dashboard WebSocket
    dashboardService.connect().catch(console.error);

    return () => {
      dashboardService.disconnect();
    };
  }, []);

  return (
    <div className="app">
      <nav className="app-nav">
        <div className="nav-brand">
          <span className="logo">🛡️</span>
          <span className="title">PhishGuard AI</span>
        </div>
        <div className="nav-links">
          <button
            className={view === 'dashboard' ? 'active' : ''}
            onClick={() => setView('dashboard')}
          >
            Dashboard
          </button>
          <button
            className={view === 'email-analyzer' ? 'active' : ''}
            onClick={() => setView('email-analyzer')}
          >
            Email Analyzer
          </button>
        </div>
      </nav>
      <main className="app-main">
        {view === 'dashboard' && <Dashboard />}
        {view === 'email-analyzer' && <EmailAnalyzer />}
      </main>
    </div>
  );
}

export default App;