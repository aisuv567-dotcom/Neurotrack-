import React, { useState, useEffect } from 'react';
import { useParams, Link } from 'react-router-dom';
import { tremorAPI, questionnaireAPI } from '../services/api';
import FrequencyChart from '../components/charts/FrequencyChart';
import AmplitudeChart from '../components/charts/AmplitudeChart';
import QuestionnaireChart from '../components/charts/QuestionnaireChart';
import ClassificationSummary from '../components/ClassificationSummary';
import './Analysis.css';

function Analysis() {
  const { sessionId } = useParams();
  const [sessions, setSessions] = useState([]);
  const [questionnaire, setQuestionnaire] = useState(null);
  const [classification, setClassification] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);


  useEffect(() => {
    const loadData = async () => {
      try {
        setLoading(true);
  
        const sessionsResponse = await tremorAPI.getSessions(sessionId);
        const sessionData = sessionsResponse.data.sessions || [];
  
        setSessions(sessionData);
        setClassification(sessionsResponse.data.classification);
  
        try {
          const questionnaireResponse = await questionnaireAPI.getQuestionnaire(sessionId);
          setQuestionnaire(questionnaireResponse.data);
        } catch {}
  
        setError(null);
      } catch (err) {
        setError('Failed to load analysis data');
      } finally {
        setLoading(false);
      }
    };
  
    loadData();
  }, [sessionId]);
  const getConfidenceClass = (confidence) => {
    if (confidence === 'High') return 'confidence-high';
    if (confidence === 'Medium') return 'confidence-medium';
    return 'confidence-low';
  };

  if (loading) return <div className="loading">Loading analysis...</div>;
  if (error) return <div className="error">{error}</div>;

  if (sessions.length === 0) {
    return (
      <div className="card">
        <p>No sessions found for this session ID.</p>
        <Link to="/guided-measurement" className="btn btn-primary">
          Start Measurement
        </Link>
      </div>
    );
  }

  // ===============================
  // DETERMINE UNIQUE DAYS AND CHECK COMPLETION
  // ===============================
  const uniqueDays = new Set(sessions.map(s => s.session_day));
  
  // Check if both days have all 3 phases completed
  let twoDaysCompleted = false;
  if (uniqueDays.size >= 2) {
    const day1Sessions = sessions.filter(s => s.session_day === 1);
    const day2Sessions = sessions.filter(s => s.session_day === 2);
    const day1Phases = new Set(day1Sessions.map(s => s.phase));
    const day2Phases = new Set(day2Sessions.map(s => s.phase));
    
    // Both days must have all 3 phases
    twoDaysCompleted = day1Phases.size >= 3 && day2Phases.size >= 3;
  }

  // ===============================
  // DAY 1 COMPLETED ONLY
  // ===============================
  if (!twoDaysCompleted) {
    return (
      <div className="analysis">
        <div className="page-header">
          <h1 className="page-title">Day 1 Completed ✅</h1>
          <p className="page-subtitle">Session ID: {sessionId}</p>
        </div>

        <div className="card" style={{ textAlign: "center", backgroundColor: '#e8f5e9', border: '2px solid #4caf50' }}>
          <h2 style={{ color: '#2e7d32' }}>✅ Today's readings have been noted. See you tomorrow!</h2>
          <p style={{ marginTop: '12px', fontSize: '16px' }}>You have completed all 3 phases for Day 1.</p>
          <p style={{ marginTop: '8px', fontSize: '16px' }}>Please return tomorrow to complete Day 2 recording.</p>
        </div>
      </div>
    );
  }

  // ===============================
  // 2 DAYS COMPLETED → SHOW ANALYSIS
  // ===============================
  return (
    <div className="analysis">
      <div className="page-header">
        <h1 className="page-title">2-Day Combined Analysis</h1>
        <p className="page-subtitle">Session ID: {sessionId}</p>
      </div>

      {/* Classification Summary */}
      {classification && (
        <ClassificationSummary
          classification={classification}
          getConfidenceClass={getConfidenceClass}
        />
      )}

      {/* Frequency Trend Chart (2-Day) */}
      <div className="chart-container">
        <h3 className="chart-title">Average Frequency Trend Over 2 Days</h3>
        <FrequencyChart sessions={sessions} />
      </div>

      {/* Amplitude Chart ONLY if tremor detected (frequency > 3 Hz AND amplitude above noise floor) */}
      {(() => {
        const tremorDetected = classification?.metrics?.averageFrequency > 3;
        const maxAmplitude = Math.max(...sessions.map(s => s.peak_amplitude));
        const noiseFloor = 0.001; // Same threshold as PDF generator
        const hasSignificantAmplitude = maxAmplitude > noiseFloor;
        
        return tremorDetected && hasSignificantAmplitude ? (
          <div className="chart-container">
            <h3 className="chart-title">Amplitude Comparison: 3 Phases Over 2 Days</h3>
            <AmplitudeChart sessions={sessions} />
          </div>
        ) : null;
      })()}

      {/* Questionnaire */}
      {questionnaire && (
        <div className="chart-container">
          <h3 className="chart-title">Questionnaire Score Breakdown</h3>
          <QuestionnaireChart questionnaire={questionnaire} />
        </div>
      )}

      {/* Actions */}
      <div className="card">
        <div style={{ display: 'flex', gap: '12px', justifyContent: 'center', flexDirection: 'column', alignItems: 'center' }}>
          {!questionnaire && (
            <>
              <p style={{ marginBottom: '12px', color: '#666', textAlign: 'center' }}>
                Please complete the questionnaire before generating the report.
              </p>
              <Link
                to={`/questionnaire/${sessionId}`}
                className="btn btn-primary"
              >
                Complete Questionnaire
              </Link>
            </>
          )}

          {twoDaysCompleted && questionnaire && (
            <Link
              to={`/report/${sessionId}`}
              className="btn btn-secondary"
            >
              Generate 2-Day PDF Report
            </Link>
          )}
        </div>
      </div>
    </div>
  );
}

export default Analysis;