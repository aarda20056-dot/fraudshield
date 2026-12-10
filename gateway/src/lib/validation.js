import { tr } from 'zod/locales';
import { validationError } from './errors.js';

// Turkish messages for the issues returned to clients, applied per parse so
// the process-wide zod configuration stays untouched.
const { localeError } = tr();

/** Maps zod issues to the contract's `details.issues` items: { path, message }. */
export function zodIssuesToDetails(issues) {
  return issues.flatMap((issue) => {
    if (issue.code === 'unrecognized_keys' && Array.isArray(issue.keys)) {
      return issue.keys.map((key) => ({
        path: [...issue.path, key].join('.'),
        message: 'Bu alan kabul edilmiyor',
      }));
    }
    return [{ path: issue.path.join('.'), message: issue.message }];
  });
}

/** Parses `data` with a zod schema; throws a 400 VALIDATION_ERROR AppError on failure. */
export function parseOrThrow(schema, data) {
  const result = schema.safeParse(data, { error: localeError });
  if (!result.success) throw validationError(zodIssuesToDetails(result.error.issues));
  return result.data;
}
