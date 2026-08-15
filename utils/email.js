const nodemailer = require('nodemailer');

function hasSmtpConfig() {
  return Boolean(
    process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS && process.env.MAIL_FROM
  );
}

function smtpTransportOptions() {
  const port = Number.parseInt(process.env.SMTP_PORT, 10) || 587;
  const secure = process.env.SMTP_SECURE === 'true' || port === 465;
  return {
    host: String(process.env.SMTP_HOST || '').trim(),
    port,
    secure,
    auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
    requireTLS: !secure,
    tls: {
      minVersion: 'TLSv1.2',
      rejectUnauthorized: true,
      servername: String(process.env.SMTP_HOST || '').trim(),
    },
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 20000,
    disableFileAccess: true,
    disableUrlAccess: true,
  };
}

function getTransport() {
  if (!hasSmtpConfig()) return null;
  return nodemailer.createTransport(smtpTransportOptions());
}

function escapeHtml(value) {
  return String(value || '').replace(/[&<>"']/g, (character) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[character]);
}

async function sendVerificationEmail({ email, username, verificationUrl, siteName }) {
  const transport = getTransport();
  if (!transport) {
    if (process.env.NODE_ENV === 'production') {
      throw new Error('Configuration SMTP absente en production.');
    }
    console.log(`[email-dev] Validation pour ${username}: ${verificationUrl}`);
    return { delivered: false, developmentUrl: verificationUrl };
  }

  const result = await transport.sendMail({
    from: process.env.MAIL_FROM,
    to: email,
    subject: `Valide ton inscription sur ${siteName}`,
    text: `Bonjour ${username},\n\nValide ton adresse e-mail et crée ton compte en ouvrant ce lien :\n${verificationUrl}\n\nCe lien expire dans 24 heures. Si tu ne vois pas ce message, vérifie tes spams ou courriers indésirables.`,
    html: `<p>Bonjour <strong>${escapeHtml(username)}</strong>,</p><p>Valide ton adresse e-mail pour créer ton compte sur ${escapeHtml(siteName)}.</p><p><a href="${escapeHtml(verificationUrl)}">Valider mon inscription</a></p><p>Ce lien expire dans 24 heures.</p><p><small>Si tu ne vois pas ce message dans la boîte principale, vérifie tes spams ou courriers indésirables.</small></p>`,
    disableFileAccess: true,
    disableUrlAccess: true,
  });
  if (Array.isArray(result.rejected) && result.rejected.length) {
    throw new Error('Le serveur SMTP a refusé le destinataire.');
  }
  if (Array.isArray(result.accepted) && result.accepted.length === 0) {
    throw new Error('Le serveur SMTP n’a accepté aucun destinataire.');
  }
  return { delivered: true, developmentUrl: null };
}

async function verifySmtpConnection() {
  const transport = getTransport();
  if (!transport) throw new Error('Configuration SMTP incomplète.');
  await transport.verify();
  return smtpTransportOptions();
}

async function sendDiagnosticEmail({ email, siteName }) {
  const transport = getTransport();
  if (!transport) throw new Error('Configuration SMTP incomplète.');
  const result = await transport.sendMail({
    from: process.env.MAIL_FROM,
    to: email,
    subject: `[TEST] Livraison e-mail ${siteName}`,
    text: `Test de livraison SMTP de ${siteName}.\n\nSi ce message est arrivé, la connexion, l’authentification et l’acceptation SMTP fonctionnent. Vérifie également son classement dans la boîte de réception ou les spams.\n\nDate UTC : ${new Date().toISOString()}`,
    html: `<p>Test de livraison SMTP de <strong>${escapeHtml(siteName)}</strong>.</p><p>Si ce message est arrivé, la connexion, l’authentification et l’acceptation SMTP fonctionnent. Vérifie également son classement dans la boîte de réception ou les spams.</p><p>Date UTC : ${new Date().toISOString()}</p>`,
    disableFileAccess: true,
    disableUrlAccess: true,
  });
  if (Array.isArray(result.rejected) && result.rejected.length) throw new Error('Le serveur SMTP a refusé le destinataire de test.');
  if (Array.isArray(result.accepted) && result.accepted.length === 0) throw new Error('Le serveur SMTP n’a accepté aucun destinataire de test.');
  return { accepted: result.accepted?.length || 1, messageId: String(result.messageId || '') };
}

module.exports = {
  getTransport,
  hasSmtpConfig,
  sendDiagnosticEmail,
  sendVerificationEmail,
  smtpTransportOptions,
  verifySmtpConnection,
};
