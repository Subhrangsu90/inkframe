import { Injectable, signal } from '@angular/core';
import { callApi } from './api';

export interface Person {
  name: string;
  email: string;
}

/** Who is signed in. The session itself is a cookie that scripts can't read. */
@Injectable({ providedIn: 'root' })
export class Session {
  private readonly current = signal<Person | null>(null);
  readonly person = this.current.asReadonly();

  /** Asks the server. Null when nobody is signed in. */
  async load(): Promise<Person | null> {
    const session = (await callApi('GET', '/api/auth/get-session')) as { user: Person } | null;
    const person = session && { name: session.user.name, email: session.user.email };
    this.current.set(person);
    return person;
  }

  async signOut(): Promise<void> {
    await callApi('POST', '/api/auth/sign-out', {});
    this.current.set(null);
  }
}
