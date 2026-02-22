import PDFDocument from 'pdfkit';
import { ChartJSNodeCanvas } from 'chartjs-node-canvas';

/**
 * Generate 2-Day Clinical PDF Report
 */
export async function generatePDFReport({ sessionId, sessions, questionnaire, classification, patientName }) {
  return new Promise(async (resolve, reject) => {
    try {
      const doc = new PDFDocument({ margin: 50, size: 'A4' });
      const chunks = [];

      doc.on('data', chunk => chunks.push(chunk));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);

      // ===============================
      // HEADER
      // ===============================
      doc.fontSize(20).text('2-Day Tremor Screening Report', { align: 'center' });
      doc.moveDown();
      doc.fontSize(14).text(`Patient: ${patientName || 'Unknown'}`, { align: 'center', underline: true });
      doc.moveDown(0.5);
      doc.fontSize(12).text(`Session ID: ${sessionId}`, { align: 'center' });
      doc.text(`Generated: ${new Date().toLocaleString()}`, { align: 'center' });
      doc.moveDown(2);

      // ===============================
      // DAY-WISE GROUPING
      // ===============================
      const groupedByDay = {};
      sessions.forEach(s => {
        if (!groupedByDay[s.session_day]) {
          groupedByDay[s.session_day] = [];
        }
        groupedByDay[s.session_day].push(s);
      });

      const days = Object.keys(groupedByDay).sort();

      // ===============================
      // DAY-WISE DETAILED SECTION
      // ===============================
      doc.fontSize(16).text('1. Day-wise Detailed Data', { underline: true });
      doc.moveDown();

      days.forEach(day => {
        const daySessions = groupedByDay[day];

        const avgFrequency =
          daySessions.reduce((a, b) => a + b.dominant_frequency_hz, 0) / daySessions.length;

        const avgAmplitude =
          daySessions.reduce((a, b) => a + b.peak_amplitude, 0) / daySessions.length;

        const avgPSD =
          daySessions.reduce((a, b) => a + b.power_spectral_density, 0) / daySessions.length;

        doc.fontSize(14).text(`Day ${day}`, { underline: true });
        doc.moveDown(0.5);
        doc.fontSize(11);

        doc.text(`Average Frequency: ${avgFrequency.toFixed(2)} Hz`, { indent: 20 });
        doc.text(`Average Amplitude: ${avgAmplitude.toFixed(4)}`, { indent: 20 });
        doc.text(`Average Power Spectral Density: ${avgPSD.toFixed(2)}`, { indent: 20 });

        doc.moveDown(1);
      });

      // ===============================
      // FINAL CLASSIFICATION
      // ===============================
      doc.addPage();
      doc.fontSize(16).text('2. Tremor Classification Summary', { underline: true });
      doc.moveDown();

      doc.fontSize(14).text(`Classification Result: ${classification.type}`, { underline: true });
      doc.moveDown(0.5);
      doc.fontSize(12).text(`Confidence Level: ${classification.confidence}`);
      doc.moveDown();
      
      if (classification.metrics) {
        doc.fontSize(12).text('Key Metrics:', { underline: true });
        doc.moveDown(0.3);
        doc.fontSize(11);
        doc.text(`Average Frequency: ${classification.metrics.averageFrequency?.toFixed(2)} Hz`, { indent: 20 });
        doc.text(`Average Amplitude: ${classification.metrics.averageAmplitude?.toFixed(4)}`, { indent: 20 });
        doc.text(`Average Power Spectral Density: ${classification.metrics.averagePSD?.toFixed(2)}`, { indent: 20 });
        doc.text(`Dominant Phase: ${classification.metrics.dominantPhase || 'N/A'}`, { indent: 20 });
        doc.text(`Tremor Detected: ${classification.metrics.tremorPresent ? 'Yes' : 'No'}`, { indent: 20 });
        doc.moveDown();
        
        // Phase Dominance Analysis
        if (classification.metrics.dominantPhase) {
          const phaseNames = {
            rest: 'Rest Phase',
            postural: 'Postural Phase',
            action: 'Action Phase'
          };
          doc.fontSize(12).text('Phase Dominance Analysis:', { underline: true });
          doc.moveDown(0.3);
          doc.fontSize(11);
          doc.text(`The ${phaseNames[classification.metrics.dominantPhase] || classification.metrics.dominantPhase} shows the highest tremor activity.`, { indent: 20 });
          doc.text(`This indicates tremor is most prominent during ${classification.metrics.dominantPhase === 'rest' ? 'resting conditions' : classification.metrics.dominantPhase === 'postural' ? 'maintaining posture' : 'performing actions'}.`, { indent: 20 });
          doc.moveDown();
        }
      }
      
      doc.fontSize(12).text('Classification Reasoning:', { underline: true });
      doc.moveDown(0.3);
      doc.fontSize(11);
      // Split reasoning by semicolon and display each point
      const reasoningPoints = classification.reasoning.split(';');
      reasoningPoints.forEach(point => {
        doc.text(`• ${point.trim()}`, { indent: 20 });
      });
      doc.moveDown();
      
      // Add detailed classification explanation
      doc.fontSize(12).text('Classification Details:', { underline: true });
      doc.moveDown(0.3);
      doc.fontSize(11);
      if (classification.type === 'Parkinsonian Tremor') {
        doc.text('• Characterized by 4-6 Hz frequency', { indent: 20 });
        doc.text('• Typically dominant during rest phase', { indent: 20 });
        doc.text('• May improve with action or movement', { indent: 20 });
      } else if (classification.type === 'Essential Tremor') {
        doc.text('• Characterized by 4-8 Hz frequency', { indent: 20 });
        doc.text('• Typically dominant during postural or action phases', { indent: 20 });
        doc.text('• Often affects both hands symmetrically', { indent: 20 });
      } else if (classification.type === 'Physiological Tremor') {
        doc.text('• Characterized by 8-12 Hz frequency', { indent: 20 });
        doc.text('• Normal tremor present in healthy individuals', { indent: 20 });
        doc.text('• Usually low amplitude', { indent: 20 });
      } else if (classification.type === 'No Tremor') {
        doc.text('• No significant tremor detected in the measurements', { indent: 20 });
        doc.text('• Frequency and amplitude values are within normal ranges', { indent: 20 });
      }

      // ===============================
      // GRAPH GENERATION
      // ===============================
      const chartJSNodeCanvas = new ChartJSNodeCanvas({
        width: 600,
        height: 400,
      });

      // ===============================
      // FREQUENCY TREND (2 DAYS)
      // ===============================
      const frequencyData = days.map(day => {
        const daySessions = groupedByDay[day];
        const avg =
          daySessions.reduce((a, b) => a + b.dominant_frequency_hz, 0) /
          daySessions.length;
        return { x: `Day ${day}`, y: avg };
      });

      const frequencyChartConfig = {
        type: 'line',
        data: {
          labels: frequencyData.map(d => d.x),
          datasets: [{
            label: 'Average Frequency (Hz)',
            data: frequencyData.map(d => d.y),
            borderColor: 'blue',
            fill: false,
            tension: 0.2
          }]
        }
      };

      doc.addPage();
      doc.fontSize(14).text('3. Frequency Trend Over 2 Days', { align: 'center' });
      doc.moveDown();

      const freqImage = await chartJSNodeCanvas.renderToBuffer(frequencyChartConfig);
      doc.image(freqImage, { width: 500 });

      // ===============================
      // AMPLITUDE CHART (ONLY IF TREMOR DETECTED)
      // Shows 3 phases over 2 days
      // ===============================
      // Check if tremor is detected (amplitude above noise floor)
      // Using average frequency > 3 Hz as indicator, but also check amplitude
      const tremorDetected = classification?.metrics?.averageFrequency > 3;
      
      // Additional check: if all amplitudes are very low (below noise floor), suppress
      const maxAmplitude = Math.max(...sessions.map(s => s.peak_amplitude));
      const noiseFloor = 0.001; // Adjust this threshold as needed
      const hasSignificantAmplitude = maxAmplitude > noiseFloor;

      if (tremorDetected && hasSignificantAmplitude) {
        // Group by day and phase
        const amplitudeData = [];
        
        days.forEach(day => {
          const daySessions = groupedByDay[day];
          const phaseAmplitudes = {
            rest: [],
            postural: [],
            action: []
          };
          
          daySessions.forEach(s => {
            if (phaseAmplitudes[s.phase]) {
              phaseAmplitudes[s.phase].push(s.peak_amplitude);
            }
          });
          
          amplitudeData.push({
            day: `Day ${day}`,
            rest: average(phaseAmplitudes.rest),
            postural: average(phaseAmplitudes.postural),
            action: average(phaseAmplitudes.action)
          });
        });

        const amplitudeChartConfig = {
          type: 'line',
          data: {
            labels: amplitudeData.map(d => d.day),
            datasets: [
              {
                label: 'Rest Phase',
                data: amplitudeData.map(d => d.rest),
                borderColor: '#4caf50',
                backgroundColor: 'rgba(76, 175, 80, 0.1)',
                fill: false,
                tension: 0.2
              },
              {
                label: 'Postural Phase',
                data: amplitudeData.map(d => d.postural),
                borderColor: '#ff9800',
                backgroundColor: 'rgba(255, 152, 0, 0.1)',
                fill: false,
                tension: 0.2
              },
              {
                label: 'Action Phase',
                data: amplitudeData.map(d => d.action),
                borderColor: '#f44336',
                backgroundColor: 'rgba(244, 67, 54, 0.1)',
                fill: false,
                tension: 0.2
              }
            ]
          },
          options: {
            scales: {
              y: {
                beginAtZero: true,
                title: {
                  display: true,
                  text: 'Amplitude'
                }
              }
            }
          }
        };

        doc.addPage();
        doc.fontSize(14).text('4. Amplitude Comparison: 3 Phases Over 2 Days', { align: 'center' });
        doc.moveDown();

        const ampImage = await chartJSNodeCanvas.renderToBuffer(amplitudeChartConfig);
        doc.image(ampImage, { width: 500 });
      }

      // ===============================
      // DISCLAIMER
      // ===============================
      doc.addPage();
      doc.fontSize(14).text('Medical Disclaimer', { align: 'center', underline: true });
      doc.moveDown(2);
      doc.fontSize(10);
      doc.text(
        'This report is generated by a tremor screening system and is not a medical diagnosis. Please consult a qualified neurologist for clinical evaluation.',
        { align: 'center' }
      );

      doc.end();

    } catch (err) {
      reject(err);
    }
  });
}

// Helper
function average(arr) {
  if (!arr || arr.length === 0) return 0;
  return arr.reduce((a, b) => a + b, 0) / arr.length;
}