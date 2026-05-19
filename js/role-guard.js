// ./js/role-guard.js

import { auth, db } from './firebase-config.js';
import { appUrl } from './app-version.js';
import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-auth.js";
import { doc, getDoc } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-firestore.js";

export function gateAdminPage({
  onDenyAnon = appUrl('/index.html'),
  onDenyNoAdmin = appUrl('/pages/client/client-dashboard.html'),
} = {}) {
  return new Promise((resolve) => {
    const stop = onAuthStateChanged(auth, async (user) => {
      try {
        if (!user) {
          location.href = onDenyAnon;
          resolve();
          return;
        }

        let roles = [];

        try {
          const snap = await getDoc(doc(db, 'users', user.uid));
          const data = snap.data() || {};

          if (Array.isArray(data.roles)) {
            roles = data.roles;
          }
        } catch (error) {
          console.warn('[gateAdminPage] No se pudieron leer roles:', error);
        }

        const isAdmin = roles.includes('admin');

        if (!isAdmin) {
          location.href = onDenyNoAdmin;
          resolve();
          return;
        }

        resolve();
      } finally {
        try {
          stop();
        } catch {
          // Limpieza defensiva.
        }
      }
    });
  });
}
