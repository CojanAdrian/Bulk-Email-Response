import { describe, test, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import LoadEditPlan from '../../src/shell/LoadEditPlan';
import * as assist from '../../src/api/assist';

vi.mock('../../src/api/assist', () => ({ applyLoadEdits: vi.fn() }));
vi.mock('../../src/api/loads', () => ({ bulkDeleteLoads: vi.fn(), restoreLoads: vi.fn() }));

const PLAN = {
  summary: 'Removes the target rate on 1 FedEx load.',
  unclear: null,
  changes: [{ id: 7, load_number: 'A7', lane: 'Dallas, TX → Miami, FL', fields: { target_pay: { label: 'Target rate', from: 2100, to: null } } }],
  deletes: [],
};

describe('LoadEditPlan', () => {
  test('shows each change and applies it with Undo', async () => {
    assist.applyLoadEdits.mockResolvedValue({ updated: 1, undo: [{ id: 7, fields: { target_pay: 2100 } }] });
    const onNotify = vi.fn();
    const onDone = vi.fn();
    render(<LoadEditPlan plan={PLAN} onNotify={onNotify} onDone={onDone} />);
    expect(screen.getByText('A7')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Apply to 1 load' }));
    await waitFor(() => expect(onDone).toHaveBeenCalled());
    expect(assist.applyLoadEdits).toHaveBeenCalledWith([{ id: 7, fields: { target_pay: null } }]);
    expect(onNotify.mock.calls[0][0]).toMatchObject({ title: '1 changed', action: { label: 'Undo' } });
  });
});
