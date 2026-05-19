// ./js/firebase-config.js
// Inicialización central de Firebase usando la configuración de la academia.

import { initializeApp } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-app.js";
import { getAuth } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-auth.js";
import { getFirestore, setLogLevel } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-firestore.js";
import { getStorage } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-storage.js";
import { getDatabase } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-database.js";
import { getFirebaseConfig } from './config/runtime-config.js';

// Para depuración temporal se puede activar: setLogLevel('debug')
setLogLevel('error');

const firebaseConfig = getFirebaseConfig();
const storageBucket = firebaseConfig.storageBucket ? `gs://${firebaseConfig.storageBucket}` : undefined;

if (!firebaseConfig.apiKey || firebaseConfig.apiKey.startsWith('REEMPLAZAR_')) {
  console.warn('[firebase-config] Configuración Firebase pendiente. Edita js/config/runtime-config.js para conectar la instancia de la academia.');
}

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);
const storage = storageBucket ? getStorage(app, storageBucket) : getStorage(app);
const database = getDatabase(app);

export { app, auth, db, storage, database, firebaseConfig };
