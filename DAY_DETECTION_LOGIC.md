# Day Detection Logic Explanation

## Overview
The app uses a date-based system to determine when Day 2 recording becomes available. This ensures that users cannot record Day 2 on the same day as Day 1 completion.

## How Day 2 is Detected

### Step 1: Check Day 1 Completion
1. The system checks if all 3 phases (Rest, Postural, Action) have been completed for Day 1
2. It looks at all sessions with `session_day === 1` and checks if the set of phases includes all three: `rest`, `postural`, and `action`

### Step 2: Get Day 1 Completion Date
1. From all Day 1 sessions, the system finds the latest timestamp
2. It extracts the date portion (YYYY-MM-DD format) from that timestamp
3. This is the date when Day 1 was completed

### Step 3: Compare with Current Date
1. The system gets today's date in YYYY-MM-DD format
2. It compares the Day 1 completion date with today's date:
   - **If they match (same day)**: Day 2 is LOCKED - user must wait until tomorrow
   - **If they differ (different day)**: Day 2 is AVAILABLE - user can proceed

### Step 4: Session Day Assignment
The backend automatically assigns `session_day` based on:
- **Day 1**: First day of recording, or if Day 1 is not yet complete
- **Day 2**: Assigned when Day 1 is complete (3 phases) and a new date is detected

## Code Logic Flow

```javascript
// 1. Get all sessions for the session ID
const sessions = await getSessionsBySessionId(sessionId);

// 2. Filter Day 1 sessions
const day1Sessions = sessions.filter(s => s.session_day === 1);

// 3. Check if Day 1 is complete (all 3 phases)
const day1Phases = new Set(day1Sessions.map(s => s.phase));
const day1Complete = day1Phases.size >= 3;

// 4. Get Day 1 completion date
const day1CompletionDate = day1Complete && day1Sessions.length > 0
  ? new Date(Math.max(...day1Sessions.map(s => new Date(s.timestamp))))
      .toISOString().split('T')[0]
  : null;

// 5. Get today's date
const today = new Date().toISOString().split('T')[0];

// 6. Determine if Day 2 is available
if (day1Complete && day1CompletionDate === today) {
  // Day 1 completed TODAY - LOCKED
  setIsDayLocked(true);
  setShowDay1CompleteMessage(true);
} else if (day1Complete && day1CompletionDate !== today) {
  // Day 1 completed on PREVIOUS DAY - AVAILABLE
  setIsDayLocked(false);
  setShowDay1CompleteMessage(false);
  // User can start Day 2 recording
}
```

## Backend Day Assignment

The backend (`dataStorage.js`) assigns `session_day` automatically:

1. **First session ever**: Always `session_day = 1`
2. **Subsequent sessions on same date**: 
   - If Day 1 has 3 phases → `session_day = 2`
   - If Day 1 has < 3 phases → `session_day = 1`
3. **Sessions on new date**:
   - If Day 1 is complete (3 phases) → `session_day = 2`
   - If Day 1 is not complete → `session_day = 1`

## Important Points

1. **Date-based, not time-based**: The system uses dates (YYYY-MM-DD), not timestamps, so it doesn't matter what time of day the recording happens
2. **Automatic detection**: The system automatically detects when a new day arrives by comparing dates
3. **Session continuity**: The same `session_id` is used for both days - this is the "folder" for each patient
4. **No manual day selection**: Users don't manually select Day 1 or Day 2 - the system determines it automatically

## Example Timeline

**Day 1 (Monday, 2024-01-15)**:
- 10:00 AM: Rest phase recorded → `session_day = 1`
- 10:05 AM: Postural phase recorded → `session_day = 1`
- 10:10 AM: Action phase recorded → `session_day = 1`
- Day 1 completion date: `2024-01-15`
- Status: LOCKED (same day as completion)

**Day 2 (Tuesday, 2024-01-16)**:
- System checks: Day 1 completion date (`2024-01-15`) ≠ Today (`2024-01-16`)
- Status: UNLOCKED - Day 2 recording available
- 10:00 AM: Rest phase recorded → `session_day = 2`
- 10:05 AM: Postural phase recorded → `session_day = 2`
- 10:10 AM: Action phase recorded → `session_day = 2`
- Both days complete - Report can be generated
