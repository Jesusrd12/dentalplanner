require('dotenv').config();

const assert = require('node:assert/strict');
const test = require('node:test');
const { validatePatientInput } = require('../src/controllers/patientController');

const validPatient = {
  dni: '12345678',
  nombres: '  Ana María ',
  apellidos: 'Pérez Gómez',
  email: '  ANA@example.test ',
  telefono: ' 5551234 ',
  fecha_nacimiento: '1990-02-28'
};

test('normalizes valid patient registration fields', () => {
  assert.deepEqual(validatePatientInput(validPatient), {
    value: {
      dni: '12345678',
      nombres: 'Ana María',
      apellidos: 'Pérez Gómez',
      email: 'ana@example.test',
      telefono: '5551234',
      fechaNacimiento: '1990-02-28'
    }
  });
});

test('rejects DNI that is not exactly eight numeric digits', () => {
  assert.match(validatePatientInput({ ...validPatient, dni: '1234ABCD' }).error, /8 dígitos/);
});

test('requires a valid email address', () => {
  assert.match(validatePatientInput({ ...validPatient, email: 'not-an-email' }).error, /correo electrónico válido/);
});

test('rejects missing names and impossible birth dates', () => {
  assert.match(validatePatientInput({ ...validPatient, apellidos: ' ' }).error, /apellidos son obligatorios/);
  assert.match(validatePatientInput({ ...validPatient, fecha_nacimiento: '1990-02-30' }).error, /fecha válida/);
});
