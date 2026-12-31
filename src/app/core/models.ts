export type AccountType = 'CASH' | 'BANK' | 'SAVINGS' | 'WALLET' | 'CREDIT_CARD' | 'LOAN';
export type TxnType = 'INCOME' | 'EXPENSE' | 'TRANSFER' | 'DEBT_PAYMENT' | 'ADJUSTMENT';
export type RateType = 'EA' | 'NMV' | 'MV';
export type Role = 'OWNER' | 'ADMIN' | 'MEMBER' | 'VIEWER';

export interface Me { id: string; email: string; fullName: string; currency: string; locale: string; timeZone: string; mfaEnabled: boolean }
export interface Household { id: string; name: string; role: Role; planCode: string; planName: string; maxMembers: number; maxAccounts: number; features: string }
export interface Person { userId: string; fullName: string; email: string; role: Role }
export interface Invite { id: string; email: string; role: Role; householdName: string; expiresAt: string }
export interface SharedBalance { userId: string; fullName: string; paid: number; share: number; settled: number; balance: number }
export interface Plan { code: string; name: string; maxMembers: number; maxAccounts: number }
export interface Category { id: string; parentId: string | null; kind: 'INCOME' | 'EXPENSE'; name: string; systemCode: string | null; archived: boolean }

/** key: código del catálogo común, o id de una entidad agregada por el hogar. */
export interface Institution { key: string; own: boolean; edited: boolean; kind: string; name: string; legalName: string | null; taxId: string | null; website: string | null; phone: string | null; notes: string | null; hidden: boolean }

export interface CardInfo { creditLimit: number; used: number; available: number; utilization: number | null; cutDay: number | null; dueDay: number | null; annualRate: number | null; monthlyFee: number; plannedPayment: number | null; nextCut: string | null; nextDue: string | null; statementPending: number; statementOpen: boolean; missingCut: string | null }
export interface CardPeriodDates { from: string; to: string; dueDate: string | null }
export interface CardStatement { cutDate: string; periodStart: string; dueDate: string; total: number; minimum: number | null; paid: number; pending: number; charges: number; status: string }
export interface CardStatements { current: CardPeriodDates | null; charged: number; charges: { id: string; date: string; description: string; amount: number; installments: number }[]; upcoming: { recurringId: string; date: string; name: string; amount: number; autoPost: boolean }[]; missing: CardPeriodDates | null; statements: CardStatement[] }
export interface LoanInfo { loanType: string; rate: number; rateType: RateType; effectiveAnnualRate: number; installmentsLeft: number; declaredInstallments: number; installment: number | null; declaredInstallment: number | null; insurance: number; paymentDay: number; originalAmount: number | null; startDate: string | null; nextDue: string | null; endDate: string | null; pendingInterest: number; problem: string | null; loanTypeName: string; agreedInstallments: number | null; lastDigits: string | null; rateBehavior: string | null; dayCount: DayCount; projectedInstallments: number | null }
export type DayCount = 'MONTH' | 'DAYS_360' | 'DAYS_365';
export interface LoanType { key: string; own: boolean; edited: boolean; name: string; description: string | null; hidden: boolean }
export interface Account { id: string; name: string; type: AccountType; institution: string | null; currency: string; openingAmount: number; openingDate: string; isPrivate: boolean; gmfApplies: boolean; archived: boolean; ownerId: string; ownerName: string; balance: number; reserved: number; available: number; debt: number; card: CardInfo | null; loan: LoanInfo | null }

export interface Txn { id: string; type: TxnType; fromAccountId: string | null; fromAccount: string | null; toAccountId: string | null; toAccount: string | null; categoryId: string | null; category: string | null; amount: number; interest: number; lateInterest: number; insurance: number; fees: number; txnDate: string; effectiveDate: string; createdAt: string; description: string; notes: string | null; tags: string; nature: string | null; installments: number; responsibleId: string | null; responsible: string | null; parentId: string | null; reconciled: boolean; attachments: number; shared: boolean; extraPayment: boolean }
export interface TxnPage { items: Txn[]; total: number; income: number; expense: number }
export interface TxnResult { id: string; gmf: number; warnings: string[] }
export interface Attachment { id: string; fileName: string; contentType: string; size: number }

export interface AmortRow { number: number; dueDate: string; opening: number; installment: number; interest: number; principal: number; insurance: number; extra: number; totalPaid: number; closing: number }
export interface AmortPlan { rows: AmortRow[]; totalInterest: number; totalInsurance: number; totalPaid: number; endDate: string }

export interface BudgetRow { id: string | null; categoryId: string | null; category: string; userId: string | null; userName: string | null; amount: number; spent: number; remaining: number; percent: number | null; previousSpent: number; averageSpent: number; status: 'OK' | 'WARNING' | 'EXCEEDED'; advice: string | null; own: number | null; fixed: number; includes: string[]; counted: boolean }
export interface BudgetMonth { month: string; budgeted: number; spent: number; remaining: number; unbudgeted: number; rows: BudgetRow[] }
export interface Pocket { id: string; kind: 'POCKET' | 'GOAL'; name: string; accountId: string; account: string; targetAmount: number | null; targetDate: string | null; balance: number; percent: number | null; monthlyAverage: number; projected: string | null; requiredMonthly: number | null; status: string | null }
export interface PocketMove { id: string; amount: number; movedOn: string; note: string | null; author: string }

export type RecurringKind = 'INCOME' | 'EXPENSE' | 'OBLIGATION';
export interface Recurring { id: string; kind: RecurringKind; name: string; amount: number; categoryId: string | null; category: string | null; accountId: string | null; account: string | null; debtAccountId: string | null; debtAccount: string | null; frequency: string; startDate: string; endDate: string | null; reminderDays: number; needsReview: boolean; isPrivate: boolean; active: boolean; autoSince: string | null; periodStart: string | null; periodEnd: string | null }
export interface Due { recurringId: string; kind: RecurringKind; name: string; amount: number; dueDate: string; overdue: boolean; reminderDays: number; categoryId: string | null; accountId: string | null; debtAccountId: string | null; needsReview: boolean; autoPost: boolean; periodStart: string | null; periodEnd: string | null }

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
export interface ImportPreview { id: string; fileName: string; layout: 'BUDGET' | 'TABLE' | 'TEMPLATE'; notices: string[]; budget: { items: BudgetItem[]; checks: string[] } | null; sheetNames: string[] | null; columns: string[] | null; sample: string[][] | null; mapping: Mapping | null; rows: ImportRow[] | null; items: TemplateRow[] | null }
/** exists: ya está en FLUIA y no se cambia. */
export interface TemplateRow { key: string; sheet: string; row: number; template: string; name: string; detail: string; include: boolean; exists: boolean; error: string | null; warnings: string[] }
export interface ImportResult { recurring: number; cards: number; transactions: number; budgets: number; skipped: number; notes: string[]; accounts: number; loans: number; assets: number; categories: number }

export interface YearCell { month: number; budget: number | null; actual: number | null; interest: number; insurance: number; status: string }
export interface YearCommitment { id: string; kind: RecurringKind; name: string; detail: string | null; active: boolean; card: boolean; endDate: string | null; budgeted: number; actual: number; difference: number | null; change: number | null; changePercent: number | null; estimated: number; cells: YearCell[] }
export interface YearCategory { id: string | null; name: string; budgeted: number; actual: number; difference: number; estimated: number; cells: { month: number; budget: number; own: number | null; actual: number; fixed: number }[] }
export interface YearLine { kind: RecurringKind; name: string; includes: string[]; budget: number; actual: number }
export interface YearMonth { month: number; incomeBudget: number; incomeActual: number; expenseBudget: number; expenseActual: number; debtBudget: number; debtActual: number; cardBudget: number; lines: YearLine[] }
export interface BudgetYear { year: number; currentMonth: number; expenseDifference: number; expenseEstimated: number; months: YearMonth[]; commitments: YearCommitment[]; categories: YearCategory[]; loanDebt: number | null; staleLoans: number }
