import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { tremorAPI, patientAPI } from '../services/api';
import './Dashboard.css';

function Dashboard() {
  const [sessions, setSessions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    loadSessions();
  }, []);

  const loadSessions = async () => {
    try {
      setLoading(true);
      const response = await tremorAPI.getAllSessions();
      const sessionsData = response.data.sessions || [];
      
      // For each session, check if Day 1 is completed and Day 2 is available
      const sessionsWithStatus = await Promise.all(
        sessionsData.map(async (session) => {
          try {
            const sessionResponse = await tremorAPI.getSessions(session.session_id);
            const sessionSessions = sessionResponse.data.sessions || [];
            
            // Get patient name
            let patientName = null;
            try {
              const patientResponse = await patientAPI.getPatient(session.session_id);
              patientName = patientResponse.data?.patient_name || null;
            } catch (err) {
              // Patient name not found, that's okay
            }
            
            // Check Day 1 completion status
            const day1Sessions = sessionSessions.filter(s => s.session_day === 1);
            const day1Phases = new Set(day1Sessions.map(s => s.phase));
            const day1Complete = day1Phases.size >= 3;
            
            // Check if Day 2 is available (Day 1 completed on previous day)
            const today = new Date().toISOString().split('T')[0];
            const day1CompletionDate = day1Complete && day1Sessions.length > 0
              ? new Date(Math.max(...day1Sessions.map(s => new Date(s.timestamp)))).toISOString().split('T')[0]
              : null;
            
            const day2Available = day1Complete && day1CompletionDate !== today;
            
            // Check if Day 2 is already completed
            const day2Sessions = sessionSessions.filter(s => s.session_day === 2);
            const day2Phases = new Set(day2Sessions.map(s => s.phase));
            const day2Complete = day2Phases.size >= 3;
            
            return {
              ...session,
              patientName,
              day1Complete,
              day2Available,
              day2Complete
            };
          } catch (err) {
            return {
              ...session,
              patientName: null,
              day1Complete: false,
              day2Available: false,
              day2Complete: false
            };
          }
        })
      );
      
      setSessions(sessionsWithStatus);
      setError(null);
    } catch (err) {
      setError('Failed to load sessions');
      console.error('Error loading sessions:', err);
    } finally {
      setLoading(false);
    }
  };

  const getConfidenceClass = (confidence) => {
    if (confidence === 'High') return 'confidence-high';
    if (confidence === 'Medium') return 'confidence-medium';
    return 'confidence-low';
  };

  if (loading) {
    return <div className="loading">Loading dashboard...</div>;
  }

  return (
    <div className="dashboard">
      <div className="page-header">
        <h1 className="page-title">Session Overview Dashboard</h1>
        <p className="page-subtitle">View all tremor screening sessions</p>
      </div>

      {error && <div className="error">{error}</div>}

      <div className="stats-grid">
        <div className="stat-card">
          <div className="stat-value">{sessions.length}</div>
          <div className="stat-label">Total Sessions</div>
        </div>
        <div className="stat-card">
          <div className="stat-value">
            {new Set(sessions.map(s => s.session_id)).size}
          </div>
          <div className="stat-label">Unique Patients</div>
        </div>
      </div>

      <div className="card">
        <h2>Recent Sessions</h2>
        {sessions.length === 0 ? (
          <p style={{ color: '#666', textAlign: 'center', padding: '40px' }}>
            No sessions found. Start by connecting to ESP32 device for guided measurement.
          </p>
        ) : (
          <div className="session-list">
            {sessions.map((session) => (
              <div key={session.session_id} className="session-item">
                <div className="session-info">
                  <div className="session-id">
                    {session.patientName ? (
                      <><strong>Patient: {session.patientName}</strong> • Session: {session.session_id}</>
                    ) : (
                      <>Session: {session.session_id}</>
                    )}
                  </div>
                  <div className="session-meta">
                    {session.session_count} measurement(s) • 
                    Classification: {session.classification?.type || 'Pending'} • 
                    Confidence: <span className={getConfidenceClass(session.classification?.confidence)}>
                      {session.classification?.confidence || 'N/A'}
                    </span>
                  </div>
                </div>
                <div className="session-actions">
                  {session.day1Complete && session.day2Available && !session.day2Complete && (
                    <Link 
                      to={`/guided-measurement?sessionId=${session.session_id}`}
                      className="btn btn-primary"
                      style={{ backgroundColor: '#2196f3' }}
                    >
                      Continue Day 2 Recording
                    </Link>
                  )}
                  <Link 
                    to={`/analysis/${session.session_id}`}
                    className="btn btn-primary"
                  >
                    View Analysis
                  </Link>
                  <Link 
                    to={`/questionnaire/${session.session_id}`}
                    className="btn btn-secondary"
                  >
                    Questionnaire
                  </Link>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export default Dashboard;
