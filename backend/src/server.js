import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import tremorRoutes from './routes/tremorRoutes.js';
import questionnaireRoutes from './routes/questionnaireRoutes.js';
import reportRoutes from './routes/reportRoutes.js';
import patientRoutes from './routes/patientRoutes.js';
import { initializeStorage } from './services/dataStorage.js';

dotenv.config();

const app = express();
const PORT = process.env.PORT || 3001;

// Middleware
app.use(cors({
  origin: 'http://localhost:3000',
  methods: ['GET', 'POST'],
  allowedHeaders: ['Content-Type']
}));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Health check
app.get('/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// API Routes
app.use('/api/tremor', tremorRoutes);
app.use('/api/questionnaire', questionnaireRoutes);
app.use('/api/report', reportRoutes);
app.use('/api/patient', patientRoutes);

// Error handling middleware
app.use((err, req, res, next) => {
  console.error(err.stack);
  res.status(500).json({ 
    error: 'Internal server error',
    message: process.env.NODE_ENV === 'development' ? err.message : undefined
  });
});

// 404 handler
app.use((req, res) => {
  res.status(404).json({ error: 'Route not found' });
});

// Initialize storage and start server
initializeStorage().then(() => {
  app.listen(PORT, () => {
    console.log(`🚀 Tremor Screening API running on port ${PORT}`);
    console.log(`📊 Environment: ${process.env.NODE_ENV || 'development'}`);
  });
}).catch((error) => {
  console.error('❌ Failed to initialize storage:', error);
  process.exit(1);
});
