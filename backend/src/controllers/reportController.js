/**
 * Report Controller
 * Generates combined 4-day PDF report
 */

import { getSessionsBySessionId } from '../services/dataStorage.js';
import { getQuestionnaireBySessionId } from '../services/dataStorage.js';
import { getPatientInfo } from '../services/dataStorage.js';
import { classifyTremor } from '../services/tremorClassification.js';
import { generatePDFReport } from '../utils/pdfGenerator.js';

/**
 * Generate PDF report for a session
 */
export async function generateReport(req, res) {
  try {
    const { sessionId } = req.params;

    // ===== Fetch all tremor sessions =====
    const sessions = await getSessionsBySessionId(sessionId);

    if (!sessions || sessions.length === 0) {
      return res.status(404).json({
        error: 'No sessions found for this session ID.',
        session_id: sessionId
      });
    }

    // ===== Restrict to 4 sessions only =====
// ==============================
// REQUIRE EXACTLY 2 UNIQUE DAYS
// ==============================
const uniqueDays = new Set(sessions.map(s => s.session_day));

if (uniqueDays.size < 2) {
  return res.status(400).json({
    error: 'Report can only be generated after 2 completed days.'
  });
}

// ==============================
// ENSURE EACH DAY HAS 3 PHASES
// ==============================
for (let day of uniqueDays) {
  const sessionsForDay = sessions.filter(s => s.session_day === day);

  const phases = new Set(sessionsForDay.map(s => s.phase));

  if (phases.size < 3) {
    return res.status(400).json({
      error: `Day ${day} does not have all 3 phases completed.`
    });
  }
}

    // ===== Get questionnaire (optional) =====
    const questionnaire = await getQuestionnaireBySessionId(sessionId);

    // ===== Get patient information =====
    const patient = await getPatientInfo(sessionId);

    // ===== Perform classification using ALL sessions =====
    let classification = classifyTremor(sessions);

    // (Optional future extension: adjust confidence here)

    // ===== Generate Combined PDF =====
    const pdfBuffer = await generatePDFReport({
      sessionId,
      sessions,
      questionnaire,
      classification,
      patientName: patient?.patient_name || 'Unknown Patient'
    });

    // ===== Set headers for download =====
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="tremor_report_${sessionId}.pdf"`
    );
    res.setHeader('Content-Length', pdfBuffer.length);

    res.send(pdfBuffer);

  } catch (error) {
    console.error('Error generating report:', error);

    res.status(500).json({
      error: 'Failed to generate report',
      message: error.message
    });
  }
}