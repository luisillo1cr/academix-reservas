// ./js/config/runtime-config.js
// Configuración base por academia/instancia.
// Para una nueva academia, este archivo es el punto principal a modificar.

export const ACADEMY_RUNTIME_CONFIG = {
  academyId: 'academix-demo',
  academyName: 'Academix Demo Academy',
  systemName: 'Academix Reservas',
  shortName: 'Academix',
  defaultInstructorName: 'Instructor Academix',
  logoUrl: '/assets/tenants/academix/logo.svg',
  themeMode: 'light',

  branding: {
    primaryColor: '#2563EB',
    accentColor: '#64748B',
    buttonColor: '#22C55E'
  },

  payments: {
    whatsappNumber: '50600000000',
    sinpePhone: '00000000',
    accountHolder: 'Academix Demo Academy',
    bankName: '',
    iban: '',
    instructions: 'Realiza el pago y sube tu comprobante para revisión administrativa.'
  },

  membershipSettings: {
    defaultSedeId: 'central',
    defaultPlanId: 'general',
    latePaymentFeeCrc: 3000,
    sedes: [
      {
        id: 'central',
        name: 'Academix Central',
        shortName: 'Central',
        currency: 'CRC'
      },
      {
        id: 'norte',
        name: 'Academix Norte',
        shortName: 'Norte',
        currency: 'CRC'
      }
    ],
    plans: [
      {
        id: 'general',
        name: 'Membresía General',
        monthlyAmount: 30000,
        currency: 'CRC',
        allowedSedes: ['central'],
        description: 'Acceso a la sede Central.',
        scheduleRules: []
      },
      {
        id: 'completa',
        name: 'Membresía Completa',
        monthlyAmount: 40000,
        currency: 'CRC',
        allowedSedes: ['central', 'norte'],
        description: 'Acceso a todas las sedes configuradas.',
        scheduleRules: []
      }
    ]
  },

  contact: {
    email: 'soporte@moonforge.digital',
    phone: '+506 0000 0000',
    instagram: ''
  },

  access: {
    // Estos correos tienen acceso administrativo inmediato además de los roles guardados en Firestore.
    adminEmails: [
      'luis.davidsolorzano@outlook.es',
      'admin@academix.test'
    ]
  },

  firebase: {
    // Reemplazar estos valores por el proyecto Firebase de la academia/demo.
    apiKey: 'AIzaSyCcrEjzWF2Lu6OALszG-J0Wndpwocr_Dso',
    authDomain: 'academix-reservas-demo.firebaseapp.com',
    databaseURL: 'https://academix-reservas-demo-default-rtdb.firebaseio.com',
    projectId: 'academix-reservas-demo',
    storageBucket: 'academix-reservas-demo.firebasestorage.app',
    messagingSenderId: '947879332891',
    appId: '1:947879332891:web:73fa15f8d03fe7ecc87cbe',
    measurementId: ''
  }
};

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

export function getRuntimeConfig() {
  return clone(ACADEMY_RUNTIME_CONFIG);
}

export function getFirebaseConfig() {
  return clone(ACADEMY_RUNTIME_CONFIG.firebase);
}

export function getConfiguredAdminEmails() {
  return Array.isArray(ACADEMY_RUNTIME_CONFIG.access?.adminEmails)
    ? [...ACADEMY_RUNTIME_CONFIG.access.adminEmails]
    : [];
}
