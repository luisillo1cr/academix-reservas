// ./js/change-password.js
// Recuperación de contraseña para Academix Reservas.

import { auth } from "./firebase-config.js";
import { sendPasswordResetEmail } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-auth.js";
import { infoDialog } from "./modal-utils.js";

const form = document.getElementById("resetPasswordForm");
const emailInput = document.getElementById("email");
const loader = document.getElementById("loader");

function setLoading(isLoading) {
  if (loader) {
    loader.style.display = isLoading ? "inline-flex" : "none";
  }

  const submitButton = form?.querySelector('button[type="submit"]');

  if (submitButton) {
    submitButton.disabled = isLoading;
    submitButton.textContent = isLoading ? "Enviando..." : "Enviar correo";
  }
}

async function showLocalMessage(message, type = "info") {
  if (window.showToast) {
    window.showToast(message, type);
    return;
  }

  const variantMap = {
    success: "success",
    error: "danger",
    warning: "warning",
    info: "info"
  };

  await infoDialog({
    title: type === "success" ? "Correo enviado" : "Recuperación de contraseña",
    message,
    okText: "Entendido",
    variant: variantMap[type] || "info"
  });
}

function getEmailValue() {
  return String(emailInput?.value || "").trim().toLowerCase();
}

async function handlePasswordReset(event) {
  event.preventDefault();

  const email = getEmailValue();

  if (!email) {
    await showLocalMessage("Ingresa tu correo electrónico.", "warning");
    emailInput?.focus();
    return;
  }

  setLoading(true);

  try {
    await sendPasswordResetEmail(auth, email);

    await showLocalMessage(
      "Te enviamos un correo para restablecer tu contraseña. Revisa tu bandeja de entrada.",
      "success"
    );

    form?.reset();
  } catch (error) {
    console.error("[change-password] Error al enviar correo:", error);

    const code = error?.code || "";

    if (code === "auth/user-not-found") {
      await showLocalMessage("No encontramos una cuenta registrada con ese correo.", "error");
      return;
    }

    if (code === "auth/invalid-email") {
      await showLocalMessage("El correo ingresado no tiene un formato válido.", "error");
      return;
    }

    await showLocalMessage("No se pudo enviar el correo. Inténtalo de nuevo.", "error");
  } finally {
    setLoading(false);
  }
}

form?.addEventListener("submit", handlePasswordReset);