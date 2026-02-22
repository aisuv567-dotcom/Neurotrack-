/**
 * API Service
 * Handles all backend API calls
 */

import axios from 'axios';

const API_BASE_URL = process.env.REACT_APP_API_URL || 'http://localhost:3001/api';

const api = axios.create({
  baseURL: API_BASE_URL,
  headers: {
    'Content-Type': 'application/json'
  }
});

/**
 * Tremor Data API
 */
export const tremorAPI = {
  // Submit tremor data from ESP32
  submitTremorData: (data) => api.post('/tremor', data),
  
  // Get all sessions for a session_id
  getSessions: (sessionId) => api.get(`/tremor/${sessionId}`),
  
  // Get all sessions (dashboard)
  getAllSessions: () => api.get('/tremor')
};

/**
 * Questionnaire API
 */
export const questionnaireAPI = {
  // Submit questionnaire
  submitQuestionnaire: (data) => api.post('/questionnaire', data),
  
  // Get questionnaire for a session
  getQuestionnaire: (sessionId) => api.get(`/questionnaire/${sessionId}`)
};

/**
 * Report API
 */
export const reportAPI = {
  // Generate and download PDF report
  generateReport: (sessionId) => 
    api.get(`/report/${sessionId}`, { responseType: 'blob' })
};

/**
 * Patient API
 */
export const patientAPI = {
  // Save or update patient information
  savePatient: (data) => api.post('/patient', data),
  
  // Get patient by session ID
  getPatient: (sessionId) => api.get(`/patient/${sessionId}`),
  
  // Get all patients
  getAllPatients: () => api.get('/patient')
};

export default api;
