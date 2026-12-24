import React from 'react';
import { describe, it, expect, beforeEach } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import fs from 'node:fs';
import path from 'node:path';
import { FlipProject, TaskItem } from '@/types';
import { FlipProjectHeader } from '@/components/flips/FlipProjectHeader';
import { FlipActivePipeline } from '@/components/flips/FlipActivePipeline';
import ConfirmActionModal from '@/components/common/ConfirmActionModal';
import { usePortfolioStore } from '@/lib/store/usePortfolioStore';
import { INITIAL_FLIPS } from '@/lib/store/initialData';

const makeFlip = (id: string, title: string): FlipProject => ({
  ...INITIAL_FLIPS[0],
  id,
  title,
  address: '10 Test Rd',
  city: 'Sandton',
  province: 'Gauteng',
  propertyType: 'Freehold House',
  purchasePriceZAR: 1_200_000,
  acquisitionCostsZAR: 60_000,
  targetCompletionDate: '2027-06-01',
  status: 'Active',
  currentPhase: 'Strip & Demolition',
  boq: [],
});

describe('Flip Delete Project Action & Selection Fallback', () => {
  beforeEach(() => {
    usePortfolioStore.setState({
      flips: [...INITIAL_FLIPS],
    });
  });

  it('wires Delete Project inside the Exit / Convert menu and ConfirmActionModal (danger tone)', () => {
    const headerSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/flips/FlipProjectHeader.tsx'),
      'utf8'
    );
    expect(headerSrc).toContain('data-testid="flips-delete-project-btn"');
    expect(headerSrc).toContain('Delete Project');
    expect(headerSrc).toContain('onOpenDelete');

    const pageSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/app/flips/page.tsx'),
      'utf8'
    );
    expect(pageSrc).toContain('<ConfirmActionModal');
    expect(pageSrc).toContain('tone="danger"');
    expect(pageSrc).toContain('deleteFlip(deleteId)');
    expect(pageSrc).toContain("selection.setSelectedFlipId(remainingActive[0]?.id ?? '')");
    expect(pageSrc).not.toContain('window.confirm(');

    const headerHtml = renderToStaticMarkup(
      <FlipProjectHeader
        flip={makeFlip('flip-1', '42 Verification Road, Sandton')}
        onUpdatePhase={() => {}}
        onOpenEdit={() => {}}
        onOpenExit={() => {}}
        onOpenConvert={() => {}}
        onOpenDelete={() => {}}
      />
    );
    expect(headerHtml).toContain('id="flips-exit-lifecycle-btn"');

    const modalHtml = renderToStaticMarkup(
      <ConfirmActionModal
        isOpen={true}
        title="Delete Flip Project"
        message='Permanently delete "42 Verification Road, Sandton"?'
        confirmLabel="Delete Project"
        cancelLabel="Cancel"
        tone="danger"
        onCancel={() => {}}
        onConfirm={() => {}}
      />
    );
    expect(modalHtml).toContain('Delete Flip Project');
    expect(modalHtml).toContain('42 Verification Road, Sandton');
    expect(modalHtml).toContain('bg-rose-600');
  });

  it('deletes a flip and linked tasks, unlinks funding, and renders empty state safely', () => {
    const f1 = makeFlip('flip-del-1', 'First Flip');
    const f2 = makeFlip('flip-del-2', 'Second Flip');
    const prevTasks = usePortfolioStore.getState().tasks;
    const prevFunding = usePortfolioStore.getState().funding;

    const linkedTask: TaskItem = {
      id: 'task-del-1',
      title: 'Linked Task',
      dueDate: '2027-01-10',
      priority: 'Medium',
      status: 'Pending',
      linkedEntity: { type: 'flip', id: 'flip-del-1', name: 'First Flip' },
      createdAt: '2026-12-24',
    };

    usePortfolioStore.setState({
      flips: [f1, f2],
      tasks: [linkedTask],
      funding: prevFunding.map((src, idx) =>
        idx === 0 ? { ...src, linkedDealId: 'flip-del-1', linkedDealName: 'First Flip' } : src
      ),
    });

    usePortfolioStore.getState().deleteFlip('flip-del-1');
    expect(usePortfolioStore.getState().flips.map((f) => f.id)).toEqual(['flip-del-2']);
    expect(usePortfolioStore.getState().tasks.some((t) => t.id === 'task-del-1')).toBe(false);
    if (prevFunding.length > 0) {
      expect(usePortfolioStore.getState().funding[0].linkedDealId).toBeUndefined();
    }

    usePortfolioStore.getState().deleteFlip('flip-del-2');
    expect(usePortfolioStore.getState().flips).toHaveLength(0);

    const emptyHtml = renderToStaticMarkup(
      <FlipActivePipeline
        activeFlip={null}
        financials={null}
        fundingSummary={null}
        onOpenModal={() => {}}
        onUpdatePhase={() => {}}
      />
    );
    expect(emptyHtml).toContain('No active flips in the portfolio.');

    usePortfolioStore.setState({
      flips: [...INITIAL_FLIPS],
      tasks: prevTasks,
      funding: prevFunding,
    });
  });
});
