export type AccountType = 'CASH' | 'BANK' | 'SAVINGS' | 'WALLET' | 'CREDIT_CARD' | 'LOAN';
export type TxnType = 'INCOME' | 'EXPENSE' | 'TRANSFER' | 'DEBT_PAYMENT' | 'ADJUSTMENT';
export type RateType = 'EA' | 'NMV' | 'MV';
export type Role = 'OWNER' | 'ADMIN' | 'MEMBER' | 'VIEWER';

export interface Me { id: string; email: string; fullName: string; currency: string; locale: string; timeZone: string; mfaEnabled: boolean }
export interface Household { id: string; name: string; role: Role; planCode: string; planName: string; maxMembers: number; maxAccounts: number; features: string }
export interface Person { userId: string; fullName: string; email: string; role: Role }
export interface Invite { id: string; email: string; role: Role; householdName: string; expiresAt: string }
export interface SharedBalance { userId: string; fullName: string; paid: number; share: number; settled: number; balance: number }
export interface Category { id: string; parentId: string | null; kind: 'INCOME' | 'EXPENSE'; name: string; systemCode: string | null; archived: boolean }

export interface CardInfo { creditLimit: number; used: number; available: number; utilization: number | null; cutDay: number | null; dueDay: number | null; annualRate: number | null; monthlyFee: number; plannedPayment: number | null; nextCut: string | null; nextDue: string | null }
export interface LoanInfo { loanType: string; rate: number; rateType: RateType; effectiveAnnualRate: number; installmentsLeft: number; declaredInstallments: number; installment: number | null; declaredInstallment: number | null; insurance: number; paymentDay: number; originalAmount: number | null; startDate: string | null; nextDue: string | null; endDate: string | null; pendingInterest: number; problem: string | null }
export interface Account { id: string; name: string; type: AccountType; institution: string | null; currency: string; openingAmount: number; openingDate: string; isPrivate: boolean; gmfApplies: boolean; archived: boolean; ownerId: string; ownerName: string; balance: number; reserved: number; available: number; debt: number; card: CardInfo | null; loan: LoanInfo | null }

export interface Txn { id: string; type: TxnType; fromAccountId: string | null; fromAccount: string | null; toAccountId: string | null; toAccount: string | null; categoryId: string | null; category: string | null; amount: number; interest: number; insurance: number; fees: number; txnDate: string; effectiveDate: string; createdAt: string; description: string; notes: string | null; tags: string; nature: string | null; installments: number; responsibleId: string | null; responsible: string | null; parentId: string | null; reconciled: boolean; attachments: number; shared: boolean }
export interface TxnPage { items: Txn[]; total: number; income: number; expense: number }
export interface TxnResult { id: string; gmf: number; warnings: string[] }
export interface Attachment { id: string; fileName: string; contentType: string; size: number }

export interface AmortRow { number: number; dueDate: string; opening: number; installment: number; interest: number; principal: number; insurance: number; extra: number; totalPaid: number; closing: number }
export interface AmortPlan { rows: AmortRow[]; totalInterest: number; totalInsurance: number; totalPaid: number; endDate: string }

export interface BudgetRow { id: string; categoryId: string; category: string; userId: string | null; userName: string | null; amount: number; spent: number; remaining: number; percent: number | null; previousSpent: number; averageSpent: number; status: 'OK' | 'WARNING' | 'EXCEEDED'; advice: string | null }
export interface BudgetMonth { month: string; budgeted: number; spent: number; remaining: number; unbudgeted: number; rows: BudgetRow[] }
export interface Pocket { id: string; kind: 'POCKET' | 'GOAL'; name: string; accountId: string; account: string; targetAmount: number | null; targetDate: string | null; balance: number; percent: number | null; monthlyAverage: number; projected: string | null; requiredMonthly: number | null; status: string | null }
export interface PocketMove { id: string; amount: number; movedOn: string; note: string | null; author: string }

export type RecurringKind = 'INCOME' | 'EXPENSE' | 'OBLIGATION';
export interface Recurring { id: string; kind: RecurringKind; name: string; amount: number; categoryId: string | null; category: string | null; accountId: string | null; account: string | null; debtAccountId: string | null; debtAccount: string | null; frequency: string; startDate: string; endDate: string | null; reminderDays: number; needsReview: boolean; isPrivate: boolean; active: boolean }
export interface Due { recurringId: string; kind: RecurringKind; name: string; amount: number; dueDate: string; overdue: boolean; reminderDays: number; categoryId: string | null; accountId: string | null; debtAccountId: string | null; needsReview: boolean }

export interface FlowStep { date: string; name: string; kind: string; amount: number; assumption: string | null; balance: number }
export interface Deficit { from: string; to: string; lowest: number }
export interface Projection { from: string; to: string; opening: number; inflow: number; outflow: number; closing: number; lowest: number; lowestDate: string; steps: FlowStep[]; deficits: Deficit[] }
export interface CashFlow { projection: Projection; reserved: number; notes: string[] }

export interface Totals { income: number; expense: number; balance: number }
export interface MonthFlow { month: string; income: number; expense: number; balance: number }
export interface CategoryTotal { categoryId: string | null; category: string; amount: number; percent: number | null; previous: number }
export interface NetWorth { date: string; cash: number; assets: number; debts: number; net: number }
export interface Dashboard { from: string; to: string; current: Totals; previous: Totals; liquidity: { book: number; reserved: number; available: number }; debt: number; cardDebt: number; netWorth: NetWorth; outlook: { expectedIncome: number; obligations: number; scheduledExpenses: number; committedPercent: number | null; debtPercent: number | null; closing: number; firstDeficit: Deficit | null; notes: string[] }; categories: CategoryTotal[]; trend: MonthFlow[] }
export interface Report { monthly: MonthFlow[]; expenses: CategoryTotal[]; incomes: CategoryTotal[]; debts: { month: string; principal: number; interest: number; insurance: number; fees: number }[] }
export interface Asset { id: string; name: string; kind: string; isPrivate: boolean; ownerName: string; value: number; valuedOn: string }
export interface Notice { id: string; kind: string; severity: 'INFO' | 'WARNING' | 'DANGER'; title: string; body: string; readAt: string | null; createdAt: string }
export interface TaxRule { code: string; rate: number; validFrom: string; validTo: string | null; source: string }

export type ImportTarget = 'INCOME' | 'EXPENSE' | 'OBLIGATION' | 'CARD';
export interface BudgetItem { key: string; sheet: string; row: number; target: ImportTarget; name: string; amount: number | null; used: number | null; total: number | null; categoryCode: string | null; linkKey: string | null; include: boolean; needsReview: boolean; warnings: string[] }
export interface Mapping { sheet: number; headerRow: number; date: number | null; description: number | null; amount: number | null; debit: number | null; credit: number | null; invert: boolean; accountId: string | null }
export interface ImportRow { row: number; date: string | null; description: string; amount: number | null; kind: string | null; categoryId: string | null; include: boolean; duplicate: boolean; error: string | null; warnings: string[] }
export interface ImportPreview { id: string; fileName: string; layout: 'BUDGET' | 'TABLE'; notices: string[]; budget: { items: BudgetItem[]; checks: string[] } | null; sheetNames: string[] | null; columns: string[] | null; sample: string[][] | null; mapping: Mapping | null; rows: ImportRow[] | null }
export interface ImportResult { recurring: number; cards: number; transactions: number; budgets: number; skipped: number; notes: string[] }
