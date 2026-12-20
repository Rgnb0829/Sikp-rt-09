import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateAccountBalances,
  calculatePeriodFlow,
  canAdminDeleteUser,
  canAdminForceEditOrDeleteTransaction,
  canAdminUpdateUser,
  canApproveTransaction,
  canDeleteTransactionDirectly,
  canReverseTransaction,
  escapeCsvCell,
  evaluateInvoiceStatus,
  formatRupiah,
  maskAccountNumber,
  toMinorUnits,
  validateAdminResetRequest,
  validateAttachmentUpload,
  validateDuesPaymentAllocation,
  validateTransferAccounts,
  type LedgerTransaction,
} from './ledger';

test('toMinorUnits & formatRupiah handle exact IDR amounts without floating drift', () => {
  assert.equal(toMinorUnits('150000.00'), 15000000n);
  assert.equal(toMinorUnits('0.1') + toMinorUnits('0.2'), toMinorUnits('0.3'));
  assert.equal(formatRupiah('1250000.00'), 'Rp 1.250.000');
  assert.equal(formatRupiah('-50000.00'), '-Rp 50.000');
  assert.throws(() => toMinorUnits('100.123'));
});

test('Section 17.1: Full balance reconciliation with opening balance, income, expense, transfer, pending, rejected, and reversal', () => {
  const KAS = 1;
  const BANK = 2;

  const txs: LedgerTransaction[] = [
    // Opening balances
    { id: 1, type: 'OPENING_BALANCE', status: 'APPROVED', txDate: '2026-11-01', amount: '500000.00', accountId: KAS, transferFromAccountId: null, transferToAccountId: null },
    { id: 2, type: 'OPENING_BALANCE', status: 'APPROVED', txDate: '2026-11-01', amount: '2000000.00', accountId: BANK, transferFromAccountId: null, transferToAccountId: null },
    // Income cash (dues)
    { id: 3, type: 'INCOME', incomeSource: 'INC-001', status: 'APPROVED', txDate: '2026-11-05', amount: '300000.00', accountId: KAS, transferFromAccountId: null, transferToAccountId: null },
    // Income bank (factory)
    { id: 4, type: 'INCOME', incomeSource: 'INC-002', status: 'APPROVED', txDate: '2026-11-08', amount: '1000000.00', accountId: BANK, transferFromAccountId: null, transferToAccountId: null },
    // Income cash (rosok)
    { id: 5, type: 'INCOME', incomeSource: 'INC-003', status: 'APPROVED', txDate: '2026-11-10', amount: '150000.00', accountId: KAS, transferFromAccountId: null, transferToAccountId: null },
    // Expense cash
    { id: 6, type: 'EXPENSE', status: 'APPROVED', txDate: '2026-11-12', amount: '200000.00', accountId: KAS, transferFromAccountId: null, transferToAccountId: null, categoryId: 10 },
    // Expense bank
    { id: 7, type: 'EXPENSE', status: 'APPROVED', txDate: '2026-11-14', amount: '400000.00', accountId: BANK, transferFromAccountId: null, transferToAccountId: null, categoryId: 11 },
    // Internal transfer cash -> bank (must keep total unchanged!)
    { id: 8, type: 'TRANSFER', status: 'APPROVED', txDate: '2026-11-15', amount: '350000.00', accountId: null, transferFromAccountId: KAS, transferToAccountId: BANK },
    // AC-01 & AC-06: Pending transactions MUST NOT affect balance
    { id: 9, type: 'INCOME', incomeSource: 'INC-001', status: 'PENDING', txDate: '2026-11-16', amount: '999000.00', accountId: KAS, transferFromAccountId: null, transferToAccountId: null },
    { id: 10, type: 'EXPENSE', status: 'PENDING', txDate: '2026-11-16', amount: '500000.00', accountId: BANK, transferFromAccountId: null, transferToAccountId: null },
    // AC-03: Rejected transaction MUST NOT affect balance
    { id: 11, type: 'EXPENSE', status: 'REJECTED', txDate: '2026-11-17', amount: '100000.00', accountId: KAS, transferFromAccountId: null, transferToAccountId: null },
    // AC-12: Reversal of id 5 (rosok 150.000)
    { id: 12, type: 'REVERSAL', status: 'APPROVED', txDate: '2026-11-18', amount: '150000.00', accountId: KAS, transferFromAccountId: null, transferToAccountId: null, reversalOfTransactionId: 5 },
  ];

  const balances = calculateAccountBalances([KAS, BANK], txs);
  // KAS = 500k + 300k + 150k - 200k - 350k - 150k(rev) = 250k
  // BANK = 2000k + 1000k - 400k + 350k = 2950k
  // TOTAL = 3200k
  assert.equal(balances[KAS], '250000.00');
  assert.equal(balances[BANK], '2950000.00');

  const flow = calculatePeriodFlow(txs, '2026-11-01', '2026-11-30');
  // Operational income excludes opening balance & transfer, and offsets reversal: 300k + 1000k + 150k - 150k = 1300k
  assert.equal(flow.totalIncome, '1300000.00');
  assert.equal(flow.incomeBySource['INC-001'], '300000.00');
  assert.equal(flow.incomeBySource['INC-002'], '1000000.00');
  assert.equal(flow.incomeBySource['INC-003'], '0.00');
  // Operational expense: 200k + 400k = 600k
  assert.equal(flow.totalExpense, '600000.00');
  assert.equal(flow.netCashFlow, '700000.00');
  assert.equal(flow.totalTransfers, '350000.00');
  assert.equal(flow.openingBalanceTotal, '2500000.00');
});

test('AC-01 & AC-02: Dues invoice status and partial/overpayment rules', () => {
  assert.deepEqual(evaluateInvoiceStatus('50000.00', []), {
    paidAmount: '0.00',
    remainingAmount: '50000.00',
    status: 'OPEN',
  });
  assert.deepEqual(evaluateInvoiceStatus('50000.00', [{ allocatedAmount: '20000.00' }]), {
    paidAmount: '20000.00',
    remainingAmount: '30000.00',
    status: 'PARTIAL',
  });
  assert.deepEqual(
    evaluateInvoiceStatus('50000.00', [{ allocatedAmount: '20000.00' }, { allocatedAmount: '30000.00' }]),
    { paidAmount: '50000.00', remainingAmount: '0.00', status: 'PAID' },
  );

  // Overpayment blocked
  const over = validateDuesPaymentAllocation({
    amountSnapshot: '50000.00',
    approvedPaidAmount: '20000.00',
    paymentAmount: '35000.00',
    allowPartial: true,
  });
  assert.equal(over.ok, false);

  // Partial rejected when disabled
  const partialBlocked = validateDuesPaymentAllocation({
    amountSnapshot: '50000.00',
    approvedPaidAmount: '0.00',
    paymentAmount: '25000.00',
    allowPartial: false,
  });
  assert.equal(partialBlocked.ok, false);

  // Valid full payment
  const okFull = validateDuesPaymentAllocation({
    amountSnapshot: '50000.00',
    approvedPaidAmount: '0.00',
    paymentAmount: '50000.00',
    allowPartial: false,
  });
  assert.equal(okFull.ok, true);
});

test('AC-07: Transfer rejects identical accounts or non-positive amounts', () => {
  assert.equal(validateTransferAccounts(1, 1, '100000.00').ok, false);
  assert.equal(validateTransferAccounts(1, 2, '0.00').ok, false);
  assert.equal(validateTransferAccounts(1, 2, '-5000.00').ok, false);
  assert.equal(validateTransferAccounts(1, 2, '100000.00').ok, true);
});

test('AC-10, AC-11, AC-12, AC-14: Approval, self-approval, immutability, and reversal guards', () => {
  // Non-CHAIR blocked (AC-14)
  assert.equal(
    canApproveTransaction({ actorUserId: 2, actorRole: 'ADMIN', createdById: 1, currentStatus: 'PENDING' }).ok,
    false,
  );
  assert.equal(
    canApproveTransaction({ actorUserId: 2, actorRole: 'TREASURER', createdById: 1, currentStatus: 'PENDING' }).ok,
    false,
  );
  // Self-approval blocked even for CHAIR (AC-10)
  const selfRes = canApproveTransaction({
    actorUserId: 5,
    actorRole: 'CHAIR',
    createdById: 5,
    currentStatus: 'PENDING',
  });
  assert.equal(selfRes.ok, false);
  if (!selfRes.ok) assert.equal(selfRes.code, 'SELF_APPROVAL');

  // Valid approval by CHAIR for someone else's pending tx
  assert.equal(
    canApproveTransaction({ actorUserId: 5, actorRole: 'CHAIR', createdById: 1, currentStatus: 'PENDING' }).ok,
    true,
  );

  // Approved tx cannot be deleted directly (AC-11)
  assert.equal(canDeleteTransactionDirectly('APPROVED'), false);
  assert.equal(canDeleteTransactionDirectly('PENDING'), true);

  // Reversal guards (AC-12)
  assert.equal(
    canReverseTransaction({ actorRole: 'MEMBER', targetType: 'EXPENSE', targetStatus: 'APPROVED', alreadyReversed: false }).ok,
    false,
  );
  assert.equal(
    canReverseTransaction({ actorRole: 'TREASURER', targetType: 'EXPENSE', targetStatus: 'PENDING', alreadyReversed: false }).ok,
    false,
  );
  assert.equal(
    canReverseTransaction({ actorRole: 'TREASURER', targetType: 'EXPENSE', targetStatus: 'APPROVED', alreadyReversed: true }).ok,
    false,
  );
  assert.equal(
    canReverseTransaction({ actorRole: 'TREASURER', targetType: 'EXPENSE', targetStatus: 'APPROVED', alreadyReversed: false }).ok,
    true,
  );
});

test('AC-13 & Data Privacy: Account masking, attachment validation, and CSV injection safety', () => {
  assert.equal(maskAccountNumber('123456789012', 'TREASURER'), '123456789012');
  assert.equal(maskAccountNumber('123456789012', 'ADMIN'), '123456789012');
  assert.equal(maskAccountNumber('123456789012', 'MEMBER'), '••••••••9012');
  assert.equal(maskAccountNumber('123456789012', 'SECRETARY'), '••••••••9012');

  assert.equal(validateAttachmentUpload({ fileName: 'nota.jpg', mimeType: 'image/jpeg', sizeBytes: 1024 }).ok, true);
  assert.equal(validateAttachmentUpload({ fileName: 'virus.exe', mimeType: 'application/x-msdownload', sizeBytes: 1024 }).ok, false);
  assert.equal(validateAttachmentUpload({ fileName: 'besar.pdf', mimeType: 'application/pdf', sizeBytes: 5 * 1024 * 1024 }).ok, false);

  assert.equal(escapeCsvCell('=CMD|calc'), `"'=CMD|calc"`);
  assert.equal(escapeCsvCell('Iuran "Mei"'), `"Iuran ""Mei"""`);
});

test('ADR-001: Admin override, user lockout prevention, and reset-to-0 validation', () => {
  // Force edit/delete strictly ADMIN
  assert.equal(canAdminForceEditOrDeleteTransaction('ADMIN'), true);
  assert.equal(canAdminForceEditOrDeleteTransaction('CHAIR'), false);
  assert.equal(canAdminForceEditOrDeleteTransaction('TREASURER'), false);
  assert.equal(canAdminForceEditOrDeleteTransaction('MEMBER'), false);

  // User delete guards
  assert.equal(
    canAdminDeleteUser({ actorUserId: 1, actorRole: 'CHAIR', targetUserId: 2, targetRole: 'MEMBER', targetIsActive: true, activeAdminCount: 2 }).ok,
    false,
  );
  const selfDel = canAdminDeleteUser({
    actorUserId: 1,
    actorRole: 'ADMIN',
    targetUserId: 1,
    targetRole: 'ADMIN',
    targetIsActive: true,
    activeAdminCount: 2,
  });
  assert.equal(selfDel.ok, false);
  if (!selfDel.ok) assert.equal(selfDel.code, 'SELF_DELETE');

  const lastAdminDel = canAdminDeleteUser({
    actorUserId: 1,
    actorRole: 'ADMIN',
    targetUserId: 2,
    targetRole: 'ADMIN',
    targetIsActive: true,
    activeAdminCount: 1,
  });
  assert.equal(lastAdminDel.ok, false);
  if (!lastAdminDel.ok) assert.equal(lastAdminDel.code, 'LAST_ADMIN');

  assert.equal(
    canAdminDeleteUser({
      actorUserId: 1,
      actorRole: 'ADMIN',
      targetUserId: 2,
      targetRole: 'TREASURER',
      targetIsActive: true,
      activeAdminCount: 1,
    }).ok,
    true,
  );

  // User demote/disable guards
  assert.equal(
    canAdminUpdateUser({
      actorRole: 'ADMIN',
      currentRole: 'ADMIN',
      currentIsActive: true,
      nextRole: 'MEMBER',
      nextIsActive: true,
      activeAdminCount: 1,
    }).ok,
    false,
  );
  assert.equal(
    canAdminUpdateUser({
      actorRole: 'ADMIN',
      currentRole: 'ADMIN',
      currentIsActive: true,
      nextRole: 'ADMIN',
      nextIsActive: false,
      activeAdminCount: 1,
    }).ok,
    false,
  );
  assert.equal(
    canAdminUpdateUser({
      actorRole: 'ADMIN',
      currentRole: 'ADMIN',
      currentIsActive: true,
      nextRole: 'CHAIR',
      nextIsActive: true,
      activeAdminCount: 2,
    }).ok,
    true,
  );

  // Reset validation
  assert.equal(
    validateAdminResetRequest({ actorRole: 'TREASURER', scope: 'transactions', confirmationText: 'RESET' }).ok,
    false,
  );
  assert.equal(
    validateAdminResetRequest({ actorRole: 'ADMIN', scope: 'unknown_scope', confirmationText: 'RESET' }).ok,
    false,
  );
  assert.equal(
    validateAdminResetRequest({ actorRole: 'ADMIN', scope: 'transactions', confirmationText: 'reset' }).ok,
    false,
  );
  assert.equal(
    validateAdminResetRequest({ actorRole: 'ADMIN', scope: 'all_financial', confirmationText: 'RESET' }).ok,
    true,
  );
});

