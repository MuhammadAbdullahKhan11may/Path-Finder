import { ValidateBy } from 'class-validator';

/** True for any JSON value that holds at least one real answer. */
export function isFilled(value: unknown): boolean {
  if (value === null || value === undefined) return false;
  if (typeof value === 'string') return value.trim().length > 0;
  if (Array.isArray(value)) return value.some(isFilled);
  if (typeof value === 'object') return Object.values(value).some(isFilled);
  return true;
}

/** Caps the size of free-form JSON, which is stored and sent to Gemini. */
export const MaxJsonLength = (max: number) =>
  ValidateBy({
    name: 'maxJsonLength',
    validator: {
      validate: (value) => (JSON.stringify(value) ?? '').length <= max,
      defaultMessage: (args) => `${args?.property} is too long`,
    },
  });
