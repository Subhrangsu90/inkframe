import { bootstrapApplication } from '@angular/platform-browser';
import { appConfig } from './app/app.config';
import { App } from './app/app';
import { openEarly } from './app/core/documents/opening';

openEarly(location.pathname);

bootstrapApplication(App, appConfig).catch((err) => console.error(err));
