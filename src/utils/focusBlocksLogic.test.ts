import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addMinutesToTime,
  calculateBlockDurationMinutes,
  detectOverlappingBlocks,
  filterFocusBlocks,
  formatBlockDurationLabel,
  getFocusBlockElapsedPercent,
  getFocusBlocksKey,
  getFocusBlockStatus,
  getFocusBlockTaskProgress,
  getFocusBlockTimingLabel,
  getTaskActiveFocusBlockLabel,
} from './focusBlocksLogic';
import type { TaskFocusBlock, TaskItem } from '../types/planner';

const baseBlock: TaskFocusBlock = {
  id: 'fb-1',
  title: 'Sesi Matematika Malam',
  date: '2026-12-22',
  startTime: '19:00',
  endTime: '20:30',
  linkedTaskIds: ['t1', 't2'],
  reminderMinutesBefore: 0,
  completed: false,
  createdAt: '2026-12-22T01:00:00.000Z',
};

test('focus block key isolation, duration calculation, and time formatting', () => {
  assert.equal(getFocusBlocksKey('pelajar'), 'belajarku_focus_blocks_pelajar');
  assert.equal(getFocusBlocksKey('tamu'), 'belajarku_focus_blocks_tamu');
  assert.equal(calculateBlockDurationMinutes('19:00', '20:30'), 90);
  assert.equal(calculateBlockDurationMinutes('20:30', '19:00'), 0);
  assert.equal(formatBlockDurationLabel(90), '1 jam 30 mnt');
  assert.equal(formatBlockDurationLabel(60), '1 jam');
  assert.equal(formatBlockDurationLabel(45), '45 mnt');
  assert.equal(addMinutesToTime('19:00', 90), '20:30');
});

test('getFocusBlockStatus and progress handle upcoming, active, missed, and completed states', () => {
  assert.equal(getFocusBlockStatus(baseBlock, new Date(2026, 11, 22, 18, 30)), 'upcoming');
  assert.equal(getFocusBlockStatus(baseBlock, new Date(2026, 11, 22, 19, 45)), 'active');
  assert.equal(getFocusBlockElapsedPercent(baseBlock, new Date(2026, 11, 22, 19, 45)), 50);
  assert.match(getFocusBlockTimingLabel(baseBlock, new Date(2026, 11, 22, 19, 45)), /Sisa 45 mnt/);
  assert.equal(getFocusBlockStatus(baseBlock, new Date(2026, 11, 22, 21, 0)), 'missed');
  assert.equal(getFocusBlockStatus({ ...baseBlock, completed: true }, new Date(2026, 11, 22, 19, 45)), 'completed');
});

test('detectOverlappingBlocks flags real overlaps and ignores touching/completed blocks', () => {
  const existing: TaskFocusBlock[] = [
    baseBlock,
    { ...baseBlock, id: 'fb-done', completed: true, startTime: '18:00', endTime: '20:00' },
  ];
  assert.equal(
    detectOverlappingBlocks(existing, { date: '2026-12-22', startTime: '20:00', endTime: '21:00' }).length,
    1
  );
  // Touching boundary (20:30-21:30) does NOT overlap 19:00-20:30
  assert.equal(
    detectOverlappingBlocks(existing, { date: '2026-12-22', startTime: '20:30', endTime: '21:30' }).length,
    0
  );
  // Editing the same block ignores itself
  assert.equal(
    detectOverlappingBlocks(existing, { id: 'fb-1', date: '2026-12-22', startTime: '19:15', endTime: '20:45' }).length,
    0
  );
});

test('getFocusBlockTaskProgress, filterFocusBlocks, and task badge label work accurately', () => {
  const tasks: TaskItem[] = [
    {
      id: 't1',
      title: 'Integral',
      category: 'Matematika',
      priority: 'High',
      durationMinutes: 40,
      dueDateTime: '2026-12-22T19:00',
      completed: true,
      createdAt: '2026-12-22T00:00:00.000Z',
    },
    {
      id: 't2',
      title: 'Latihan Soal',
      category: 'Matematika',
      priority: 'Medium',
      durationMinutes: 30,
      dueDateTime: '2026-12-22T19:40',
      completed: false,
      createdAt: '2026-12-22T00:00:00.000Z',
    },
  ];
  const progress = getFocusBlockTaskProgress(baseBlock, tasks);
  assert.equal(progress.totalTasks, 2);
  assert.equal(progress.completedTasks, 1);
  assert.equal(progress.percent, 50);
  assert.equal(progress.totalTaskMinutes, 70);

  const now = new Date(2026, 11, 22, 18, 0);
  assert.equal(filterFocusBlocks([baseBlock], 'today', now).length, 1);
  assert.equal(getTaskActiveFocusBlockLabel('t2', [baseBlock], now), 'Fokus 19:00 – 20:30');
});
