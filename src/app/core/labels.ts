export const ACCOUNT_TYPES: Record<string, string> = { BANK: 'Cuenta bancaria', SAVINGS: 'Cuenta de ahorro', CASH: 'Efectivo', WALLET: 'Billetera digital', CREDIT_CARD: 'Tarjeta de crédito', LOAN: 'Crédito' };
export const TXN_TYPES: Record<string, string> = { EXPENSE: 'Gasto', INCOME: 'Ingreso', TRANSFER: 'Transferencia', DEBT_PAYMENT: 'Pago de deuda', ADJUSTMENT: 'Ajuste' };
export const LOAN_TYPES: Record<string, string> = { PERSONAL: 'Libre inversión', MORTGAGE: 'Hipotecario', VEHICLE: 'Vehículo', EDUCATION: 'Educativo', REVOLVING: 'Rotativo', INFORMAL: 'Con una persona', OTHER: 'Otro' };
export const RATE_TYPES: Record<string, string> = { EA: 'Efectiva anual (EA)', NMV: 'Nominal mes vencido (NMV)', MV: 'Mensual (MV)' };
export const FREQUENCIES: Record<string, string> = { MONTHLY: 'Cada mes', SEMIMONTHLY: 'Cada quincena', BIWEEKLY: 'Cada dos semanas', WEEKLY: 'Cada semana', BIMONTHLY: 'Cada dos meses', QUARTERLY: 'Cada trimestre', SEMIANNUAL: 'Cada semestre', YEARLY: 'Cada año' };
export const RECURRING_KINDS: Record<string, string> = { INCOME: 'Ingreso', EXPENSE: 'Gasto', OBLIGATION: 'Pago de deuda' };
export const ROLES: Record<string, string> = { OWNER: 'Propietario', ADMIN: 'Administrador', MEMBER: 'Integrante', VIEWER: 'Solo consulta' };
export const ASSET_KINDS: Record<string, string> = { PROPERTY: 'Inmueble', VEHICLE: 'Vehículo', INVESTMENT: 'Inversión', OTHER: 'Otro' };
export const NATURES: Record<string, string> = { FIXED: 'Fijo', VARIABLE: 'Variable', OCCASIONAL: 'Ocasional' };
export const AUDIT: Record<string, string> = { ACCOUNT_ARCHIVED: 'archivó una cuenta', ACCOUNT_CREATED: 'creó una cuenta', ACCOUNT_RECONCILED: 'concilió una cuenta', ACCOUNT_RESTORED: 'restauró una cuenta', ACCOUNT_UPDATED: 'editó una cuenta', DATA_EXPORTED: 'exportó datos', HOUSEHOLD_CREATED: 'creó el espacio', IMPORT_CONFIRMED: 'importó un archivo', MEMBER_INVITED: 'invitó a una persona', MEMBER_JOINED: 'se unió', MEMBER_REMOVED: 'retiró a una persona', PASSWORD_CHANGED: 'cambió su contraseña', ROLE_CHANGED: 'cambió un rol', TXN_REPLACED: 'editó un movimiento', TXN_VOIDED: 'anuló un movimiento', USER_REGISTERED: 'creó su cuenta' };
/** Conserva el orden de declaración para los selectores. */
export const options = (map: Record<string, string>) => Object.entries(map).map(([value, label]) => ({ value, label }));
