import React from 'react';
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer
} from 'recharts';

function FrequencyChart({ sessions }) {

  if (!sessions || sessions.length === 0) {
    return <p>No data available</p>;
  }

  // Group sessions by day
  const groupedByDay = {};

  sessions.forEach(session => {
    const day = session.session_day;
    if (!groupedByDay[day]) {
      groupedByDay[day] = [];
    }
    groupedByDay[day].push(session);
  });

  // Compute average frequency per day
  const chartData = Object.keys(groupedByDay).map(day => {
    const daySessions = groupedByDay[day];

    const avgFrequency =
      daySessions.reduce((sum, s) => sum + s.dominant_frequency_hz, 0) /
      daySessions.length;

    return {
      day: `Day ${day}`,
      frequency: avgFrequency
    };
  });

  return (
    <ResponsiveContainer width="100%" height={300}>
      <LineChart data={chartData}>
        <CartesianGrid strokeDasharray="3 3" />
        <XAxis dataKey="day" />
        <YAxis label={{ value: 'Frequency (Hz)', angle: -90, position: 'insideLeft' }} />
        <Tooltip />
        <Line
          type="monotone"
          dataKey="frequency"
          stroke="#1976d2"
          strokeWidth={3}
          dot={{ r: 5 }}
        />
      </LineChart>
    </ResponsiveContainer>
  );
}

export default FrequencyChart;