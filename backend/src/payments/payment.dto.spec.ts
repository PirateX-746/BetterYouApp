import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { CreatePaymentDto } from './dto/payment.dto';

const valid = {
  patientId: '6b2ff88ebab843c2de291d48',
  amount: 1500.5,
  method: 'upi',
  paidAt: '2026-12-26T10:00:00.000Z',
  requestId: '3f0e0c52-6d0e-4a53-9a55-0c5b1a2f7f10',
};
const errorsOn = (over: Record<string, unknown>) =>
  validateSync(plainToInstance(CreatePaymentDto, { ...valid, ...over })).map(
    (e) => e.property,
  );

describe('CreatePaymentDto', () => {
  it('accepts UPI, card and cash', () => {
    for (const method of ['upi', 'card', 'cash'])
      expect(errorsOn({ method })).toEqual([]);
    expect(errorsOn({ method: 'cheque' })).toEqual(['method']);
  });

  it('rejects zero, negative, sub-paisa and non-numeric amounts', () => {
    for (const amount of [0, -5, 10.123, '500', NaN])
      expect(errorsOn({ amount })).toEqual(['amount']);
  });

  it('allows a 12-digit UPI reference but never a card number', () => {
    expect(errorsOn({ reference: '612345678901' })).toEqual([]);
    expect(errorsOn({ reference: '4111 1111 1111 1111' })).toEqual([
      'reference',
    ]);
    expect(errorsOn({ note: 'card 4111111111111111' })).toEqual(['note']);
  });
});
