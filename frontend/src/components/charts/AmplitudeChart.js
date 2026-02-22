import React from 'react';
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Legend
} from 'recharts';

function AmplitudeChart({ sessions }) {

  if (!sessions || sessions.length === 0) {
    return <p>No amplitude data available</p>;
  }

  // Group sessions by day and phase
  const groupedByDay = {};
  
  sessions.forEach(session => {
    const day = session.session_day;
    if (!groupedByDay[day]) {
      groupedByDay[day] = { rest: [], postural: [], action: [] };
    }
    if (groupedByDay[day][session.phase]) {
      groupedByDay[day][session.phase].push(session.peak_amplitude);
    }
  });

  // Calculate average amplitude for each phase per day
  const chartData = Object.keys(groupedByDay)
    .sort()
    .map(day => {
      const dayData = groupedByDay[day];
      return {
        day: `Day ${day}`,
        rest: dayData.rest.length > 0 
          ? dayData.rest.reduce((a, b) => a + b, 0) / dayData.rest.length 
          : 0,
        postural: dayData.postural.length > 0
          ? dayData.postural.reduce((a, b) => a + b, 0) / dayData.postural.length
          : 0,
        action: dayData.action.length > 0
          ? dayData.action.reduce((a, b) => a + b, 0) / dayData.action.length
          : 0
      };
    });

  return (
    <ResponsiveContainer width="100%" height={300}>
      <LineChart data={chartData}>
        <CartesianGrid strokeDasharray="3 3" />
        <XAxis dataKey="day" />
        <YAxis
          label={{ value: 'Amplitude', angle: -90, position: 'insideLeft' }}
        />
        <Tooltip />
        <Legend />
        <Line type="monotone" dataKey="rest" stroke="#4caf50" strokeWidth={3} />
        <Line type="monotone" dataKey="postural" stroke="#ff9800" strokeWidth={3} />
        <Line type="monotone" dataKey="action" stroke="#f44336" strokeWidth={3} />
      </LineChart>
    </ResponsiveContainer>
  );
}

export default AmplitudeChart;