export function classifyTremor(sessions) {
  if (!sessions || sessions.length === 0) {
    return {
      type: 'Unknown',
      confidence: 'Low',
      reasoning: 'No session data available'
    };
  }

  const avgFrequency =
    sessions.reduce((sum, s) => sum + s.dominant_frequency_hz, 0) /
    sessions.length;

  const avgPSD =
    sessions.reduce((sum, s) => sum + s.power_spectral_density, 0) /
    sessions.length;

  const avgAmplitude =
    sessions.reduce((sum, s) => sum + s.peak_amplitude, 0) /
    sessions.length;

  const minPSD = Math.min(...sessions.map(s => s.power_spectral_density));
  const dynamicThreshold = minPSD * 2.5;

  const tremorPresent =
    avgFrequency >= 3 &&
    avgFrequency <= 12 &&
    avgPSD > dynamicThreshold &&
    avgAmplitude > 0.01;

  const phaseEnergy = {
    rest: 0,
    postural: 0,
    action: 0
  };

  sessions.forEach(s => {
    if (phaseEnergy[s.phase] !== undefined) {
      phaseEnergy[s.phase] += s.power_spectral_density;
    }
  });

  const dominantPhase =
    Object.keys(phaseEnergy).reduce((a, b) =>
      phaseEnergy[a] > phaseEnergy[b] ? a : b
    );

  let finalType = 'No Tremor';
  let confidence = 'High';
  let reasoning = [];

  if (tremorPresent) {
    if (avgFrequency >= 3 && avgFrequency <= 6 && dominantPhase === 'rest') {
      finalType = 'Parkinsonian Tremor';
      confidence = 'High';
      reasoning.push('4–6 Hz frequency with rest phase dominance');
    } else if (
      avgFrequency >= 4 &&
      avgFrequency <= 8 &&
      (dominantPhase === 'postural' || dominantPhase === 'action')
    ) {
      finalType = 'Essential Tremor';
      confidence = 'High';
      reasoning.push('4–8 Hz frequency with postural/action dominance');
    } else if (avgFrequency >= 8 && avgFrequency <= 12) {
      finalType = 'Physiological Tremor';
      confidence = 'Medium';
      reasoning.push('8–12 Hz tremor detected');
    } else {
      finalType = 'Atypical Tremor';
      confidence = 'Low';
      reasoning.push('Frequency outside classical tremor ranges');
    }
  } else {
    reasoning.push('No significant tremor band energy detected');
  }

  reasoning.push(`Average frequency: ${avgFrequency.toFixed(2)} Hz`);
  reasoning.push(`Dynamic PSD threshold: ${dynamicThreshold.toFixed(4)}`);

  return {
    type: finalType,
    confidence,
    reasoning: reasoning.join('; '),
    metrics: {
      tremorPresent,
      averageFrequency: avgFrequency,
      averageAmplitude: avgAmplitude,
      averagePSD: avgPSD,
      dominantPhase
    }
  };
}
