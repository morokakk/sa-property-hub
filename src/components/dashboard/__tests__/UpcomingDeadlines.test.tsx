import { describe, it, expect, beforeEach } from 'vitest';
import React from 'react';
import { renderToString } from 'react-dom/server';
import UpcomingDeadlines from '../UpcomingDeadlines';
import { usePortfolioStore } from '@/lib/store/usePortfolioStore';
import { INITIAL_DEVELOPMENTS, INITIAL_FLIPS } from '@/lib/store/initialData';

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

  it('caps visible deadlines to top 3 and uses plain-language Municipal Clearance with Sec 118 RCC tooltip', () => {
    const soon = new Date(Date.now() + 10 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];
    const baseFlip = JSON.parse(JSON.stringify(INITIAL_FLIPS[0]));

    usePortfolioStore.setState({
      flips: [
        {
          ...baseFlip,
          id: 'flip-rcc-1',
          title: 'Observatory Cottage',
          status: 'Active',
          targetCompletionDate: soon,
          municipalClearance: {
            ...baseFlip.municipalClearance,
            rccStatus: 'Figures Issued',
            rccApplicationDate: soon,
          },
        },
        {
          ...baseFlip,
          id: 'flip-rcc-2',
          title: 'Parkhurst Villa',
          status: 'Active',
          targetCompletionDate: soon,
          municipalClearance: {
            ...baseFlip.municipalClearance,
            rccStatus: 'Disputed',
            rccApplicationDate: soon,
          },
        },
        {
          ...baseFlip,
          id: 'flip-rcc-3',
          title: 'Sea Point Studio',
          status: 'Active',
          targetCompletionDate: soon,
          municipalClearance: {
            ...baseFlip.municipalClearance,
            rccStatus: 'Pending Application',
            rccApplicationDate: soon,
          },
        },
      ],
      funding: [],
      rentals: [],
      developments: [],
    });

    const html = renderToString(<UpcomingDeadlines />).replace(/<!-- -->/g, '');
    expect(html).toContain('Municipal Clearance Dispute: Parkhurst Villa');
    expect(html).toContain('Municipal Clearance: Observatory Cottage');
    expect(html).toContain('title="Sec 118 RCC — Municipal Rates Clearance Certificate');
    expect(html).not.toContain('>Sec 118 RCC:');
    expect(html).not.toContain('>Sec 118 Dispute:');
    // 6 total dates (3 RCC + 3 Flip Handover), capped to 3 visible cards
    expect(html).toContain('6 tracked dates');
    const cardMatches = html.match(/hover:bg-slate-100\/70 transition-colors/g) || [];
    expect(cardMatches.length).toBe(3);
  });
});
