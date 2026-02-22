import React, { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { tremorAPI, patientAPI } from '../services/api';
import './GuidedMeasurement.css';

// BLE Service and Characteristic UUIDs
const BLE_SERVICE_UUID = '12345678-1234-1234-1234-1234567890ab';
const CONTROL_CHARACTERISTIC_UUID = '12345678-1234-1234-1234-1234567890ac';
const DATA_CHARACTERISTIC_UUID = '12345678-1234-1234-1234-1234567890ad';

const PHASES = [
  { id: 'rest', label: 'Rest Phase', instructions: 'Please rest your hand comfortably on a surface.' },
  { id: 'postural', label: 'Postural Phase', instructions: 'Please hold your arm outstretched horizontally.' },
  { id: 'action', label: 'Action Phase', instructions: 'Please perform a finger-to-nose movement repeatedly.' }
];

function GuidedMeasurement() {
  const navigate = useNavigate();
  
  // Session state
  const [sessionId, setSessionId] = useState(null);
  const [sessionDay, setSessionDay] = useState(1);
  const [sessionIdInput, setSessionIdInput] = useState('');
  const [isLoadingSession, setIsLoadingSession] = useState(false);
  const [existingSessions, setExistingSessions] = useState([]);
  const [day1Completed, setDay1Completed] = useState(false);
  const [isDayLocked, setIsDayLocked] = useState(false);
  const [showDay1CompleteMessage, setShowDay1CompleteMessage] = useState(false);
  
  // Patient state
  const [patientName, setPatientName] = useState('');
  const [showPatientNameInput, setShowPatientNameInput] = useState(false);
  const [patientNameInput, setPatientNameInput] = useState('');
  
  // BLE state
  const [device, setDevice] = useState(null);
  const [controlCharacteristic, setControlCharacteristic] = useState(null);
  const [dataCharacteristic, setDataCharacteristic] = useState(null);
  const [isConnected, setIsConnected] = useState(false);
  const [connectionStatus, setConnectionStatus] = useState('');
  
  // Measurement state
  const [currentPhaseIndex, setCurrentPhaseIndex] = useState(0);
  const [phaseStatus, setPhaseStatus] = useState('idle'); // idle, countdown, recording, completed, error
  const [countdown, setCountdown] = useState(5);
  const [recordingTime, setRecordingTime] = useState(30);
  const [completedPhases, setCompletedPhases] = useState([]);
  const [statusMessage, setStatusMessage] = useState('');
  const [error, setError] = useState(null);
  
  // Update ref when phaseStatus changes
  useEffect(() => {
    phaseStatusRef.current = phaseStatus;
  }, [phaseStatus]);
  
  // Refs for timers and status
  const countdownTimerRef = useRef(null);
  const recordingTimerRef = useRef(null);
  const phaseTimeoutRef = useRef(null);
  const phaseStatusRef = useRef('idle');

  // Check for sessionId in URL query params on mount
  useEffect(() => {
    const urlParams = new URLSearchParams(window.location.search);
    const urlSessionId = urlParams.get('sessionId');
    
    if (urlSessionId && !sessionId) {
      setSessionId(urlSessionId);
      setSessionIdInput(urlSessionId);
    } else if (!sessionId) {
      // Generate new session ID if none exists
      generateSessionId();
    }
  }, []);
  
  // Check session status when sessionId changes
  useEffect(() => {
    if (sessionId) {
      checkSessionStatus();
      loadPatientName();
    }
  }, [sessionId]);
  
  // Load patient name for existing session
  const loadPatientName = async () => {
    if (!sessionId) return;
    try {
      const response = await patientAPI.getPatient(sessionId);
      if (response.data && response.data.patient_name) {
        setPatientName(response.data.patient_name);
      }
    } catch (err) {
      // Patient name not set yet, that's okay
      console.log('No patient name found for this session');
    }
  };
  
  // Save patient name
  const savePatientName = async () => {
    if (!patientNameInput.trim() || !sessionId) {
      setError('Please enter a patient name');
      return;
    }
    
    try {
      await patientAPI.savePatient({
        session_id: sessionId,
        patient_name: patientNameInput.trim()
      });
      setPatientName(patientNameInput.trim());
      setShowPatientNameInput(false);
      setPatientNameInput('');
    } catch (err) {
      setError('Failed to save patient name: ' + (err.response?.data?.error || err.message));
    }
  };

  // Check session status periodically to detect date changes
  useEffect(() => {
    const interval = setInterval(() => {
      if (sessionId && isDayLocked) {
        checkSessionStatus();
      }
    }, 60000); // Check every minute
    
    return () => clearInterval(interval);
  }, [sessionId, isDayLocked]);

  // Cleanup timers on unmount
  useEffect(() => {
    return () => {
      if (countdownTimerRef.current) clearInterval(countdownTimerRef.current);
      if (recordingTimerRef.current) clearInterval(recordingTimerRef.current);
      if (phaseTimeoutRef.current) clearTimeout(phaseTimeoutRef.current);
      disconnectDevice();
    };
  }, []);

  const generateSessionId = () => {
    const uuid = 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function(c) {
      const r = Math.random() * 16 | 0;
      const v = c === 'x' ? r : (r & 0x3 | 0x8);
      return v.toString(16);
    });
    setSessionId(uuid);
  };

  /**
   * Check session status and determine if Day 1 is completed or if day is locked
   */
  const checkSessionStatus = async () => {
    if (!sessionId) return;
    
    try {
      const response = await tremorAPI.getSessions(sessionId);
      const sessions = response.data.sessions || [];
      setExistingSessions(sessions);
      
      if (sessions.length === 0) {
        // New session, Day 1
        setSessionDay(1);
        setDay1Completed(false);
        setIsDayLocked(false);
        setShowDay1CompleteMessage(false);
        return;
      }
      
      // Group sessions by day
      const uniqueDays = new Set(sessions.map(s => s.session_day));
      const today = new Date().toISOString().split('T')[0];
      
      // Check if Day 1 is completed (3 phases on day 1)
      const day1Sessions = sessions.filter(s => s.session_day === 1);
      const day1Phases = new Set(day1Sessions.map(s => s.phase));
      const day1Complete = day1Phases.size >= 3;
      
      // Check if there's a session recorded today
      const todaySessions = sessions.filter(s => {
        const sessionDate = new Date(s.timestamp).toISOString().split('T')[0];
        return sessionDate === today;
      });
      
      // Check if Day 1 was completed today
      const day1CompletedToday = day1Complete && day1Sessions.some(s => {
        const sessionDate = new Date(s.timestamp).toISOString().split('T')[0];
        return sessionDate === today;
      });
      
      // Get the date when Day 1 was completed
      const day1CompletionDate = day1Complete && day1Sessions.length > 0 
        ? new Date(Math.max(...day1Sessions.map(s => new Date(s.timestamp)))).toISOString().split('T')[0]
        : null;
      
      // Determine actual session day based on data
      let actualSessionDay = 1;
      if (day1Complete && uniqueDays.size === 1) {
        // Day 1 completed, but Day 2 not started - user should see Day 2 option
        setDay1Completed(true);
        actualSessionDay = 2; // For display purposes, show Day 2
        
        // Check if Day 1 was completed today (same day)
        if (day1CompletionDate === today) {
          // Locked out for today - must wait until tomorrow
          setIsDayLocked(true);
          setShowDay1CompleteMessage(true);
          // But we're still technically on Day 1 until tomorrow
          actualSessionDay = 1; // Keep showing Day 1 until next day
        } else {
          // Day 1 was completed on a previous day - can proceed with Day 2
          setIsDayLocked(false);
          setShowDay1CompleteMessage(false);
          actualSessionDay = 2;
          // Reset phase index for Day 2 if not already started
          const day2Sessions = sessions.filter(s => s.session_day === 2);
          if (day2Sessions.length === 0) {
            setCurrentPhaseIndex(0);
          }
        }
      } else if (uniqueDays.size >= 2) {
        // Both days completed
        setDay1Completed(true);
        setIsDayLocked(true);
        setShowDay1CompleteMessage(false);
        actualSessionDay = 2;
      } else {
        // Day 1 in progress
        setDay1Completed(false);
        setIsDayLocked(false);
        setShowDay1CompleteMessage(false);
        actualSessionDay = 1;
      }
      
      // Only update sessionDay if it's different to avoid unnecessary re-renders
      if (sessionDay !== actualSessionDay) {
        setSessionDay(actualSessionDay);
      }
      
      // Update completed phases for the day we're actually working on
      // If Day 1 is complete and locked, show Day 1 phases
      // If Day 1 is complete and unlocked, show Day 2 phases (or empty if not started)
      let phasesToShow = [];
      if (day1Complete && uniqueDays.size === 1 && day1CompletionDate === today) {
        // Day 1 completed today - show Day 1 phases
        phasesToShow = day1Sessions.map(s => s.phase);
      } else if (day1Complete && uniqueDays.size === 1 && day1CompletionDate !== today) {
        // Day 1 completed on previous day - show Day 2 phases
        const day2Sessions = sessions.filter(s => s.session_day === 2);
        phasesToShow = day2Sessions.map(s => s.phase);
      } else if (uniqueDays.size >= 2) {
        // Both days completed - show Day 2 phases
        const day2Sessions = sessions.filter(s => s.session_day === 2);
        phasesToShow = day2Sessions.map(s => s.phase);
      } else {
        // Day 1 in progress - show Day 1 phases
        phasesToShow = day1Sessions.map(s => s.phase);
      }
      
      setCompletedPhases(phasesToShow);
      
      // Update current phase index based on completed phases
      if (phasesToShow.length > 0 && phasesToShow.length < 3) {
        // Find the next phase to record
        const nextPhaseIndex = PHASES.findIndex(p => !phasesToShow.includes(p.id));
        if (nextPhaseIndex >= 0 && nextPhaseIndex !== currentPhaseIndex) {
          setCurrentPhaseIndex(nextPhaseIndex);
        }
      }
      
    } catch (err) {
      console.error('Error checking session status:', err);
      // If session doesn't exist, treat as new
      setSessionDay(1);
      setDay1Completed(false);
      setIsDayLocked(false);
    }
  };

  /**
   * Load existing session by ID
   */
  const loadSession = async () => {
    if (!sessionIdInput.trim()) {
      setError('Please enter a session ID');
      return;
    }
    
    setIsLoadingSession(true);
    setError(null);
    
    try {
      const response = await tremorAPI.getSessions(sessionIdInput.trim());
      setSessionId(sessionIdInput.trim());
      await checkSessionStatus();
    } catch (err) {
      if (err.response?.status === 404) {
        // Session doesn't exist, create new one
        setSessionId(sessionIdInput.trim());
        setSessionDay(1);
        setDay1Completed(false);
        setIsDayLocked(false);
      } else {
        setError('Failed to load session: ' + (err.response?.data?.error || err.message));
      }
    } finally {
      setIsLoadingSession(false);
    }
  };

  /**
   * Connect to ESP32 via Web Bluetooth API
   */
  const connectToDevice = async () => {
    try {
      setError(null);
      setConnectionStatus('Scanning for ESP32 device...');

      // Check if Web Bluetooth is available
      if (!navigator.bluetooth) {
        throw new Error('Web Bluetooth API is not supported in this browser. Please use Chrome, Edge, or Opera.');
      }

      // Request device with service UUID
      const bluetoothDevice = await navigator.bluetooth.requestDevice({
        filters: [{ services: [BLE_SERVICE_UUID] }],
        optionalServices: [BLE_SERVICE_UUID]
      });

      setDevice(bluetoothDevice);
      setConnectionStatus('Connecting to device...');

      // Handle device disconnection
      bluetoothDevice.addEventListener('gattserverdisconnected', () => {
        setIsConnected(false);
        setConnectionStatus('Device disconnected');
        setControlCharacteristic(null);
        setDataCharacteristic(null);
      });

      // Connect to GATT server
      const server = await bluetoothDevice.gatt.connect();
      setConnectionStatus('Discovering services...');

      // Get service
      const service = await server.getPrimaryService(BLE_SERVICE_UUID);
      setConnectionStatus('Discovering characteristics...');

      // Get control characteristic (write)
      const controlChar = await service.getCharacteristic(CONTROL_CHARACTERISTIC_UUID);
      setControlCharacteristic(controlChar);

      // Get data characteristic (notify)
      const dataChar = await service.getCharacteristic(DATA_CHARACTERISTIC_UUID);
      
      // Enable notifications
      await dataChar.startNotifications();
      
      // Listen for data
      dataChar.addEventListener('characteristicvaluechanged', onDeviceDataReceived);
      setDataCharacteristic(dataChar);

      setIsConnected(true);
      setConnectionStatus('Connected successfully');
      
      return true;
    } catch (err) {
      console.error('BLE connection error:', err);
      if (err.name === 'NotFoundError') {
        setError('ESP32 device not found. Please ensure the device is powered on and advertising.');
      } else if (err.name === 'SecurityError') {
        setError('Bluetooth permission denied. Please allow Bluetooth access.');
      } else if (err.name === 'NetworkError') {
        setError('Connection failed. Please try again.');
      } else {
        setError(err.message || 'Failed to connect to device');
      }
      setConnectionStatus('');
      setIsConnected(false);
      return false;
    }
  };

  /**
   * Disconnect from device
   */
  const disconnectDevice = async () => {
    try {
      if (dataCharacteristic) {
        await dataCharacteristic.stopNotifications();
      }
      if (device && device.gatt.connected) {
        await device.gatt.disconnect();
      }
      setIsConnected(false);
      setControlCharacteristic(null);
      setDataCharacteristic(null);
      setConnectionStatus('Disconnected');
    } catch (err) {
      console.error('Disconnect error:', err);
    }
  };

  /**
   * Send phase command to ESP32
   */
  const sendPhaseCommand = async (phase) => {
    if (!controlCharacteristic) {
      throw new Error('Not connected to device');
    }

    const command = {
      command: 'START',
      phase: phase,
      delay_sec: 5,
      duration_sec: 30
    };

    try {
      const encoder = new TextEncoder();
      const commandString = JSON.stringify(command);
      const commandBuffer = encoder.encode(commandString);
      
      await controlCharacteristic.writeValue(commandBuffer);
      console.log('Command sent:', command);
      return true;
    } catch (err) {
      console.error('Error sending command:', err);
      throw err;
    }
  };

  /**
   * Handle data received from ESP32
   */
  const onDeviceDataReceived = async (event) => {
    try {
      const value = event.target.value;
      const decoder = new TextDecoder();
      const dataString = decoder.decode(value);
      const data = JSON.parse(dataString);

      console.log('Data received from ESP32:', data);

      // Validate received data structure
      if (!data.phase || typeof data.dominant_frequency_hz !== 'number' || 
          typeof data.peak_amplitude !== 'number' || typeof data.power_spectral_density !== 'number') {
        throw new Error('Invalid data format received from device');
      }

      // Verify we're expecting data for this phase
      const expectedPhase = PHASES[currentPhaseIndex];
      if (data.phase !== expectedPhase.id) {
        console.warn(`Received data for phase ${data.phase}, but expected ${expectedPhase.id}`);
      }

      // Submit to backend
      await submitPhaseData(data);
      
      // Refresh session status to get updated session_day from backend
      await checkSessionStatus();
      
      // Clear timeout if data received
      if (phaseTimeoutRef.current) {
        clearTimeout(phaseTimeoutRef.current);
        phaseTimeoutRef.current = null;
      }

      // Stop recording timer
      if (recordingTimerRef.current) {
        clearInterval(recordingTimerRef.current);
        recordingTimerRef.current = null;
      }

      // Mark phase as completed - use functional update to ensure we get latest state
      setCompletedPhases(prev => {
        const updated = [...prev];
        if (!updated.includes(data.phase)) {
          updated.push(data.phase);
        }
        return updated;
      });
      
      setPhaseStatus('completed');
      setStatusMessage(`${PHASES.find(p => p.id === data.phase)?.label || data.phase} data stored successfully`);
      
      // Refresh session status to get updated completed phases
      await checkSessionStatus();
      
      // Auto-advance to next phase after short delay
      setTimeout(async () => {
        const receivedPhaseIndex = PHASES.findIndex(p => p.id === data.phase);
        if (receivedPhaseIndex < PHASES.length - 1) {
          // Move to next phase
          setCurrentPhaseIndex(receivedPhaseIndex + 1);
          setPhaseStatus('idle');
          setCountdown(5);
          setRecordingTime(30);
          setStatusMessage('');
          setError(null);
        } else {
          // All phases for current day completed
          handleAllPhasesComplete();
        }
      }, 2000);

    } catch (err) {
      console.error('Error processing device data:', err);
      setError('Failed to process device data: ' + err.message);
      setPhaseStatus('error');
    }
  };

  /**
   * Submit phase data to backend API
   * Note: Backend will determine the correct session_day based on dates
   */
  const submitPhaseData = async (phaseData) => {
    const payload = {
      session_id: sessionId,
      timestamp: new Date().toISOString(),
      phase: phaseData.phase,
      dominant_frequency_hz: phaseData.dominant_frequency_hz,
      peak_amplitude: phaseData.peak_amplitude,
      power_spectral_density: phaseData.power_spectral_density,
      session_day: sessionDay, // Backend will validate and correct based on dates
      sampling_duration_sec: 30
    };

    try {
      const response = await tremorAPI.submitTremorData(payload);
      console.log('Data submitted successfully:', response.data);
      return response.data;
    } catch (err) {
      console.error('Error submitting data:', err);
      throw new Error(err.response?.data?.error || 'Failed to submit data to server');
    }
  };

  /**
   * Start measurement for current phase
   */
  const startMeasurement = async () => {
    if (!isConnected) {
      setError('Please connect to device first');
      return;
    }

    if (isDayLocked) {
      setError('Today\'s readings have been completed. Please return tomorrow to continue.');
      return;
    }

    const currentPhase = PHASES[currentPhaseIndex];
    
    // Check if this phase is already completed for current day
    const currentDaySessions = existingSessions.filter(s => s.session_day === sessionDay);
    const currentDayPhases = new Set(currentDaySessions.map(s => s.phase));
    if (currentDayPhases.has(currentPhase.id)) {
      setError(`Phase ${currentPhase.label} already completed for Day ${sessionDay}. Please continue to next phase.`);
      return;
    }
    
    try {
      setError(null);
      setPhaseStatus('countdown');
      setStatusMessage(`Starting ${currentPhase.label}...`);
      setCountdown(5);

      // Send command to ESP32
      await sendPhaseCommand(currentPhase.id);

      // Start countdown with proper cleanup
      let countdownValue = 5;
      setCountdown(countdownValue);
      
      countdownTimerRef.current = setInterval(() => {
        countdownValue -= 1;
        setCountdown(countdownValue);
        
        if (countdownValue <= 0) {
          clearInterval(countdownTimerRef.current);
          countdownTimerRef.current = null;
          startRecording();
        }
      }, 1000);

    } catch (err) {
      console.error('Error starting measurement:', err);
      setError('Failed to start measurement: ' + err.message);
      setPhaseStatus('error');
      if (countdownTimerRef.current) {
        clearInterval(countdownTimerRef.current);
      }
    }
  };

  /**
   * Start recording phase
   */
  const startRecording = () => {
    setPhaseStatus('recording');
    setStatusMessage('Recording in progress...');
    
    // Recording timer with proper state management
    let recordingValue = 30;
    setRecordingTime(recordingValue);

    recordingTimerRef.current = setInterval(() => {
      recordingValue -= 1;
      setRecordingTime(recordingValue);
      
      if (recordingValue <= 0) {
        clearInterval(recordingTimerRef.current);
        recordingTimerRef.current = null;
        // ESP32 should send data automatically, but set timeout as fallback
        phaseTimeoutRef.current = setTimeout(() => {
          if (phaseStatusRef.current === 'recording') {
            setError('No data received from device. Please try again.');
            setPhaseStatus('error');
            if (recordingTimerRef.current) {
              clearInterval(recordingTimerRef.current);
              recordingTimerRef.current = null;
            }
          }
        }, 4500);
      }
    }, 1000);
  };

  /**
   * Move to next phase (called manually or automatically)
   */
  const moveToNextPhase = () => {
    if (currentPhaseIndex < PHASES.length - 1) {
      setCurrentPhaseIndex(prev => prev + 1);
      setPhaseStatus('idle');
      setCountdown(5);
      setRecordingTime(30);
      setStatusMessage('');
      setError(null);
      
      // Clear any remaining timers
      if (countdownTimerRef.current) {
        clearInterval(countdownTimerRef.current);
        countdownTimerRef.current = null;
      }
      if (recordingTimerRef.current) {
        clearInterval(recordingTimerRef.current);
        recordingTimerRef.current = null;
      }
      if (phaseTimeoutRef.current) {
        clearTimeout(phaseTimeoutRef.current);
        phaseTimeoutRef.current = null;
      }
    }
  };

  /**
   * Start Day 2 Recording
   */
  const startDay2Recording = async () => {
    // Check if Day 1 is completed
    if (!day1Completed) {
      setError('Day 1 must be completed before starting Day 2 recording.');
      return;
    }

    // Check if it's the next day
    const today = new Date().toISOString().split('T')[0];
    const day1Sessions = existingSessions.filter(s => s.session_day === 1);
    
    if (day1Sessions.length === 0) {
      setError('Day 1 data not found.');
      return;
    }

    // Get the date when Day 1 was completed
    const day1CompletionDate = new Date(Math.max(...day1Sessions.map(s => new Date(s.timestamp)))).toISOString().split('T')[0];
    
    if (day1CompletionDate === today) {
      setError('Day 1 was completed today. Please return tomorrow to start Day 2 recording.');
      return;
    }

    // Check if Day 2 is already completed
    const day2Sessions = existingSessions.filter(s => s.session_day === 2);
    const day2Phases = new Set(day2Sessions.map(s => s.phase));
    if (day2Phases.size >= 3) {
      setError('Day 2 recording is already completed. You can now view the analysis and generate the report.');
      return;
    }

    // Start Day 2 recording
    setSessionDay(2);
    setCurrentPhaseIndex(0);
    setPhaseStatus('idle');
    setCountdown(5);
    setRecordingTime(30);
    setStatusMessage('Ready to start Day 2 recording. Connect device and click "Start Measurement" for the first phase.');
    setError(null);
    setIsDayLocked(false);
    setShowDay1CompleteMessage(false);
    setCompletedPhases([]); // Reset completed phases for Day 2
    
    // Refresh session status
    await checkSessionStatus();
  };

  /**
   * Handle all phases completion
   */
  const handleAllPhasesComplete = async () => {
    // Check if this was Day 1 completion
    if (sessionDay === 1) {
      setStatusMessage('All phases for Day 1 completed!');
      setShowDay1CompleteMessage(true);
      setDay1Completed(true);
      setIsDayLocked(true);
      // Update session status
      await checkSessionStatus();
    } else if (sessionDay === 2) {
      // Day 2 completed, navigate to analysis
      setStatusMessage('All phases completed! Redirecting to analysis...');
      setTimeout(() => {
        disconnectDevice();
        navigate(`/analysis/${sessionId}`);
      }, 2000);
    }
  };

  /**
   * Reset current phase
   */
  const resetPhase = () => {
    if (countdownTimerRef.current) clearInterval(countdownTimerRef.current);
    if (recordingTimerRef.current) clearInterval(recordingTimerRef.current);
    if (phaseTimeoutRef.current) clearTimeout(phaseTimeoutRef.current);
    setPhaseStatus('idle');
    setCountdown(5);
    setRecordingTime(30);
    setStatusMessage('');
    setError(null);
  };

  const currentPhase = PHASES[currentPhaseIndex];
  const canStart = isConnected && phaseStatus === 'idle' && !isDayLocked;
  const isActive = phaseStatus === 'countdown' || phaseStatus === 'recording';

  return (
    <div className="guided-measurement">
      <div className="page-header">
        <h1 className="page-title">Guided Tremor Measurement</h1>
        {sessionId ? (
          <p className="page-subtitle">Session ID: {sessionId} | Day {sessionDay}</p>
        ) : (
          <p className="page-subtitle">Enter or create a session</p>
        )}
      </div>

      {/* Session ID Input/Continuation */}
      {!sessionId && (
        <div className="card">
          <h2>Session Management</h2>
          <div style={{ display: 'flex', gap: '12px', alignItems: 'flex-end' }}>
            <div style={{ flex: 1 }}>
              <label className="form-label">Session ID</label>
              <input
                type="text"
                value={sessionIdInput}
                onChange={(e) => setSessionIdInput(e.target.value)}
                placeholder="Enter existing session ID or leave empty for new"
                className="form-input"
                style={{ width: '100%' }}
              />
            </div>
            <button
              onClick={loadSession}
              className="btn btn-primary"
              disabled={isLoadingSession}
            >
              {isLoadingSession ? 'Loading...' : 'Load Session'}
            </button>
            <button
              onClick={() => {
                generateSessionId();
                setSessionIdInput('');
                setShowPatientNameInput(true);
              }}
              className="btn btn-secondary"
            >
              New Session
            </button>
          </div>
        </div>
      )}

      {/* Patient Name Input */}
      {sessionId && !patientName && (
        <div className="card" style={{ backgroundColor: '#fff3cd', border: '2px solid #ffc107' }}>
          <h2>Patient Information</h2>
          <p style={{ marginBottom: '16px', color: '#856404' }}>
            Please enter the patient's name to continue with the measurement.
          </p>
          <div style={{ display: 'flex', gap: '12px', alignItems: 'flex-end' }}>
            <div style={{ flex: 1 }}>
              <label className="form-label">Patient Name</label>
              <input
                type="text"
                value={patientNameInput}
                onChange={(e) => setPatientNameInput(e.target.value)}
                placeholder="Enter patient name"
                className="form-input"
                style={{ width: '100%' }}
                onKeyPress={(e) => {
                  if (e.key === 'Enter') {
                    savePatientName();
                  }
                }}
              />
            </div>
            <button
              onClick={savePatientName}
              className="btn btn-primary"
              disabled={!patientNameInput.trim()}
            >
              Save Patient Name
            </button>
          </div>
        </div>
      )}

      {/* Patient Name Display */}
      {sessionId && patientName && (
        <div className="card" style={{ backgroundColor: '#d1ecf1', border: '2px solid #0c5460' }}>
          <h3 style={{ color: '#0c5460', margin: 0 }}>
            Patient: <strong>{patientName}</strong>
          </h3>
          <p style={{ marginTop: '8px', marginBottom: 0, color: '#0c5460', fontSize: '14px' }}>
            Session ID: {sessionId}
          </p>
        </div>
      )}

      {/* Day 1 Complete Message */}
      {showDay1CompleteMessage && (
        <div className="card" style={{ backgroundColor: '#e8f5e9', border: '2px solid #4caf50' }}>
          <h2 style={{ color: '#2e7d32', textAlign: 'center' }}>✅ Today's readings have been noted. See you tomorrow!</h2>
          <p style={{ textAlign: 'center', marginTop: '12px' }}>
            You have completed all 3 phases for Day 1. Please return tomorrow to continue with Day 2.
          </p>
          <div style={{ display: 'flex', justifyContent: 'center', marginTop: '16px', gap: '12px' }}>
            <button
              onClick={checkSessionStatus}
              className="btn btn-secondary"
            >
              Refresh Status
            </button>
            <button
              onClick={startDay2Recording}
              className="btn btn-primary"
              disabled={isDayLocked}
            >
              Start Day 2 Recording
            </button>
          </div>
          {isDayLocked && (
            <p style={{ textAlign: 'center', marginTop: '12px', color: '#f44336', fontWeight: 'bold' }}>
              ⚠ Day 2 recording is locked. Please return tomorrow to continue.
            </p>
          )}
        </div>
      )}

      {/* Day 2 Ready Message (when Day 1 completed on previous day) */}
      {day1Completed && !showDay1CompleteMessage && sessionDay === 2 && completedPhases.length === 0 && phaseStatus === 'idle' && (
        <div className="card" style={{ backgroundColor: '#e3f2fd', border: '2px solid #2196f3' }}>
          <h2 style={{ color: '#1976d2', textAlign: 'center' }}>📅 Day 2 Recording Ready</h2>
          <p style={{ textAlign: 'center', marginTop: '12px' }}>
            Day 1 has been completed. You can now start Day 2 recording.
          </p>
          <div style={{ display: 'flex', justifyContent: 'center', marginTop: '16px' }}>
            <button
              onClick={startDay2Recording}
              className="btn btn-primary"
              disabled={!isConnected}
            >
              Start Day 2 Recording
            </button>
          </div>
          {!isConnected && (
            <p style={{ textAlign: 'center', marginTop: '12px', color: '#f44336' }}>
              Please connect to the device first.
            </p>
          )}
        </div>
      )}

      {/* Connection Status */}
      <div className="card">
        <h2>Device Connection</h2>
        <div className="connection-status">
          <div className={`status-indicator ${isConnected ? 'connected' : 'disconnected'}`}>
            {isConnected ? '●' : '○'}
          </div>
          <span>{isConnected ? 'Connected' : 'Not Connected'}</span>
          {connectionStatus && <span className="status-text"> - {connectionStatus}</span>}
        </div>
        <div className="connection-actions">
          {!isConnected ? (
            <button 
              onClick={connectToDevice}
              className="btn btn-primary"
              disabled={!navigator.bluetooth}
            >
              Connect to ESP32
            </button>
          ) : (
            <button 
              onClick={disconnectDevice}
              className="btn btn-secondary"
            >
              Disconnect
            </button>
          )}
        </div>
        {!navigator.bluetooth && (
          <div className="warning">
            Web Bluetooth is not supported. Please use Chrome, Edge, or Opera browser.
          </div>
        )}
      </div>

      {/* Error Display */}
      {error && (
        <div className="card error-card">
          <div className="error">{error}</div>
          {phaseStatus === 'error' && (
            <button onClick={resetPhase} className="btn btn-secondary" style={{ marginTop: '12px' }}>
              Reset Phase
            </button>
          )}
        </div>
      )}

      {/* Phase Progress */}
      <div className="card">
        <h2>Measurement Progress - Day {sessionDay}</h2>
        <div className="phase-progress">
          {PHASES.map((phase, index) => {
            const isCompleted = completedPhases.includes(phase.id);
            const isActive = index === currentPhaseIndex && phaseStatus !== 'idle';
            const isPast = index < currentPhaseIndex;
            
            return (
              <div 
                key={phase.id} 
                className={`phase-indicator ${
                  isCompleted || isPast ? 'completed' : 
                  isActive ? 'active' : 
                  'pending'
                }`}
              >
                <div className="phase-number">{index + 1}</div>
                <div className="phase-label">{phase.label}</div>
                {isCompleted && (
                  <div className="phase-check">✓</div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Current Phase Card - Show when recording is active or ready */}
      {currentPhase && sessionDay && (phaseStatus !== 'idle' || (sessionDay === 1) || (sessionDay === 2 && completedPhases.length > 0)) && (
        <div className="card phase-card">
          <h2>{currentPhase.label} - Day {sessionDay}</h2>
          <p className="phase-instructions">{currentPhase.instructions}</p>

          {/* Countdown Display */}
          {phaseStatus === 'countdown' && (
            <div className="timer-display countdown-display">
              <div className="timer-value">{countdown}</div>
              <div className="timer-label">Starting in...</div>
            </div>
          )}

          {/* Recording Display */}
          {phaseStatus === 'recording' && (
            <div className="timer-display recording-display">
              <div className="timer-value">{recordingTime}</div>
              <div className="timer-label">Recording... (seconds remaining)</div>
              <div className="recording-indicator">●</div>
            </div>
          )}

          {/* Completed Display */}
          {phaseStatus === 'completed' && (
            <div className="success-message">
              ✓ Phase completed successfully
            </div>
          )}

          {/* Status Message */}
          {statusMessage && phaseStatus !== 'countdown' && phaseStatus !== 'recording' && (
            <div className="status-message">{statusMessage}</div>
          )}

          {/* Action Buttons */}
          <div className="phase-actions">
            {phaseStatus === 'idle' && (
              <button 
                onClick={startMeasurement}
                className="btn btn-primary"
                disabled={!canStart}
              >
                Start Measurement
              </button>
            )}
            {isActive && (
              <button 
                onClick={resetPhase}
                className="btn btn-secondary"
                disabled={true}
              >
                Recording in Progress...
              </button>
            )}
            {phaseStatus === 'completed' && currentPhaseIndex < PHASES.length - 1 && (
              <button 
                onClick={moveToNextPhase}
                className="btn btn-primary"
              >
                Continue to Next Phase
              </button>
            )}
          </div>
        </div>
      )}

      {/* Session Info */}
      {sessionId && (
        <div className="card">
          <h3>Session Information</h3>
          <p><strong>Session ID:</strong> {sessionId}</p>
          <p><strong>Current Day:</strong> {sessionDay}</p>
          {(() => {
            // Determine which day's phases we're showing
            const day1Sessions = existingSessions.filter(s => s.session_day === 1);
            const day1Phases = new Set(day1Sessions.map(s => s.phase));
            const day1Complete = day1Phases.size >= 3;
            const today = new Date().toISOString().split('T')[0];
            const day1CompletionDate = day1Complete && day1Sessions.length > 0
              ? new Date(Math.max(...day1Sessions.map(s => new Date(s.timestamp)))).toISOString().split('T')[0]
              : null;
            
            // If Day 1 is complete and locked (same day), show Day 1 info
            // Otherwise show the current day info
            const displayDay = (day1Complete && day1CompletionDate === today) ? 1 : sessionDay;
            
            return (
              <>
                <p><strong>Completed Phases (Day {displayDay}):</strong> {completedPhases.length} / {PHASES.length}</p>
                {completedPhases.length > 0 && (
                  <p><strong>Completed Phases:</strong> {completedPhases.map(p => PHASES.find(ph => ph.id === p)?.label || p).join(', ')}</p>
                )}
                {day1Completed && (
                  <p style={{ color: '#4caf50', fontWeight: 'bold' }}>✓ Day 1 Completed</p>
                )}
                {isDayLocked && (
                  <p style={{ color: '#f44336', fontWeight: 'bold' }}>⚠ Day locked - Please return tomorrow</p>
                )}
              </>
            );
          })()}
        </div>
      )}
    </div>
  );
}

export default GuidedMeasurement;