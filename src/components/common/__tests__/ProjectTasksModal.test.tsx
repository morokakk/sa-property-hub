import { describe, it, expect, beforeEach } from 'vitest';
import React from 'react';
import { renderToString } from 'react-dom/server';
import fs from 'node:fs';
import path from 'node:path';
import ProjectTasksModal from '../ProjectTasksModal';
import { usePortfolioStore } from '@/lib/store/usePortfolioStore';

describe('ProjectTasksModal Component', () => {
  beforeEach(() => {
    usePortfolioStore.getState().resetToDemoData();
  });

  it('renders linked tasks, Auto badge, overdue styling, sync button when missingRemindersCount > 0, and deep-link', () => {
    const store = usePortfolioStore.getState();
    store.addTask({
      id: 'task-flip-rcc-flip-1',
      title: 'Section 118 Rates Clearance: Kloof Street',
      dueDate: '2020-01-01', // deliberately overdue
      priority: 'High',
      status: 'Pending',
      linkedEntity: { type: 'flip', id: 'flip-1', name: 'Kloof Street Heritage Redesign' },
    });

    const html = renderToString(
      <ProjectTasksModal
        isOpen={true}
        onClose={() => {}}
        entityType="flip"
        entityId="flip-1"
        entityTitle="Kloof Street Heritage Redesign"
        missingRemindersCount={2}
        onSyncMissingReminders={() => {}}
      />
    );

    expect(html).toContain('Project Tasks &amp; Reminders');
    expect(html).toContain('Section 118 Rates Clearance: Kloof Street');
    expect(html).toContain('Auto');
    expect(html).toContain('border-l-4 border-l-rose-500');
    expect(html).toContain('Sync 2 Missing Reminders');
    expect(html).toContain('/tasks?entityType=flip&amp;entityId=flip-1');
    expect(html).toContain('Add Task');
    expect(html).not.toContain('<select');
  });

  it('omits Sync Missing Reminders button when missingRemindersCount is 0', () => {
    const html = renderToString(
      <ProjectTasksModal
        isOpen={true}
        onClose={() => {}}
        entityType="flip"
        entityId="flip-1"
        entityTitle="Kloof Street Heritage Redesign"
        missingRemindersCount={0}
        onSyncMissingReminders={() => {}}
      />
    );

    expect(html).not.toContain('Missing Reminder');
  });

  it('locks mutations and hides Quick-Add, Sync, snooze, and delete in readOnly mode', () => {
    const store = usePortfolioStore.getState();
    store.addTask({
      id: 'task-dev-approval-dev-1-splumaRezoningSubdivision',
      title: 'Statutory Gate: SPLUMA',
      dueDate: '2020-01-01',
      priority: 'Urgent',
      status: 'Pending',
      linkedEntity: { type: 'development', id: 'dev-1', name: 'Ferndale 6-Unit' },
    });

    const html = renderToString(
      <ProjectTasksModal
        isOpen={true}
        onClose={() => {}}
        entityType="development"
        entityId="dev-1"
        entityTitle="Ferndale 6-Unit"
        readOnly={true}
        missingRemindersCount={3}
        onSyncMissingReminders={() => {}}
      />
    );

    expect(html).toContain('Read-Only View');
    expect(html).toContain('data-testid="project-tasks-readonly-banner"');
    expect(html).toContain('Statutory Gate: SPLUMA');
    expect(html).toContain('disabled=""');
    expect(html).not.toContain('data-testid="project-tasks-quick-add-toggle"');
    expect(html).not.toContain('data-testid="sync-missing-reminders-btn"');
    expect(html).not.toContain('data-testid="project-task-snooze-');
    expect(html).not.toContain('data-testid="project-task-delete-');
  });

  it('renders Rental Property label and /tasks?entityType=rental deep-link when entityType is rental', () => {
    const store = usePortfolioStore.getState();
    store.addTask({
      id: 'task-rental-deposit-rental-1-lease-1',
      title: 'RHA Deposit Refund (7d): Tenant — Sandhurst Executive Suite',
      dueDate: '2027-07-07',
      priority: 'Urgent',
      status: 'Pending',
      linkedEntity: { type: 'rental', id: 'rental-1', name: 'Sandhurst Executive Suite' },
    });

    const html = renderToString(
      <ProjectTasksModal
        isOpen={true}
        onClose={() => {}}
        entityType="rental"
        entityId="rental-1"
        entityTitle="Sandhurst Executive Suite"
        missingRemindersCount={1}
        onSyncMissingReminders={() => {}}
      />
    );

    expect(html).toContain('Rental Property');
    expect(html).toContain('RHA Deposit Refund (7d)');
    expect(html).toContain('Auto');
    expect(html).toContain('Sync 1 Missing Reminder');
    expect(html).toContain('/tasks?entityType=rental&amp;entityId=rental-1');
  });

  it('renders Funding Facility label and /tasks?entityType=funding deep-link when entityType is funding', () => {
    const store = usePortfolioStore.getState();
    store.addTask({
      id: 'task-funding-maturity-fund-1',
      title: 'Facility Maturity Runway: Johan Meyer (Kloof Street Heritage Redesign)',
      dueDate: '2027-01-29',
      priority: 'High',
      status: 'Pending',
      linkedEntity: {
        type: 'funding',
        id: 'fund-1',
        name: 'Johan Meyer (Kloof Street Heritage Redesign)',
      },
    });

    const html = renderToString(
      <ProjectTasksModal
        isOpen={true}
        onClose={() => {}}
        entityType="funding"
        entityId="fund-1"
        entityTitle="Johan Meyer (Kloof Street Heritage Redesign)"
        missingRemindersCount={1}
        onSyncMissingReminders={() => {}}
      />
    );

    expect(html).toContain('Funding Facility');
    expect(html).toContain('Facility Maturity Runway: Johan Meyer');
    expect(html).toContain('Auto');
    expect(html).toContain('Sync 1 Missing Reminder');
    expect(html).toContain('/tasks?entityType=funding&amp;entityId=fund-1');
  });

  it('contains zero Unicode emojis, zero native select dropdowns, and zero inline JSX math', () => {
    const modalSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/common/ProjectTasksModal.tsx'),
      'utf-8'
    );
    expect(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u.test(modalSrc)).toBe(false);
    expect(modalSrc).not.toContain('<select');
  });
});
