import { describe, it, expect, beforeEach } from 'vitest';
import React from 'react';
import { renderToString } from 'react-dom/server';
import UpcomingDeadlines from '../UpcomingDeadlines';
import { usePortfolioStore } from '@/lib/store/usePortfolioStore';
import { INITIAL_DEVELOPMENTS } from '@/lib/store/initialData';

describe('UpcomingDeadlines Dashboard Widget', () => {
  beforeEach(() => {
    usePortfolioStore.getState().resetToDemoData();
  });

  it('surfaces active Development statutory objections and upcoming approval gates', () => {
    const futureDate = new Date(Date.now() + 20 * 24 * 60 * 60 * 1000)
      .toISOString()
      .split('T')[0];

    usePortfolioStore.setState({
      flips: [],
      funding: [],
      rentals: [],
      developments: [
        {
          ...JSON.parse(JSON.stringify(INITIAL_DEVELOPMENTS[0])),
          id: 'dev-deadline-test',
          title: 'Sandton Walk-Up Cluster',
          currentPhase: 'Land & Paper Rights',
          approvals: {
            splumaRezoningSubdivision: {
              status: 'Objection / Query',
              referenceNo: 'MPT-2027-44',
              notes: 'Bulk contribution query raised by council',
            },
            sgDiagramApproval: {
              status: 'Submitted',
              targetApprovalDate: futureDate,
              referenceNo: 'SG-881',
            },
            municipalBuildingPlans: { status: 'Approved', approvedDate: '2026-05-01' },
            nhbrcEnrolment: { status: 'Not Started' },
            sectionalTitleRegister: { status: 'N/A' },
            occupancyCertificate: { status: 'Not Started' },
          },
        },
      ],
    });

    const html = renderToString(<UpcomingDeadlines />);
    expect(html).toContain('Statutory Objection');
    expect(html).toContain('SPLUMA Rezoning &amp; Subdivision: Sandton Walk-Up Cluster');
    expect(html).toContain('Statutory Gate');
    expect(html).toContain('Surveyor-General (SG) Diagram Approval: Sandton Walk-Up Cluster');
    expect(html).not.toContain('Municipal Building Plans Approval');
  });

  it('excludes Completed developments from UpcomingDeadlines', () => {
    const futureDate = new Date(Date.now() + 10 * 24 * 60 * 60 * 1000)
      .toISOString()
      .split('T')[0];

    usePortfolioStore.setState({
      flips: [],
      funding: [],
      rentals: [],
      developments: [
        {
          ...JSON.parse(JSON.stringify(INITIAL_DEVELOPMENTS[0])),
          id: 'dev-completed-test',
          title: 'Finished Cluster',
          currentPhase: 'Completed',
          approvals: {
            splumaRezoningSubdivision: {
              status: 'Objection / Query',
              targetApprovalDate: futureDate,
            },
            sgDiagramApproval: { status: 'Approved' },
            municipalBuildingPlans: { status: 'Approved' },
            nhbrcEnrolment: { status: 'Approved' },
            sectionalTitleRegister: { status: 'Approved' },
            occupancyCertificate: { status: 'Approved' },
          },
        },
      ],
    });

    const html = renderToString(<UpcomingDeadlines />);
    expect(html).toContain('No upcoming statutory deadlines registered.');
    expect(html).not.toContain('Finished Cluster');
  });
});
