/** Thrown by users.insert() when the e-mail address is already registered. */
export class DuplicateEmailError extends Error {
  constructor() {
    super('e-mail already registered');
    this.name = 'DuplicateEmailError';
  }
}
