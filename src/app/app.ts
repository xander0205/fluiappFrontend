import { Component } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { ToastsView } from './ui/ui';

@Component({ selector: 'app-root', imports: [RouterOutlet, ToastsView], template: '<router-outlet /><app-toasts />' })
export class App {}
