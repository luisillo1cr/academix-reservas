#!/usr/bin/env node
/**
 * Seed inicial para una instancia demo de Academix Reservas.
 *
 * Uso recomendado:
 *   set GOOGLE_APPLICATION_CREDENTIALS=C:\\ruta\\service-account.json
 *   npm run seed:demo
 *
 * El script crea/actualiza usuarios demo en Firebase Auth y documentos base
 * en Firestore sin copiar datos reales de una academia existente.
 */

import admin from 'firebase-admin';

const now = new Date();
const today = now.toISOString().slice(0, 10);
const oneMonthLater = new Date(now);
oneMonthLater.setMonth(oneMonthLater.getMonth() + 1);
const expiryDate = oneMonthLater.toISOString().slice(0, 10);

const DEFAULT_PASSWORD = process.env.DEMO_PASSWORD || 'AcademixDemo2026!';
const PROJECT_ID = process.env.FIREBASE_PROJECT_ID || undefined;
const FORCE_SETTINGS = process.argv.includes('--force-settings') || process.env.SEED_FORCE_SETTINGS === '1';

function assertServiceAccount() {
  if (!process.env.GOOGLE_APPLICATION_CREDENTIALS) {
    throw new Error(
      'Falta GOOGLE_APPLICATION_CREDENTIALS. Define la ruta del service account JSON antes de ejecutar el seed.'
    );
  }
}

function initFirebaseAdmin() {
  assertServiceAccount();

  if (!admin.apps.length) {
    admin.initializeApp({
      credential: admin.credential.applicationDefault(),
      projectId: PROJECT_ID
    });
  }

  return {
    auth: admin.auth(),
    db: admin.firestore()
  };
}

function membershipPatch({ sedeId = 'central', sedeName = 'Academix Central', planId = 'general' } = {}) {
  const isComplete = planId === 'completa';
  const planName = isComplete ? 'Membresía Completa' : 'Membresía General';
  const monthlyAmount = isComplete ? 40000 : 30000;
  const allowedSedes = isComplete ? ['central', 'norte'] : ['central'];

  return {
    sedeId,
    sedeName,
    sedeShortName: sedeName,
    sedeMatriculaId: sedeId,
    sedeMatriculaNombre: sedeName,
    registeredSedeId: sedeId,
    registeredSedeName: sedeName,
    membershipPlanId: planId,
    membershipType: planName,
    tipoMembresia: planName,
    membresia: planName,
    monthlyAmount,
    montoMensual: monthlyAmount,
    membershipAmount: monthlyAmount,
    montoMembresia: monthlyAmount,
    currency: 'CRC',
    allowedSedes,
    expiryDate,
    membership: {
      sedeId,
      sedeName,
      registeredSedeId: sedeId,
      registeredSedeName: sedeName,
      planId,
      planName,
      membershipType: planName,
      tipoMembresia: planName,
      monthlyAmount,
      membershipAmount: monthlyAmount,
      montoMembresia: monthlyAmount,
      currency: 'CRC',
      allowedSedes,
      status: 'active'
    }
  };
}

const demoUsers = [
  {
    uid: 'academix-demo-admin',
    email: 'admin@academix.test',
    password: DEFAULT_PASSWORD,
    displayName: 'Admin Academix',
    firestore: {
      nombre: 'Admin',
      apellidos: 'Academix',
      correo: 'admin@academix.test',
      celular: '88888888',
      cedula: '100000001',
      roles: ['admin'],
      approved: true,
      autorizado: true,
      attendanceCode: 'ADM001',
      reservas: 0,
      genero: 'no_especificado',
      birthDate: '1990-01-01'
    }
  },
  {
    uid: 'academix-demo-professor',
    email: 'profesor@academix.test',
    password: DEFAULT_PASSWORD,
    displayName: 'Instructor Academix',
    firestore: {
      nombre: 'Instructor',
      apellidos: 'Academix',
      correo: 'profesor@academix.test',
      celular: '87777777',
      cedula: '100000002',
      roles: ['professor'],
      approved: true,
      autorizado: true,
      attendanceCode: 'PRO001',
      reservas: 0,
      genero: 'no_especificado',
      birthDate: '1988-05-10'
    }
  },
  {
    uid: 'academix-demo-student',
    email: 'estudiante@academix.test',
    password: DEFAULT_PASSWORD,
    displayName: 'Estudiante Demo',
    firestore: {
      nombre: 'Estudiante',
      apellidos: 'Demo',
      correo: 'estudiante@academix.test',
      celular: '86666666',
      cedula: '100000003',
      roles: ['student'],
      approved: true,
      autorizado: true,
      attendanceCode: 'EST001',
      reservas: 0,
      genero: 'no_especificado',
      birthDate: '2001-09-15'
    }
  }
];

const appSettings = {
  academyName: 'Academix Demo Academy',
  systemName: 'Academix Reservas',
  shortName: 'Academix',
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
    bankName: 'Banco Demo',
    iban: '',
    instructions: 'Realiza el pago por SINPE o transferencia y sube el comprobante para revisión administrativa.'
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
  }
};

const classSchedule = [
  {
    id: 'demo-monday-1930-central',
    data: {
      dayOfWeek: 1,
      startTime: '19:30',
      endTime: '20:45',
      type: 'Clase General',
      className: 'Clase General',
      minCapacity: 1,
      maxCapacity: 20,
      colorKey: 'general',
      professorId: 'academix-demo-professor',
      professorName: 'Instructor Academix',
      teacherName: 'Instructor Academix',
      sedeId: 'norte',
      sedeName: 'Academix Norte',
      active: true,
      permanent: true
    }
  },
  {
    id: 'demo-wednesday-1930-central',
    data: {
      dayOfWeek: 3,
      startTime: '19:30',
      endTime: '20:45',
      type: 'Clase General',
      className: 'Clase General',
      minCapacity: 1,
      maxCapacity: 20,
      colorKey: 'general',
      professorId: 'academix-demo-professor',
      professorName: 'Instructor Academix',
      teacherName: 'Instructor Academix',
      sedeId: 'norte',
      sedeName: 'Academix Norte',
      active: true,
      permanent: true
    }
  },
  {
    id: 'demo-friday-2030-central',
    data: {
      dayOfWeek: 5,
      startTime: '20:30',
      endTime: '21:45',
      type: 'Clase Básica',
      className: 'Clase Básica',
      minCapacity: 1,
      maxCapacity: 18,
      colorKey: 'basica',
      professorId: 'academix-demo-professor',
      professorName: 'Instructor Academix',
      teacherName: 'Instructor Academix',
      sedeId: 'central',
      sedeName: 'Academix Central',
      active: true,
      permanent: true
    }
  },
  {
    id: 'demo-saturday-0900-central',
    data: {
      dayOfWeek: 6,
      startTime: '09:00',
      endTime: '10:15',
      type: 'Clase Básica',
      className: 'Clase Básica',
      minCapacity: 1,
      maxCapacity: 18,
      colorKey: 'basica',
      professorId: 'academix-demo-professor',
      professorName: 'Instructor Academix',
      teacherName: 'Instructor Academix',
      sedeId: 'central',
      sedeName: 'Academix Central',
      active: true,
      permanent: true
    }
  }
];

const demoPayments = [
  {
    id: 'demo-payment-pending',
    data: {
      uid: 'academix-demo-student',
      nombre: 'Estudiante Demo',
      cedula: '100000003',
      metodo: 'SINPE Móvil',
      monto: 30000,
      mesPagado: today.slice(0, 7),
      mes: today.slice(0, 7),
      mesPagadoHuman: today.slice(0, 7),
      codigo: 'DEMO-SINPE-001',
      status: 'pendiente',
      paymentType: 'membresia',
      membershipTypeSnapshot: 'Membresía General',
      membershipAmountSnapshot: 30000,
      lateFeeSnapshot: 0,
      expectedTotalAmountSnapshot: 30000,
      origin: 'seed-demo',
      fileURL: '',
      filePath: ''
    }
  }
];

async function upsertAuthUser(auth, user) {
  try {
    const existing = await auth.getUser(user.uid);
    await auth.updateUser(existing.uid, {
      email: user.email,
      password: user.password,
      displayName: user.displayName,
      emailVerified: true,
      disabled: false
    });
    return existing.uid;
  } catch (error) {
    if (error.code !== 'auth/user-not-found') throw error;
    const created = await auth.createUser({
      uid: user.uid,
      email: user.email,
      password: user.password,
      displayName: user.displayName,
      emailVerified: true,
      disabled: false
    });
    return created.uid;
  }
}

async function seed() {
  const { auth, db } = initFirebaseAdmin();
  const batch = db.batch();
  const settingsRef = db.collection('app_settings').doc('main');
  const settingsSnap = await settingsRef.get();
  const shouldSeedSettings = FORCE_SETTINGS || !settingsSnap.exists;
  const serverTimestamp = admin.firestore.FieldValue.serverTimestamp();

  console.log('Iniciando seed de Academix Demo...');

  if (shouldSeedSettings) {
    batch.set(settingsRef, {
      ...appSettings,
      createdAt: settingsSnap.exists ? (settingsSnap.data()?.createdAt || serverTimestamp) : serverTimestamp,
      updatedAt: serverTimestamp
    }, { merge: true });
  } else {
    console.log('app_settings/main ya existe. No se sobrescribe. Usa --force-settings para regenerarlo.');
  }

  for (const user of demoUsers) {
    await upsertAuthUser(auth, user);

    const plan = user.uid === 'academix-demo-student'
      ? membershipPatch({ sedeId: 'central', sedeName: 'Academix Central', planId: 'general' })
      : membershipPatch({ sedeId: 'norte', sedeName: 'Academix Norte', planId: 'completa' });

    batch.set(db.collection('users').doc(user.uid), {
      uid: user.uid,
      ...user.firestore,
      ...plan,
      createdAt: new Date().toISOString(),
      seededAt: serverTimestamp,
      updatedAt: serverTimestamp
    }, { merge: true });

    if (user.firestore.cedula) {
      batch.set(db.collection('cedula_index').doc(String(user.firestore.cedula)), {
        uid: user.uid,
        createdAt: serverTimestamp,
        seededAt: true
      }, { merge: true });
    }
  }

  for (const item of classSchedule) {
    batch.set(db.collection('classSchedule').doc(item.id), {
      ...item.data,
      createdAt: serverTimestamp,
      updatedAt: serverTimestamp,
      seededAt: true
    }, { merge: true });
  }

  batch.set(db.collection('calendarExceptions').doc('demo-disabled-sunday'), {
    date: '2099-01-01',
    action: 'block',
    reason: 'Ejemplo de bloqueo de calendario',
    overrideSlots: [],
    addSlots: [],
    seededAt: true,
    updatedAt: serverTimestamp
  }, { merge: true });

  for (const item of demoPayments) {
    batch.set(db.collection('payments').doc(item.id), {
      ...item.data,
      createdAt: serverTimestamp,
      seededAt: true
    }, { merge: true });
  }

  batch.set(db.collection('audit_logs').doc(`seed-${Date.now()}`), {
    type: 'seed_demo',
    message: 'Seed inicial de Academix Demo ejecutado correctamente.',
    at: Date.now(),
    createdAt: serverTimestamp
  });

  await batch.commit();

  console.log('Seed completado. Credenciales demo:');
  for (const user of demoUsers) {
    console.log(`- ${user.email} / ${DEFAULT_PASSWORD}`);
  }
}

seed().catch((error) => {
  console.error('Seed falló:', error);
  process.exit(1);
});
