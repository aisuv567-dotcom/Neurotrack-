/**
 * Data Storage Service
 * Handles storage of tremor sessions and questionnaire data
 * Supports both MongoDB and local file storage
 */

import fs from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';
import mongoose from 'mongoose';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Local storage paths
const DATA_DIR = path.join(__dirname, '../../data');
const SESSIONS_FILE = path.join(DATA_DIR, 'sessions.json');
const QUESTIONNAIRES_FILE = path.join(DATA_DIR, 'questionnaires.json');
const PATIENTS_FILE = path.join(DATA_DIR, 'patients.json');

// MongoDB schemas (if using MongoDB)
const TremorSessionSchema = new mongoose.Schema({
  session_id: { type: String, required: true },
  timestamp: { type: Date, required: true },
  phase: { type: String, enum: ['rest', 'postural', 'action'], required: true },
  dominant_frequency_hz: { type: Number, required: true },
  peak_amplitude: { type: Number, required: true },
  power_spectral_density: { type: Number, required: true },
  session_day: { type: Number},
  sampling_duration_sec: { type: Number, default: 30 }
}, { timestamps: true });

const QuestionnaireSchema = new mongoose.Schema({
  session_id: { type: String, required: true },
  // Demographics
  age: { type: Number },
  symptomDuration: { type: Number },
  medication: { type: Boolean },
  // Non-motor symptoms
  lossOfSmell: { type: Number },
  sleepDisorder: { type: Number },
  constipation: { type: Number },
  anxietyDepression: { type: Number },
  // Motor symptoms
  slownessOfMovement: { type: Number },
  muscleStiffness: { type: Number },
  balanceIssues: { type: Number },
  handwritingDifficulty: { type: Number }
}, { timestamps: true });

const PatientSchema = new mongoose.Schema({
  session_id: { type: String, required: true, unique: true },
  patient_name: { type: String, required: true },
  created_at: { type: Date, default: Date.now }
}, { timestamps: true });

let useMongoDB = false;
let TremorSessionModel, QuestionnaireModel, PatientModel;

/**
 * Initialize storage (MongoDB or local file)
 */
export async function initializeStorage() {
  if (process.env.MONGODB_URI && process.env.MONGODB_URI.trim() !== '') {
    try {
      await mongoose.connect(process.env.MONGODB_URI);
      useMongoDB = true;
      if (mongoose.models.TremorSession) {
        delete mongoose.models.TremorSession;
      }
      TremorSessionModel = mongoose.model('TremorSession', TremorSessionSchema);
      QuestionnaireModel = mongoose.model('Questionnaire', QuestionnaireSchema);
      PatientModel = mongoose.model('Patient', PatientSchema);
      console.log('✅ Connected to MongoDB');
    } catch (error) {
      console.warn('⚠️  MongoDB connection failed, using local file storage:', error.message);
      await initializeLocalStorage();
    }
  } else {
    await initializeLocalStorage();
  }
}

/**
 * Initialize local file storage
 */
async function initializeLocalStorage() {
  try {
    await fs.mkdir(DATA_DIR, { recursive: true });
    
    // Initialize empty files if they don't exist
    try {
      await fs.access(SESSIONS_FILE);
    } catch {
      await fs.writeFile(SESSIONS_FILE, JSON.stringify([], null, 2));
    }
    
    try {
      await fs.access(QUESTIONNAIRES_FILE);
    } catch {
      await fs.writeFile(QUESTIONNAIRES_FILE, JSON.stringify([], null, 2));
    }
    
    try {
      await fs.access(PATIENTS_FILE);
    } catch {
      await fs.writeFile(PATIENTS_FILE, JSON.stringify([], null, 2));
    }
    
    console.log('✅ Using local file storage');
  } catch (error) {
    console.error('❌ Failed to initialize local storage:', error);
    throw error;
  }
}

/**
 * Save tremor session
 */
/**
 * Save tremor session
 * - Allows only 1 session per day
 * - Allows maximum 4 sessions total
 * - Automatically assigns session_day (1–4)
 */
/**
 * Save tremor session
 * - Allows 3 phases per day (rest, postural, action)
 * - Allows maximum 2 different days
 * - Automatically assigns session_day (1 or 2)
 */
export async function saveTremorSession(sessionData) {

  const today = new Date().toISOString().split("T")[0];

  if (useMongoDB) {

    const existingSessions = await TremorSessionModel.find({
      session_id: sessionData.session_id
    }).sort({ timestamp: 1 });

    // Get sessions grouped by date
    const sessionsByDate = {};
    existingSessions.forEach(s => {
      const date = new Date(s.timestamp).toISOString().split("T")[0];
      if (!sessionsByDate[date]) {
        sessionsByDate[date] = [];
      }
      sessionsByDate[date].push(s);
    });

    const distinctDays = Object.keys(sessionsByDate);

    // Check how many phases recorded today
    const todaysSessions = sessionsByDate[today] || [];

    // 🚫 Block if already 3 phases today
    if (todaysSessions.length >= 3) {
      throw new Error("Today's session (3 phases) already completed. Please return tomorrow.");
    }

    // 🚫 Block if already 2 different days AND today is new
    if (distinctDays.length >= 2 && !sessionsByDate[today]) {
      throw new Error("2-day recording limit reached. Report can now be generated.");
    }

    // Determine session_day (1 or 2)
    let sessionDay;

    if (sessionsByDate[today]) {
      // Today already has sessions, use the same day number
      const existingDaySessions = existingSessions.filter(s => {
        const sessionDate = new Date(s.timestamp).toISOString().split("T")[0];
        return sessionDate === today;
      });
      if (existingDaySessions.length > 0) {
        sessionDay = existingDaySessions[0].session_day;
      } else {
        // This shouldn't happen, but fallback
        sessionDay = distinctDays.indexOf(today) + 1;
      }
    } else {
      // New day - assign day 1 or 2
      if (distinctDays.length === 0) {
        sessionDay = 1;
      } else {
        // Check if day 1 is complete (has 3 phases)
        const day1Sessions = existingSessions.filter(s => s.session_day === 1);
        const day1Phases = new Set(day1Sessions.map(s => s.phase));
        if (day1Phases.size >= 3) {
          sessionDay = 2;
        } else {
          sessionDay = 1;
        }
      }
    }

    sessionData.session_day = sessionDay;
    sessionData.timestamp = new Date();
    console.log("Saving session:", sessionData);
    const session = new TremorSessionModel(sessionData);
    return await session.save();

  } else {

    const sessions = JSON.parse(await fs.readFile(SESSIONS_FILE, 'utf-8'));

    const existingSessions = sessions
      .filter(s => s.session_id === sessionData.session_id)
      .sort((a, b) => new Date(a.timestamp) - new Date(b.timestamp));

    const sessionsByDate = {};
    existingSessions.forEach(s => {
      const date = new Date(s.timestamp).toISOString().split("T")[0];
      if (!sessionsByDate[date]) {
        sessionsByDate[date] = [];
      }
      sessionsByDate[date].push(s);
    });

    const distinctDays = Object.keys(sessionsByDate);
    const todaysSessions = sessionsByDate[today] || [];

    // 🚫 Block if already 3 phases today
    if (todaysSessions.length >= 3) {
      throw new Error("Today's session (3 phases) already completed. Please return tomorrow.");
    }

    // 🚫 Block if already 2 different days
    if (distinctDays.length >= 2 && !sessionsByDate[today]) {
      throw new Error("2-day recording limit reached. Report can now be generated.");
    }

    // Determine session_day (1 or 2)
    let sessionDay;

    if (sessionsByDate[today]) {
      // Today already has sessions, use the same day number
      const existingDaySessions = existingSessions.filter(s => {
        const sessionDate = new Date(s.timestamp).toISOString().split("T")[0];
        return sessionDate === today;
      });
      if (existingDaySessions.length > 0) {
        sessionDay = existingDaySessions[0].session_day;
      } else {
        // This shouldn't happen, but fallback
        sessionDay = distinctDays.indexOf(today) + 1;
      }
    } else {
      // New day - assign day 1 or 2
      if (distinctDays.length === 0) {
        sessionDay = 1;
      } else {
        // Check if day 1 is complete (has 3 phases)
        const day1Sessions = existingSessions.filter(s => s.session_day === 1);
        const day1Phases = new Set(day1Sessions.map(s => s.phase));
        if (day1Phases.size >= 3) {
          sessionDay = 2;
        } else {
          sessionDay = 1;
        }
      }
    }

    sessionData.session_day = sessionDay;
    sessionData.timestamp = new Date().toISOString();

    sessions.push(sessionData);
    await fs.writeFile(SESSIONS_FILE, JSON.stringify(sessions, null, 2));

    return sessionData;
  }
}

/**
 * Get all sessions for a session_id
 */
export async function getSessionsBySessionId(sessionId) {
  if (useMongoDB) {
    return await TremorSessionModel.find({ session_id: sessionId }).sort({ timestamp: 1 });
  } else {
    const sessions = JSON.parse(await fs.readFile(SESSIONS_FILE, 'utf-8'));
    return sessions.filter(s => s.session_id === sessionId);
  }
}

/**
 * Get all sessions
 */
export async function getAllSessions() {
  if (useMongoDB) {
    return await TremorSessionModel.find().sort({ timestamp: -1 });
  } else {
    const sessions = JSON.parse(await fs.readFile(SESSIONS_FILE, 'utf-8'));
    return sessions;
  }
}

/**
 * Save questionnaire data
 */
export async function saveQuestionnaire(questionnaireData) {
  if (useMongoDB) {
    const questionnaire = new QuestionnaireModel(questionnaireData);
    return await questionnaire.save();
  } else {
    const questionnaires = JSON.parse(await fs.readFile(QUESTIONNAIRES_FILE, 'utf-8'));
    questionnaires.push(questionnaireData);
    await fs.writeFile(QUESTIONNAIRES_FILE, JSON.stringify(questionnaires, null, 2));
    return questionnaireData;
  }
}

/**
 * Get questionnaire by session_id
 */
export async function getQuestionnaireBySessionId(sessionId) {
  if (useMongoDB) {
    return await QuestionnaireModel.findOne({ session_id: sessionId });
  } else {
    const questionnaires = JSON.parse(await fs.readFile(QUESTIONNAIRES_FILE, 'utf-8'));
    return questionnaires.find(q => q.session_id === sessionId) || null;
  }
}

/**
 * Get all questionnaires
 */
export async function getAllQuestionnaires() {
  if (useMongoDB) {
    return await QuestionnaireModel.find().sort({ createdAt: -1 });
  } else {
    const questionnaires = JSON.parse(await fs.readFile(QUESTIONNAIRES_FILE, 'utf-8'));
    return questionnaires;
  }
}

/**
 * Save patient information
 */
export async function savePatientInfo(sessionId, patientName) {
  if (useMongoDB) {
    const patient = await PatientModel.findOneAndUpdate(
      { session_id: sessionId },
      { session_id: sessionId, patient_name: patientName },
      { upsert: true, new: true }
    );
    return patient;
  } else {
    const patients = JSON.parse(await fs.readFile(PATIENTS_FILE, 'utf-8'));
    const existingIndex = patients.findIndex(p => p.session_id === sessionId);
    
    const patientData = {
      session_id: sessionId,
      patient_name: patientName,
      created_at: new Date().toISOString()
    };
    
    if (existingIndex >= 0) {
      patients[existingIndex] = patientData;
    } else {
      patients.push(patientData);
    }
    
    await fs.writeFile(PATIENTS_FILE, JSON.stringify(patients, null, 2));
    return patientData;
  }
}

/**
 * Get patient information by session ID
 */
export async function getPatientInfo(sessionId) {
  if (useMongoDB) {
    return await PatientModel.findOne({ session_id: sessionId });
  } else {
    const patients = JSON.parse(await fs.readFile(PATIENTS_FILE, 'utf-8'));
    return patients.find(p => p.session_id === sessionId) || null;
  }
}

/**
 * Get all patients
 */
export async function getAllPatients() {
  if (useMongoDB) {
    return await PatientModel.find().sort({ createdAt: -1 });
  } else {
    const patients = JSON.parse(await fs.readFile(PATIENTS_FILE, 'utf-8'));
    return patients;
  }
}
