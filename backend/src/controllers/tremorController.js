/**
 * Tremor Data Controller
 * Handles incoming tremor feature data from ESP32
 */

import { TremorSession } from '../models/TremorSession.js';
import { saveTremorSession, getSessionsBySessionId, getAllSessions } from '../services/dataStorage.js';
import { classifyTremor } from '../services/tremorClassification.js';

/**
 * Receive and store tremor session data
 */
export async function receiveTremorData(req, res) {
  try {
    const session = new TremorSession(req.body);
    const validation = session.validate();
    
    if (!validation.valid) {
      return res.status(400).json({
        error: 'Validation failed',
        details: validation.errors
      });
    }

    // 🔹 Get all existing sessions for this patient
    const existingSessions = await getSessionsBySessionId(session.session_id);

    // 🔹 Get today's date (YYYY-MM-DD)
    const today = new Date().toISOString().split('T')[0];

    // 🔹 Extract unique days already recorded
    const uniqueDays = new Set(existingSessions.map(s => s.session_day));

    // ==============================
    // RULE 1: MAX 2 DAYS ONLY
    // ==============================
    if (uniqueDays.size >= 2 && !uniqueDays.has(session.session_day)) {
      return res.status(400).json({
        error: 'Two-day recording limit reached. Report can now be generated.'
      });
    }

    // ==============================
    // RULE 2: PREVENT SAME-DAY DUPLICATE (3 phases per day max)
    // ==============================
    const todaySessions = existingSessions.filter(s => {
      const sessionDate = new Date(s.timestamp).toISOString().split('T')[0];
      return sessionDate === today;
    });

    // Check if all 3 phases are already completed today
    const todayPhases = new Set(todaySessions.map(s => s.phase));
    if (todayPhases.size >= 3) {
      return res.status(400).json({
        error: 'Today\'s session (3 phases) already completed. Please return tomorrow.'
      });
    }

    // Check if this specific phase is already recorded today
    const existingPhaseToday = todaySessions.find(s => s.phase === session.phase);
    if (existingPhaseToday) {
      return res.status(400).json({
        error: `Phase ${session.phase} already recorded today. Please continue to next phase.`
      });
    }

    // ==============================
    // SAVE SESSION
    // ==============================
    await saveTremorSession(session.toJSON());

    // 🔹 Fetch updated sessions
    const allSessions = await getSessionsBySessionId(session.session_id);

    const classification = classifyTremor(allSessions);

    res.status(201).json({
      message: 'Tremor data received and stored',
      session_id: session.session_id,
      classification: classification,
      total_sessions: allSessions.length
    });

  } catch (error) {
    console.error('Error receiving tremor data:', error);
    res.status(500).json({
      error: 'Failed to process tremor data',
      message: error.message
    });
  }
}

/**
 * Get all sessions for a specific session_id
 */
export async function getSessions(req, res) {
  try {
    const { sessionId } = req.params;
    const sessions = await getSessionsBySessionId(sessionId);
    
    if (sessions.length === 0) {
      return res.status(404).json({
        error: 'No sessions found',
        session_id: sessionId
      });
    }
    
    // Perform classification
    const classification = classifyTremor(sessions);
    
    res.json({
      session_id: sessionId,
      sessions: sessions,
      classification: classification,
      total_sessions: sessions.length
    });
  } catch (error) {
    console.error('Error fetching sessions:', error);
    res.status(500).json({
      error: 'Failed to fetch sessions',
      message: error.message
    });
  }
}

/**
 * Get all sessions (for dashboard)
 */
export async function getAllSessionsData(req, res) {
  try {
    const sessions = await getAllSessions();
    
    // Group by session_id
    const grouped = {};
    sessions.forEach(session => {
      if (!grouped[session.session_id]) {
        grouped[session.session_id] = [];
      }
      grouped[session.session_id].push(session);
    });
    
    // Classify each group
    const results = Object.entries(grouped).map(([sessionId, sessionList]) => {
      const classification = classifyTremor(sessionList);
      return {
        session_id: sessionId,
        session_count: sessionList.length,
        classification: classification,
        latest_timestamp: sessionList[sessionList.length - 1].timestamp
      };
    });
    
    res.json({
      total_sessions: sessions.length,
      unique_patients: Object.keys(grouped).length,
      sessions: results
    });
  } catch (error) {
    console.error('Error fetching all sessions:', error);
    res.status(500).json({
      error: 'Failed to fetch sessions',
      message: error.message
    });
  }
}
