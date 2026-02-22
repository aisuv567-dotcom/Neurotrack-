/**
 * Patient Routes
 */

import express from 'express';
import { savePatient, getPatient, getAllPatientsData } from '../controllers/patientController.js';

const router = express.Router();

// Save or update patient information
router.post('/', savePatient);

// Get patient by session ID
router.get('/:sessionId', getPatient);

// Get all patients
router.get('/', getAllPatientsData);

export default router;
