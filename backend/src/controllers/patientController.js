/**
 * Patient Controller
 * Handles patient information management
 */

import { savePatientInfo, getPatientInfo, getAllPatients } from '../services/dataStorage.js';

/**
 * Save or update patient information
 */
export async function savePatient(req, res) {
  try {
    const { session_id, patient_name } = req.body;
    
    if (!session_id || !patient_name || patient_name.trim() === '') {
      return res.status(400).json({
        error: 'session_id and patient_name are required'
      });
    }
    
    const patient = await savePatientInfo(session_id, patient_name.trim());
    
    res.status(201).json({
      message: 'Patient information saved',
      patient: patient
    });
  } catch (error) {
    console.error('Error saving patient:', error);
    res.status(500).json({
      error: 'Failed to save patient information',
      message: error.message
    });
  }
}

/**
 * Get patient information by session ID
 */
export async function getPatient(req, res) {
  try {
    const { sessionId } = req.params;
    const patient = await getPatientInfo(sessionId);
    
    if (!patient) {
      return res.status(404).json({
        error: 'Patient not found',
        session_id: sessionId
      });
    }
    
    res.json(patient);
  } catch (error) {
    console.error('Error fetching patient:', error);
    res.status(500).json({
      error: 'Failed to fetch patient information',
      message: error.message
    });
  }
}

/**
 * Get all patients
 */
export async function getAllPatientsData(req, res) {
  try {
    const patients = await getAllPatients();
    res.json({
      total_patients: patients.length,
      patients: patients
    });
  } catch (error) {
    console.error('Error fetching all patients:', error);
    res.status(500).json({
      error: 'Failed to fetch patients',
      message: error.message
    });
  }
}
