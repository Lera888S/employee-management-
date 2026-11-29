'use strict';

let phoneLibrary;
try {
  // The max metadata checks the numbering ranges, not just the digit count.
  phoneLibrary = require('libphonenumber-js/max');
} catch {
  phoneLibrary = null;
}

const REQUIRED = [
  'lastName', 'firstName', 'birthDate', 'passportNumber', 'phone',
  'address', 'departmentId', 'positionId', 'salary', 'hireDate'
];
const PASSPORT = /^\d{2} \d{2} \d{6}$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const STREET_WORD = /(?:^|\s)(?:ул\.?|улица|проспект|пр-т|просп\.?|переулок|пер\.?|шоссе|бульвар|бул\.?|набережная|наб\.?|площадь|проезд|тупик|аллея)(?:\s|$)/iu;
const HOUSE_NUMBER = /(?:^|[,\s])(?:д\.?|дом)\s*(\d+[а-яa-z]?(?:\/\d+)?)/iu;

function isRealDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value || ''))) return false;
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return false;
  const today = new Date();
  const todayUtc = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate());
  return date.getTime() <= todayUtc;
}

function isPlausiblePassport(value) {
  if (!PASSPORT.test(String(value || ''))) return false;
  const digits = value.replace(/\D/g, '');
  if (/^(\d)\1{9}$/.test(digits)) return false;
  if (/^0{10}$/.test(digits)) return false;
  return true;
}

function isValidRussianPhone(value) {
  const phone = String(value || '').trim();
  if (phoneLibrary?.isValidPhoneNumber) {
    try {
      return phoneLibrary.isValidPhoneNumber(phone, 'RU');
    } catch {
      return false;
    }
  }
  // Local fallback makes the app usable before npm install; after npm install
  // the full Google's libphonenumber metadata is used.
  return /^\+7 \(9\d{2}\) \d{3}-\d{2}-\d{2}$/.test(phone);
}

function isPlausibleAddress(value) {
  const address = String(value || '').trim().replace(/\s+/g, ' ');
  if (address.length < 12 || address.length > 240) return false;
  const parts = address.split(',').map(part => part.trim()).filter(Boolean);
  if (parts.length < 3) return false;
  const locality = parts[0];
  if (!/[А-ЯЁA-Z]{2,}/iu.test(locality)) return false;
  if (!STREET_WORD.test(parts.slice(1).join(' '))) return false;
  const streetPart = parts.slice(1).join(' ');
  const streetMatch = streetPart.match(/(?:ул\.?|улица|проспект|пр-т|просп\.?|переулок|пер\.?|шоссе|бульвар|бул\.?|набережная|наб\.?|площадь|проезд|тупик|аллея)\s*([^,]+)/iu);
  if (!streetMatch || streetMatch[1].replace(/[.\d\s]/g, '').length < 2) return false;
  const house = address.match(HOUSE_NUMBER);
  if (!house || Number.parseInt(house[1], 10) < 1) return false;
  return true;
}

function validateEmployee(input = {}) {
  const errors = {};
  for (const key of REQUIRED) {
    if (input[key] === undefined || input[key] === null || String(input[key]).trim() === '') {
      errors[key] = 'Обязательное поле';
    }
  }

  for (const key of ['lastName', 'firstName', 'middleName']) {
    if (input[key] !== undefined && String(input[key]).trim().length > 70) errors[key] = 'Не более 70 символов';
    if (input[key] && !/^[\p{L}][\p{L}\s'’\-]*$/u.test(String(input[key]).trim())) errors[key] = 'Используйте буквы, пробел и дефис';
  }

  if (input.birthDate && !isRealDate(input.birthDate)) {
    errors.birthDate = 'Дата рождения должна быть существующей и не может быть в будущем';
  }
  if (input.hireDate && !isRealDate(input.hireDate)) {
    errors.hireDate = 'Дата приёма должна быть существующей и не может быть в будущем';
  }
  if (input.passportNumber && !isPlausiblePassport(input.passportNumber)) {
    errors.passportNumber = 'Введите серию и номер в формате 00 00 000000';
  }
  if (input.phone && !isValidRussianPhone(input.phone)) {
    errors.phone = 'Номер не соответствует российскому плану нумерации';
  }
  if (input.email && !EMAIL.test(String(input.email).trim())) {
    errors.email = 'Проверьте адрес электронной почты';
  }
  if (input.address && !isPlausibleAddress(input.address)) {
    errors.address = 'Укажите населённый пункт, улицу и номер дома';
  }
  if (input.salary !== undefined && (!Number.isInteger(Number(input.salary)) || Number(input.salary) <= 0 || Number(input.salary) > 100000000)) {
    errors.salary = 'Укажите положительную сумму в рублях';
  }
  if (input.departmentId !== undefined && (!Number.isInteger(Number(input.departmentId)) || Number(input.departmentId) < 1)) {
    errors.departmentId = 'Выберите отдел';
  }
  if (input.positionId !== undefined && (!Number.isInteger(Number(input.positionId)) || Number(input.positionId) < 1)) {
    errors.positionId = 'Выберите должность';
  }
  return { valid: Object.keys(errors).length === 0, errors };
}

module.exports = {
  validateEmployee,
  isRealDate,
  isPlausiblePassport,
  isValidRussianPhone,
  isPlausibleAddress
};
