import { Routes } from '@angular/router';
import { requireSession } from './core/session';

export const routes: Routes = [
  { path: 'entrar', title: 'Entrar', data: { mode: 'login' }, loadComponent: () => import('./pages/auth').then(m => m.AuthPage) },
  { path: 'crear-cuenta', title: 'Crear cuenta', data: { mode: 'register' }, loadComponent: () => import('./pages/auth').then(m => m.AuthPage) },
  { path: 'recuperar', title: 'Recuperar contraseña', data: { mode: 'forgot' }, loadComponent: () => import('./pages/auth').then(m => m.AuthPage) },
  { path: 'restablecer', title: 'Nueva contraseña', data: { mode: 'reset' }, loadComponent: () => import('./pages/auth').then(m => m.AuthPage) },
  {
    path: '', canActivate: [requireSession], loadComponent: () => import('./shell').then(m => m.Shell),
    children: [
      { path: '', pathMatch: 'full', title: 'Resumen', loadComponent: () => import('./pages/dashboard').then(m => m.DashboardPage) },
      { path: 'movimientos', title: 'Movimientos', loadComponent: () => import('./pages/transactions').then(m => m.TransactionsPage) },
      { path: 'cuentas', title: 'Cuentas', data: { kind: 'money' }, loadComponent: () => import('./pages/accounts').then(m => m.AccountsPage) },
      { path: 'tarjetas', title: 'Tarjetas', data: { kind: 'card' }, loadComponent: () => import('./pages/accounts').then(m => m.AccountsPage) },
      { path: 'creditos', title: 'Créditos', data: { kind: 'loan' }, loadComponent: () => import('./pages/accounts').then(m => m.AccountsPage) },
      { path: 'patrimonio', title: 'Patrimonio', loadComponent: () => import('./pages/net-worth').then(m => m.NetWorthPage) },
      { path: 'presupuesto', title: 'Presupuesto', loadComponent: () => import('./pages/budget').then(m => m.BudgetPage) },
      { path: 'metas', title: 'Bolsillos y metas', loadComponent: () => import('./pages/pockets').then(m => m.PocketsPage) },
      { path: 'recurrentes', title: 'Recurrentes', loadComponent: () => import('./pages/recurring').then(m => m.RecurringPage) },
      { path: 'flujo', title: 'Flujo de caja', loadComponent: () => import('./pages/cashflow').then(m => m.CashFlowPage) },
      { path: 'simuladores', title: 'Simuladores', loadComponent: () => import('./pages/simulators').then(m => m.SimulatorsPage) },
      { path: 'reportes', title: 'Reportes', loadComponent: () => import('./pages/reports').then(m => m.ReportsPage) },
      { path: 'importar', title: 'Importar', loadComponent: () => import('./pages/import').then(m => m.ImportPage) },
      { path: 'entidades', title: 'Entidades financieras', loadComponent: () => import('./pages/institutions').then(m => m.InstitutionsPage) },
      { path: 'hogar', title: 'Hogar', loadComponent: () => import('./pages/household').then(m => m.HouseholdPage) },
      { path: 'ajustes', loadComponent: () => import('./pages/settings').then(m => m.SettingsPage), children: [
        { path: '', pathMatch: 'full', redirectTo: 'categorias' },
        { path: 'categorias', title: 'Categorías', loadComponent: () => import('./pages/categories').then(m => m.CategoriesSettings) },
        { path: 'tipos-de-credito', title: 'Tipos de crédito', loadComponent: () => import('./pages/loan-types').then(m => m.LoanTypes) },
        { path: 'reglas-tributarias', title: 'Reglas tributarias', loadComponent: () => import('./pages/settings').then(m => m.TaxSettings) },
        { path: 'perfil', title: 'Perfil', loadComponent: () => import('./pages/settings').then(m => m.ProfileSettings) },
        { path: 'planes', title: 'Planes', loadComponent: () => import('./pages/settings').then(m => m.PlanSettings) },
      ] },
    ],
  },
  { path: '**', redirectTo: '' },
];
