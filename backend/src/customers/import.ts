import { parse } from 'csv-parse/sync';
import { HttpError } from '../shared/errors.ts';
import { validate } from '../shared/validation.ts';
import { customerInput, normalizePhone } from './validation.ts';
import type { CountryCode } from 'libphonenumber-js';

export function parseCustomerCsv(
  text: string,
  defaultCountry?: CountryCode,
  isTest = false,
) {
  let rows: Record<string, string>[];
  try {
    rows = parse(text, {
      bom: true,
      columns: true,
      skip_empty_lines: true,
      trim: true,
      relax_quotes: false,
      record_delimiter: ['\r\n', '\n'],
    });
  } catch {
    throw new HttpError(400, 'INVALID_CSV', 'CSV could not be parsed');
  }
  if (!rows.length)
    throw new HttpError(400, 'INVALID_CSV', 'CSV must contain customer rows');
  const expected = [
    'phone',
    'display_name',
    'preferred_language',
    'tags',
    'interests',
  ];
  if (
    rows.some(
      (row) =>
        !('phone' in row) ||
        !('display_name' in row) ||
        Object.keys(row).some((key) => !expected.includes(key)),
    )
  ) {
    throw new HttpError(
      400,
      'INVALID_CSV',
      'CSV headers or row fields are invalid',
    );
  }
  if (rows.length > 500)
    throw new HttpError(
      400,
      'IMPORT_LIMIT',
      'CSV may contain at most 500 rows',
    );

  const seen = new Set<string>();
  return rows.map((row, index) => {
    const input = validate(customerInput, {
      phone: row.phone,
      displayName: row.display_name,
      preferredLanguage: row.preferred_language || null,
      defaultCountry,
      isTest,
      tags: row.tags ? row.tags.split('|').map((x) => x.trim()) : [],
      interests: row.interests
        ? row.interests.split('|').map((x) => x.trim())
        : [],
    });
    const phoneE164 = normalizePhone(input.phone, input.defaultCountry);
    if (seen.has(phoneE164)) {
      throw new HttpError(
        400,
        'DUPLICATE_IMPORT_PHONE',
        `Duplicate phone in CSV row ${index + 2}`,
      );
    }
    seen.add(phoneE164);
    return { ...input, phoneE164 };
  });
}
