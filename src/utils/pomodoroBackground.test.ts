import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildAlarmSchedulePlan,
  classifyPomodoroResume,
  resolveBackgroundMediaAction,
} from './pomodoroBackground';

test('MediaSession pause/stop while countdown runs never pauses or resets the timer', () => {
  assert.equal(
    resolveBackgroundMediaAction({ isRunning: true, isRinging: false, action: 'pause' }),
    'ignore_focus_loss'
  );
  assert.equal(
    resolveBackgroundMediaAction({ isRunning: true, isRinging: false, action: 'stop' }),
    'ignore_focus_loss'
  );
  assert.equal(
    resolveBackgroundMediaAction({ isRunning: true, isRinging: false, action: 'play' }),
    'ignore_focus_loss'
  );
});

test('MediaSession actions dismiss the alarm when it is actively ringing', () => {
  assert.equal(
    resolveBackgroundMediaAction({ isRunning: false, isRinging: true, action: 'pause' }),
    'dismiss_alarm'
  );
  assert.equal(
    resolveBackgroundMediaAction({ isRunning: false, isRinging: true, action: 'stop' }),
    'dismiss_alarm'
  );
  assert.equal(
    resolveBackgroundMediaAction({ isRunning: true, isRinging: true, action: 'play' }),
    'dismiss_alarm'
  );
});

test('buildAlarmSchedulePlan skips muted, non-positive, NaN, and overly long delays', () => {
  assert.equal(buildAlarmSchedulePlan(60, true).shouldSchedule, false);
  assert.equal(buildAlarmSchedulePlan(0, false).shouldSchedule, false);
  assert.equal(buildAlarmSchedulePlan(-5, false).shouldSchedule, false);
  assert.equal(buildAlarmSchedulePlan(Number.NaN, false).shouldSchedule, false);
  assert.equal(buildAlarmSchedulePlan(5 * 60 * 60, false).shouldSchedule, false);
});

test('buildAlarmSchedulePlan produces ordered offsets anchored at delaySeconds', () => {
  const plan = buildAlarmSchedulePlan(25, false, {
    repeatCount: 4,
    intervalSeconds: 2.2,
    tailSeconds: 1.2,
  });
  assert.equal(plan.shouldSchedule, true);
  assert.equal(plan.delaySeconds, 25);
  assert.deepEqual(plan.chimeStartOffsetsSeconds, [25, 27.2, 29.4, 31.6]);
  assert.equal(plan.stopAfterSeconds, 32.8);
});

test('classifyPomodoroResume differentiates active, recently finished, and stale timers', () => {
  const now = 1_700_000_000_000;
  assert.deepEqual(classifyPomodoroResume(now + 12_300, now), {
    status: 'running',
    secondsLeft: 13,
  });
  assert.deepEqual(classifyPomodoroResume(now - 60_000, now), {
    status: 'completed_recently',
    secondsLeft: 0,
  });
  assert.deepEqual(classifyPomodoroResume(now - 31 * 60_000, now), {
    status: 'stale_reset',
    secondsLeft: 0,
  });
});
